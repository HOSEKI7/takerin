import { and, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.js';
import * as schema from '#lib/server/db/schema.js';
import { buildDefaultNotificationPreference } from '#lib/server/db/notifications.js';
import type { NotificationPreferenceDTO } from '#lib/notifications/types.js';
import {
	addDaysISO,
	calculateCurrentPeriodDatesFromISO,
	diffDaysISO,
	previewPayDayTransition,
	resolvePeriodTransition
} from '#lib/validation/period.js';
import {
	DEFAULT_TIMEZONE,
	isValidIanaTimeZone,
	normalizeBudgetAlertThreshold
} from '#lib/validation/notifications.js';
import {
	dispatchUnifiedNotification,
	type DispatchExecutionOptions,
	type UnifiedNotificationParams
} from '#lib/server/notifications/dispatcher.js';
import {
	isNoIncomeMode,
	normalizeIncomeMode,
	type IncomeMode
} from '#lib/validation/income-mode.js';

export interface LocalTimeParts {
	localDateISO: string;
	localHour: number;
}

export interface ScheduledRuleCandidate {
	userId: string;
	payDay: number;
	incomeMode?: IncomeMode;
	preferences: NotificationPreferenceDTO;
	localDateISO: string;
	localHour: number;
}

export interface ActivePeriodSnapshot {
	startDate: string;
	endDate: string;
	payDay: number;
	incomeMode?: IncomeMode;
	incomeConfirmedAt: Date | null;
	payDateConfirmedFor?: string | null;
	nextPayDateOverride?: string | null;
}

export interface ProcessScheduledNotificationsOptions extends DispatchExecutionOptions {
	cursor?: string | null;
	limit?: number;
	now?: Date;
	maxPushFetches?: number;
}

export interface ProcessScheduledNotificationsResult {
	processedUsers: number;
	matchedHourUsers: number;
	triggeredNotifications: number;
	pushScheduled: number;
	pushAttempted: number;
	nextCursor: string | null;
	hasMore: boolean;
	evaluatedAt: string;
}

export { addDaysISO, diffDaysISO };
const PAYDAY_TRIGGER_HOUR = 9;
const LOCK_H2_TRIGGER_HOUR = 18;
const LOCK_H1_TRIGGER_HOUR = 9;
export const DEFAULT_CRON_BATCH_LIMIT = 25;
export const MAX_CRON_BATCH_LIMIT = 50;
// Safe subrequest ceiling under Cloudflare Pages/Workers 50-fetch free tier limit per invocation
export const DEFAULT_MAX_PUSH_FETCHES = 30;

/**
 * Clamps a requested cron batch limit cleanly to [1..MAX_CRON_BATCH_LIMIT], defaulting when omitted or empty.
 */
export function clampCronBatchLimit(rawLimit: string | number | null | undefined): number {
	if (rawLimit === null || rawLimit === undefined) return DEFAULT_CRON_BATCH_LIMIT;
	if (typeof rawLimit === 'string' && rawLimit.trim() === '') return DEFAULT_CRON_BATCH_LIMIT;

	const parsed = typeof rawLimit === 'number' ? rawLimit : Number(rawLimit);
	if (!Number.isFinite(parsed)) return DEFAULT_CRON_BATCH_LIMIT;
	return Math.max(1, Math.min(MAX_CRON_BATCH_LIMIT, Math.round(parsed)));
}

function parseISODateParts(dateISO: string): [number, number, number] {
	const [y, m, d] = dateISO.split('-').map((part) => Number(part));
	return [y, m, d];
}

/**
 * Creates a Date anchored to the JS runtime's local calendar components for `localDateISO`
 * so date comparisons remain deterministic regardless of server TZ.
 */
export function toPeriodAnchorDate(localDateISO: string): Date {
	const [y, m, d] = parseISODateParts(localDateISO);
	return new Date(y, m - 1, d);
}

/**
 * Checks whether an active Monthly Period row spans `localDateISO`.
 */
export function doesActivePeriodCoverDate(
	activePeriod: ActivePeriodSnapshot | null,
	localDateISO: string
): activePeriod is ActivePeriodSnapshot {
	return (
		activePeriod !== null &&
		activePeriod.startDate <= localDateISO &&
		localDateISO <= activePeriod.endDate
	);
}

function isDailyReminderDue(
	localHour: number,
	prefs: Pick<NotificationPreferenceDTO, 'dailyExpenseReminder' | 'dailyReminderHour'>
): boolean {
	return prefs.dailyExpenseReminder && localHour === prefs.dailyReminderHour;
}

/**
 * Resolves the user's current local calendar date (`YYYY-MM-DD`) and hour (`0..23`)
 * in the configured IANA timezone without external date libraries.
 */
export function getLocalTimeParts(now: Date, timeZone: string): LocalTimeParts {
	const safeZone = isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
	const formatter = new Intl.DateTimeFormat('en-CA', {
		timeZone: safeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		hourCycle: 'h23'
	});

	const parts = formatter.formatToParts(now);
	const values: Record<string, string> = {};
	for (const part of parts) {
		if (part.type !== 'literal') {
			values[part.type] = part.value;
		}
	}

	const rawHour = Number(values.hour ?? '0');
	const localHour = rawHour === 24 ? 0 : rawHour;
	const localDateISO = `${values.year}-${values.month}-${values.day}`;

	return { localDateISO, localHour };
}

/**
 * Fast-path hour gate so users outside active reminder hours incur zero extra DB queries.
 */
export function shouldEvaluateUserAtHour(
	localHour: number,
	prefs: Pick<
		NotificationPreferenceDTO,
		'dailyExpenseReminder' | 'dailyReminderHour' | 'paydayReminder' | 'hMinusLockReminder'
	>
): boolean {
	const matchesDaily = isDailyReminderDue(localHour, prefs);
	const matchesPayday = prefs.paydayReminder && localHour === PAYDAY_TRIGGER_HOUR;
	const matchesLockH2 = prefs.hMinusLockReminder && localHour === LOCK_H2_TRIGGER_HOUR;
	const matchesLockH1 = prefs.hMinusLockReminder && localHour === LOCK_H1_TRIGGER_HOUR;

	return matchesDaily || matchesPayday || matchesLockH2 || matchesLockH1;
}

/**
 * Evaluates all 3 scheduled notification rules for one user at their local clock time.
 */
export function evaluateScheduledRulesForUser(
	candidate: ScheduledRuleCandidate,
	activePeriod: ActivePeriodSnapshot | null,
	hasExpenseToday: boolean
): UnifiedNotificationParams[] {
	const events: UnifiedNotificationParams[] = [];
	const { userId, preferences, localDateISO, localHour } = candidate;
	const coversLocalToday = doesActivePeriodCoverDate(activePeriod, localDateISO);

	// Rule 1: Daily expense reminder at user's chosen hour when no expenses were recorded today
	if (isDailyReminderDue(localHour, preferences) && !hasExpenseToday) {
		events.push({
			userId,
			eventKey: `daily:${localDateISO}`,
			type: 'daily_reminder',
			data: { date: localDateISO },
			actionUrl: '/expenses/new',
			tag: `daily_${localDateISO}`,
			urgency: 'normal',
			preferences
		});
	}

	// No-Income Mode: skip payday confirmation & H-2/H-1 income lock reminders entirely
	const effectiveIncomeMode = normalizeIncomeMode(activePeriod?.incomeMode ?? candidate.incomeMode);
	if (isNoIncomeMode(effectiveIncomeMode)) {
		return events;
	}

	// Resolve effective cycle boundaries using the exact same Lazy Bridge Extension rules as ensureActivePeriod
	let cycleStartDate: string;
	let cycleEndDate: string;

	if (activePeriod) {
		const transition = resolvePeriodTransition(activePeriod, candidate.payDay, localDateISO);
		if (transition.action === 'keep') {
			const preview = previewPayDayTransition(activePeriod, candidate.payDay, localDateISO);
			cycleStartDate = activePeriod.startDate;
			cycleEndDate = preview.effectiveEndDate;
		} else if (transition.action === 'extend') {
			cycleStartDate = activePeriod.startDate;
			cycleEndDate = transition.newEndDate;
		} else {
			cycleStartDate = transition.startDate;
			cycleEndDate = transition.endDate;
		}
	} else {
		const fallbackCycle = calculateCurrentPeriodDatesFromISO(localDateISO, candidate.payDay);
		cycleStartDate = fallbackCycle.startDate;
		cycleEndDate = fallbackCycle.endDate;
	}

	// Rule 2: Dynamic daily reminders on days 1..7 of cycle when Monthly Income is unconfirmed
	if (preferences.paydayReminder && localHour === PAYDAY_TRIGGER_HOUR) {
		const dayCount = diffDaysISO(localDateISO, cycleStartDate) + 1;
		const isCycleConfirmed = Boolean(
			activePeriod &&
			activePeriod.incomeConfirmedAt !== null &&
			activePeriod.startDate >= cycleStartDate
		);

		if (dayCount >= 1 && dayCount <= 7 && !isCycleConfirmed) {
			events.push({
				userId,
				eventKey: `payday:${cycleStartDate}:day${dayCount}`,
				type: 'payday_confirm',
				data: { dayCount, cycleStartDate },
				actionUrl: '/dashboard',
				tag: `payday_${cycleStartDate}`,
				urgency: 'normal',
				preferences
			});
		}
	}

	// Rule 3: Two-stage lock warning before H-1 cutoff (H-2 at 18:00 + H-1 at 09:00)
	if (preferences.hMinusLockReminder) {
		const effectiveStartDate = coversLocalToday ? activePeriod.startDate : cycleStartDate;
		const effectiveEndDate = cycleEndDate;
		const hMinusTwoISO = addDaysISO(effectiveEndDate, -1);

		if (localHour === LOCK_H2_TRIGGER_HOUR && localDateISO === hMinusTwoISO) {
			events.push({
				userId,
				eventKey: `lock_h2:${effectiveStartDate}:${effectiveEndDate}`,
				type: 'h_minus_two_lock',
				data: {
					lockDate: effectiveEndDate,
					cycleStartDate: effectiveStartDate
				},
				actionUrl: '/incomes',
				tag: `lock_h2_${effectiveStartDate}_${effectiveEndDate}`,
				urgency: 'high',
				preferences
			});
		}

		if (localHour === LOCK_H1_TRIGGER_HOUR && localDateISO === effectiveEndDate) {
			events.push({
				userId,
				eventKey: `lock_h1:${effectiveStartDate}:${effectiveEndDate}`,
				type: 'h_minus_one_lock',
				data: {
					endDate: effectiveEndDate,
					cycleStartDate: effectiveStartDate
				},
				actionUrl: '/dashboard',
				tag: `lock_h1_${effectiveStartDate}_${effectiveEndDate}`,
				urgency: 'normal',
				preferences
			});
		}
	}

	return events;
}

function rowToPreferenceDTO(row: {
	prefId: string | null;
	pushEnabled: boolean | null;
	dailyExpenseReminder: boolean | null;
	dailyReminderHour: number | null;
	paydayReminder: boolean | null;
	hMinusLockReminder: boolean | null;
	budgetAlertThreshold: number | null;
	savingsMilestoneEnabled: boolean | null;
	blogUpdatesEnabled: boolean | null;
	timezone: string | null;
}): NotificationPreferenceDTO {
	const defaults = buildDefaultNotificationPreference();
	if (!row.prefId) return defaults;

	return {
		pushEnabled: row.pushEnabled ?? defaults.pushEnabled,
		dailyExpenseReminder: row.dailyExpenseReminder ?? defaults.dailyExpenseReminder,
		dailyReminderHour: row.dailyReminderHour ?? defaults.dailyReminderHour,
		paydayReminder: row.paydayReminder ?? defaults.paydayReminder,
		hMinusLockReminder: row.hMinusLockReminder ?? defaults.hMinusLockReminder,
		budgetAlertThreshold: normalizeBudgetAlertThreshold(row.budgetAlertThreshold),
		savingsMilestoneEnabled: row.savingsMilestoneEnabled ?? defaults.savingsMilestoneEnabled,
		blogUpdatesEnabled: row.blogUpdatesEnabled ?? defaults.blogUpdatesEnabled,
		timezone: row.timezone || defaults.timezone
	};
}

/**
 * Processes a cursor-paginated batch of onboarded regular users, guarding Cloudflare's
 * per-invocation subrequest ceiling and dispatches scheduled notifications idempotently.
 */
export async function processScheduledNotifications(
	d1: D1Database,
	platformEnv: unknown,
	options: ProcessScheduledNotificationsOptions = {}
): Promise<ProcessScheduledNotificationsResult> {
	const db = getDb(d1);
	const now = options.now ?? new Date();
	const limit = clampCronBatchLimit(options.limit);
	const maxPushFetches = Math.max(1, options.maxPushFetches ?? DEFAULT_MAX_PUSH_FETCHES);
	const cursor = options.cursor?.trim() || null;

	const conditions = [
		eq(schema.user.role, 'user'),
		eq(schema.user.onboardingCompleted, true),
		or(
			isNull(schema.notificationPreference.id),
			eq(schema.notificationPreference.dailyExpenseReminder, true),
			eq(schema.notificationPreference.paydayReminder, true),
			eq(schema.notificationPreference.hMinusLockReminder, true)
		)
	];

	if (cursor) {
		conditions.push(gt(schema.user.id, cursor));
	}

	const rows = await db
		.select({
			userId: schema.user.id,
			payDay: schema.userSettings.payDay,
			incomeMode: schema.userSettings.incomeMode,
			prefId: schema.notificationPreference.id,
			pushEnabled: schema.notificationPreference.pushEnabled,
			dailyExpenseReminder: schema.notificationPreference.dailyExpenseReminder,
			dailyReminderHour: schema.notificationPreference.dailyReminderHour,
			paydayReminder: schema.notificationPreference.paydayReminder,
			hMinusLockReminder: schema.notificationPreference.hMinusLockReminder,
			budgetAlertThreshold: schema.notificationPreference.budgetAlertThreshold,
			savingsMilestoneEnabled: schema.notificationPreference.savingsMilestoneEnabled,
			blogUpdatesEnabled: schema.notificationPreference.blogUpdatesEnabled,
			timezone: schema.notificationPreference.timezone
		})
		.from(schema.user)
		.leftJoin(schema.userSettings, eq(schema.userSettings.userId, schema.user.id))
		.leftJoin(
			schema.notificationPreference,
			eq(schema.notificationPreference.userId, schema.user.id)
		)
		.where(and(...conditions))
		.orderBy(schema.user.id)
		.limit(limit + 1);

	const hasMoreRows = rows.length > limit;
	const batchRows = hasMoreRows ? rows.slice(0, limit) : rows;
	let nextCursor =
		hasMoreRows && batchRows.length > 0 ? batchRows[batchRows.length - 1].userId : null;
	let hasMore = hasMoreRows;

	if (batchRows.length === 0) {
		return {
			processedUsers: 0,
			matchedHourUsers: 0,
			triggeredNotifications: 0,
			pushScheduled: 0,
			pushAttempted: 0,
			nextCursor: null,
			hasMore: false,
			evaluatedAt: now.toISOString()
		};
	}

	const candidatesMatchingHour: ScheduledRuleCandidate[] = [];
	const rule1UserDates = new Map<string, string>();

	for (const row of batchRows) {
		const preferences = rowToPreferenceDTO(row);
		const { localDateISO, localHour } = getLocalTimeParts(now, preferences.timezone);

		if (!shouldEvaluateUserAtHour(localHour, preferences)) {
			continue;
		}

		const payDay = row.payDay ?? 1;
		candidatesMatchingHour.push({
			userId: row.userId,
			payDay,
			incomeMode: normalizeIncomeMode(row.incomeMode),
			preferences,
			localDateISO,
			localHour
		});

		if (isDailyReminderDue(localHour, preferences)) {
			rule1UserDates.set(row.userId, localDateISO);
		}
	}

	if (candidatesMatchingHour.length === 0) {
		return {
			processedUsers: batchRows.length,
			matchedHourUsers: 0,
			triggeredNotifications: 0,
			pushScheduled: 0,
			pushAttempted: 0,
			nextCursor,
			hasMore,
			evaluatedAt: now.toISOString()
		};
	}

	const matchingUserIds = candidatesMatchingHour.map((c) => c.userId);
	const rule1UserIds = Array.from(rule1UserDates.keys());
	const uniqueRule1Dates = Array.from(new Set(rule1UserDates.values()));

	const [periodRows, expenseRows] = await Promise.all([
		db
			.select({
				userId: schema.monthlyPeriod.userId,
				startDate: schema.monthlyPeriod.startDate,
				endDate: schema.monthlyPeriod.endDate,
				payDay: schema.monthlyPeriod.payDay,
				incomeMode: schema.monthlyPeriod.incomeMode,
				incomeConfirmedAt: schema.monthlyPeriod.incomeConfirmedAt,
				payDateConfirmedFor: schema.monthlyPeriod.payDateConfirmedFor,
				nextPayDateOverride: schema.monthlyPeriod.nextPayDateOverride
			})
			.from(schema.monthlyPeriod)
			.where(
				and(
					inArray(schema.monthlyPeriod.userId, matchingUserIds),
					eq(schema.monthlyPeriod.status, 'active')
				)
			)
			.orderBy(desc(schema.monthlyPeriod.createdAt)),
		rule1UserIds.length > 0 && uniqueRule1Dates.length > 0
			? db
					.select({
						userId: schema.expense.userId,
						date: schema.expense.date
					})
					.from(schema.expense)
					.where(
						and(
							inArray(schema.expense.userId, rule1UserIds),
							inArray(schema.expense.date, uniqueRule1Dates)
						)
					)
			: Promise.resolve([])
	]);

	const activePeriodByUser = new Map<string, ActivePeriodSnapshot>();
	for (const periodRow of periodRows) {
		if (!activePeriodByUser.has(periodRow.userId)) {
			activePeriodByUser.set(periodRow.userId, {
				startDate: periodRow.startDate,
				endDate: periodRow.endDate,
				payDay: periodRow.payDay,
				incomeMode: normalizeIncomeMode(periodRow.incomeMode),
				incomeConfirmedAt: periodRow.incomeConfirmedAt,
				payDateConfirmedFor: periodRow.payDateConfirmedFor,
				nextPayDateOverride: periodRow.nextPayDateOverride
			});
		}
	}

	const recordedUserDates = new Set(expenseRows.map((row) => `${row.userId}:${row.date}`));

	let triggeredNotifications = 0;
	let pushScheduled = 0;
	let pushAttempted = 0;
	let matchedProcessedCount = 0;

	// Await inline inside cron batch so pushAttempted is measured per subrequest before exceeding Cloudflare limits
	for (let i = 0; i < candidatesMatchingHour.length; i += 1) {
		const candidate = candidatesMatchingHour[i];
		const activePeriod = activePeriodByUser.get(candidate.userId) ?? null;
		const hasExpenseToday = recordedUserDates.has(`${candidate.userId}:${candidate.localDateISO}`);
		const events = evaluateScheduledRulesForUser(candidate, activePeriod, hasExpenseToday);

		for (const event of events) {
			const dispatchRes = await dispatchUnifiedNotification(d1, event, {
				platformEnv,
				fetchFn: options.fetchFn
			});
			if (dispatchRes.created) {
				triggeredNotifications += 1;
				if (dispatchRes.pushScheduled) {
					pushScheduled += 1;
				}
				pushAttempted += dispatchRes.pushAttempted;
			}
		}

		matchedProcessedCount += 1;

		const hasRemainingInBatch = i < candidatesMatchingHour.length - 1;
		if (pushAttempted >= maxPushFetches && (hasRemainingInBatch || hasMoreRows)) {
			nextCursor = candidate.userId;
			hasMore = true;
			break;
		}
	}

	return {
		processedUsers: batchRows.length,
		matchedHourUsers: matchedProcessedCount,
		triggeredNotifications,
		pushScheduled,
		pushAttempted,
		nextCursor,
		hasMore,
		evaluatedAt: now.toISOString()
	};
}
