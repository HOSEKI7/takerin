import { eq, and, desc, isNull } from 'drizzle-orm';
import { getDb } from './index.js';
import * as schema from './schema.js';
import {
	DEFAULT_TIMEZONE,
	formatDateISOInTimeZone,
	resolvePeriodTransition,
	resolveTimeZone
} from '#lib/validation/period.js';
import { calculateTotalIncome, type IncomeSourceInput } from '#lib/validation/onboarding.js';

export type { IncomeSourceInput };

export interface EnsureActivePeriodResult {
	period: typeof schema.monthlyPeriod.$inferSelect | null;
	transitioned: boolean;
	extended?: boolean;
}

interface CachedActivePeriod {
	period: typeof schema.monthlyPeriod.$inferSelect | null;
	payDay: number;
	timeZone: string;
	cachedAt: number;
}

const activePeriodCache = new Map<string, CachedActivePeriod>();
const ACTIVE_PERIOD_CACHE_TTL_MS = 60_000; // 60 seconds

export function invalidateActivePeriodCache(userId?: string): void {
	if (userId) {
		activePeriodCache.delete(userId);
	} else {
		activePeriodCache.clear();
	}
}

function isUniqueConstraintError(err: unknown): boolean {
	if (!err) return false;
	const msg = err instanceof Error ? err.message : String(err);
	const causeMsg = err instanceof Error && err.cause instanceof Error ? err.cause.message : '';
	const combined = `${msg} ${causeMsg}`;
	return /UNIQUE constraint failed/i.test(combined);
}

/**
 * Ensures that the user has an up-to-date active monthly period using their configured timezone
 * (from notification_preference.timezone, falling back to Asia/Jakarta).
 *
 * When todayISO > activePeriod.endDate:
 * - If user changed payDay and the next occurrence of the new payDay is still in the future,
 *   extends the active period in place (Lazy Bridge Extension) without resetting or overlapping.
 * - Otherwise, rolls over atomically: marks old period 'completed', inserts the new active period,
 *   clones active categories (omitting frozen), and clones income sources with fresh 0 expenses.
 *
 * Handles concurrent rollover races idempotently via partial unique index fallback.
 */
export async function ensureActivePeriod(
	d1: D1Database,
	userId: string,
	now?: Date,
	timeZoneOverride?: string | null
): Promise<EnsureActivePeriodResult> {
	const effectiveNow = now ?? new Date();

	// Only utilize in-memory caching when running in real-time mode (now & timeZoneOverride not overridden)
	if (!now && !timeZoneOverride) {
		const cached = activePeriodCache.get(userId);
		if (cached && Date.now() - cached.cachedAt < ACTIVE_PERIOD_CACHE_TTL_MS && cached.period) {
			const cachedTodayISO = formatDateISOInTimeZone(effectiveNow, cached.timeZone);
			const cachedDecision = resolvePeriodTransition(cached.period, cached.payDay, cachedTodayISO);
			if (cachedDecision.action === 'keep') {
				return { period: cached.period, transitioned: false };
			}
		}
	}

	const db = getDb(d1);

	// 1. Fetch current active period, userSettings (latest payDay), and user timezone concurrently
	const [activePeriods, settingsList, prefRows] = await Promise.all([
		db
			.select()
			.from(schema.monthlyPeriod)
			.where(
				and(eq(schema.monthlyPeriod.userId, userId), eq(schema.monthlyPeriod.status, 'active'))
			)
			.orderBy(desc(schema.monthlyPeriod.createdAt))
			.limit(1),
		db
			.select({ payDay: schema.userSettings.payDay })
			.from(schema.userSettings)
			.where(eq(schema.userSettings.userId, userId))
			.limit(1),
		timeZoneOverride
			? Promise.resolve([])
			: db
					.select({ timezone: schema.notificationPreference.timezone })
					.from(schema.notificationPreference)
					.where(eq(schema.notificationPreference.userId, userId))
					.limit(1)
					.catch(() => [] as Array<{ timezone: string }>)
	]);

	const activePeriod = activePeriods[0] ?? null;

	if (!activePeriod) {
		activePeriodCache.delete(userId);
		return { period: null, transitioned: false };
	}

	const payDay = settingsList[0]?.payDay ?? activePeriod.payDay;
	const timeZone = resolveTimeZone(timeZoneOverride ?? prefRows[0]?.timezone ?? DEFAULT_TIMEZONE);
	const todayISO = formatDateISOInTimeZone(effectiveNow, timeZone);

	const decision = resolvePeriodTransition(activePeriod, payDay, todayISO);

	// 2. Active period still covers todayISO
	if (decision.action === 'keep') {
		if (!now && !timeZoneOverride) {
			activePeriodCache.set(userId, {
				period: activePeriod,
				payDay,
				timeZone,
				cachedAt: Date.now()
			});
		}
		return { period: activePeriod, transitioned: false };
	}

	// 3. Lazy Bridge Extension: keep current period active until H-1 before new payDay
	if (decision.action === 'extend') {
		await db
			.update(schema.monthlyPeriod)
			.set({ endDate: decision.newEndDate })
			.where(
				and(eq(schema.monthlyPeriod.id, activePeriod.id), eq(schema.monthlyPeriod.status, 'active'))
			);

		const extendedPeriod: typeof schema.monthlyPeriod.$inferSelect = {
			...activePeriod,
			endDate: decision.newEndDate
		};

		if (!now && !timeZoneOverride) {
			activePeriodCache.set(userId, {
				period: extendedPeriod,
				payDay,
				timeZone,
				cachedAt: Date.now()
			});
		}

		return { period: extendedPeriod, transitioned: false, extended: true };
	}

	// 4. Rollover to new active period atomically
	const [activeCategories, periodIncomeSources] = await Promise.all([
		db
			.select()
			.from(schema.category)
			.where(
				and(
					eq(schema.category.userId, userId),
					eq(schema.category.periodId, activePeriod.id),
					eq(schema.category.status, 'active')
				)
			),
		db
			.select()
			.from(schema.incomeSource)
			.where(
				and(
					eq(schema.incomeSource.userId, userId),
					eq(schema.incomeSource.periodId, activePeriod.id)
				)
			)
	]);

	let incomeSources = periodIncomeSources;
	// Fallback for legacy records without periodId
	if (incomeSources.length === 0) {
		incomeSources = await db
			.select()
			.from(schema.incomeSource)
			.where(and(eq(schema.incomeSource.userId, userId), isNull(schema.incomeSource.periodId)));
	}

	const totalIncome =
		incomeSources.length > 0 ? calculateTotalIncome(incomeSources) : activePeriod.totalIncome;

	const newPeriodId = crypto.randomUUID();
	const newPeriodRecord: typeof schema.monthlyPeriod.$inferSelect = {
		id: newPeriodId,
		userId,
		startDate: decision.startDate,
		endDate: decision.endDate,
		payDay: decision.payDay,
		totalIncome,
		status: 'active',
		aiSummary: null,
		incomeConfirmedAt: null,
		payDateConfirmedFor: null,
		nextPayDateOverride: null,
		createdAt: effectiveNow
	};

	// Prepare atomic batch statements
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const batchStatements: any[] = [];

	// Update old period to 'completed' (guarded by status = 'active')
	batchStatements.push(
		db
			.update(schema.monthlyPeriod)
			.set({ status: 'completed' })
			.where(
				and(eq(schema.monthlyPeriod.id, activePeriod.id), eq(schema.monthlyPeriod.status, 'active'))
			)
	);

	// Insert new active monthly period
	batchStatements.push(db.insert(schema.monthlyPeriod).values(newPeriodRecord));

	// Clone active categories to the new period
	if (activeCategories.length > 0) {
		const newCategories = activeCategories.map((c) => ({
			id: crypto.randomUUID(),
			userId,
			periodId: newPeriodId,
			name: c.name,
			percentage: c.percentage,
			isSavings: c.isSavings,
			status: 'active',
			createdAt: effectiveNow,
			updatedAt: effectiveNow
		}));

		batchStatements.push(db.insert(schema.category).values(newCategories));
	}

	// Clone income sources to the new period
	if (incomeSources.length > 0) {
		const newIncomeSources = incomeSources.map((s) => ({
			id: crypto.randomUUID(),
			userId,
			periodId: newPeriodId,
			name: s.name,
			amount: s.amount,
			createdAt: effectiveNow,
			updatedAt: effectiveNow
		}));

		batchStatements.push(db.insert(schema.incomeSource).values(newIncomeSources));
	}

	try {
		await db.batch(batchStatements as [(typeof batchStatements)[0], ...typeof batchStatements]);
	} catch (err) {
		if (isUniqueConstraintError(err)) {
			// Another concurrent request already rolled over this user's active period
			const winners = await db
				.select()
				.from(schema.monthlyPeriod)
				.where(
					and(eq(schema.monthlyPeriod.userId, userId), eq(schema.monthlyPeriod.status, 'active'))
				)
				.orderBy(desc(schema.monthlyPeriod.createdAt))
				.limit(1);

			const winner = winners[0] ?? null;
			if (winner) {
				if (!now && !timeZoneOverride) {
					activePeriodCache.set(userId, {
						period: winner,
						payDay,
						timeZone,
						cachedAt: Date.now()
					});
				}
				return { period: winner, transitioned: false };
			}
		}
		throw err;
	}

	if (!now && !timeZoneOverride) {
		activePeriodCache.set(userId, {
			period: newPeriodRecord,
			payDay,
			timeZone,
			cachedAt: Date.now()
		});
	}

	return {
		period: newPeriodRecord,
		transitioned: true
	};
}

export interface ConfirmPeriodIncomeResult {
	success: boolean;
	totalIncome: number;
	incomeConfirmedAt: Date;
}

/**
 * Confirms or updates income sources for an active monthly period atomically.
 * 1. Validates that incomeSources contains at least 1 valid item (non-empty name, amount > 0).
 * 2. Purges user's old income_source records and inserts the updated ones.
 * 3. Updates monthly_period.total_income with the sum of updated sources.
 * 4. Stamps monthly_period.income_confirmed_at = now.
 * Executed atomically in a single D1 batch.
 */
export async function confirmPeriodIncome(
	d1: D1Database,
	userId: string,
	periodId: string,
	incomeSources: IncomeSourceInput[],
	now: Date = new Date()
): Promise<ConfirmPeriodIncomeResult> {
	if (!incomeSources || !Array.isArray(incomeSources) || incomeSources.length === 0) {
		throw new Error('Minimal harus memiliki satu Sumber Pemasukan.');
	}

	for (const source of incomeSources) {
		const name = source?.name?.trim();
		const amount = Math.round(Number(source?.amount));
		if (!name) {
			throw new Error('Nama Sumber Pemasukan tidak boleh kosong.');
		}
		if (isNaN(amount) || amount <= 0) {
			throw new Error('Nominal Sumber Pemasukan harus lebih besar dari 0.');
		}
	}

	const db = getDb(d1);

	// Verify period exists, is active, and belongs to user
	const periods = await db
		.select()
		.from(schema.monthlyPeriod)
		.where(
			and(
				eq(schema.monthlyPeriod.id, periodId),
				eq(schema.monthlyPeriod.userId, userId),
				eq(schema.monthlyPeriod.status, 'active')
			)
		)
		.limit(1);

	if (periods.length === 0) {
		throw new Error('Periode Bulan tidak ditemukan atau tidak aktif.');
	}

	const totalIncome = calculateTotalIncome(incomeSources);

	const newSources = incomeSources.map((source) => ({
		id: crypto.randomUUID(),
		userId,
		periodId,
		name: source.name.trim(),
		amount: Math.round(Number(source.amount)),
		createdAt: now,
		updatedAt: now
	}));

	// Prepare atomic batch statements
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const batchStatements: any[] = [];

	// 1. Delete old income sources scoped to this active period
	batchStatements.push(
		db
			.delete(schema.incomeSource)
			.where(
				and(eq(schema.incomeSource.userId, userId), eq(schema.incomeSource.periodId, periodId))
			)
	);

	// 2. Insert new income sources
	batchStatements.push(db.insert(schema.incomeSource).values(newSources));

	// 3. Update monthly period total income & income_confirmed_at
	batchStatements.push(
		db
			.update(schema.monthlyPeriod)
			.set({
				totalIncome,
				incomeConfirmedAt: now
			})
			.where(
				and(
					eq(schema.monthlyPeriod.id, periodId),
					eq(schema.monthlyPeriod.userId, userId),
					eq(schema.monthlyPeriod.status, 'active')
				)
			)
	);

	await db.batch(batchStatements as [(typeof batchStatements)[0], ...typeof batchStatements]);

	invalidateActivePeriodCache(userId);

	return {
		success: true,
		totalIncome,
		incomeConfirmedAt: now
	};
}

/**
 * Fetches all income sources belonging to a specific monthly period.
 */
export async function getPeriodIncomeSources(d1: D1Database, userId: string, periodId: string) {
	const db = getDb(d1);
	return db
		.select()
		.from(schema.incomeSource)
		.where(and(eq(schema.incomeSource.userId, userId), eq(schema.incomeSource.periodId, periodId)));
}

export type ConfirmOrDelayPayDateDecision =
	| { mode: 'keep'; targetPayDate: string }
	| { mode: 'revert_override'; targetPayDate: string; newEndDate: string }
	| { mode: 'delay_once'; targetPayDate: string; newEndDate: string }
	| { mode: 'delay_forever'; payDay: number; targetPayDate: string; newEndDate: string };

export interface ConfirmOrDelayPayDateResult {
	success: true;
	mode: ConfirmOrDelayPayDateDecision['mode'];
	targetPayDate: string;
	endDate: string;
	payDay?: number;
	nextPayDateOverride: string | null;
	payDateConfirmedFor: string;
}

/**
 * Atomically records a user's H-3..H-1 Pay Date Confirmation or adjustment in D1.
 * - 'keep': marks the upcoming pay date as confirmed without shifting dates.
 * - 'delay_once': stores a one-time next_pay_date_override and eagerly extends end_date.
 * - 'revert_override': clears next_pay_date_override and restores end_date to routine cycle.
 * - 'delay_forever': updates user_settings.pay_day, clears any override, and eagerly extends end_date.
 */
export async function confirmOrDelayPayDate(
	d1: D1Database,
	userId: string,
	periodId: string,
	decision: ConfirmOrDelayPayDateDecision,
	now: Date = new Date()
): Promise<ConfirmOrDelayPayDateResult> {
	const db = getDb(d1);

	const periods = await db
		.select()
		.from(schema.monthlyPeriod)
		.where(
			and(
				eq(schema.monthlyPeriod.id, periodId),
				eq(schema.monthlyPeriod.userId, userId),
				eq(schema.monthlyPeriod.status, 'active')
			)
		)
		.limit(1);

	const activePeriod = periods[0];
	if (!activePeriod) {
		throw new Error('Periode Bulan tidak ditemukan atau tidak aktif.');
	}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const batchStatements: any[] = [];
	let endDate = activePeriod.endDate;
	let nextPayDateOverride: string | null = activePeriod.nextPayDateOverride ?? null;
	const payDateConfirmedFor = decision.targetPayDate;
	let updatedPayDay: number | undefined;

	if (decision.mode === 'keep') {
		batchStatements.push(
			db
				.update(schema.monthlyPeriod)
				.set({ payDateConfirmedFor })
				.where(
					and(
						eq(schema.monthlyPeriod.id, periodId),
						eq(schema.monthlyPeriod.userId, userId),
						eq(schema.monthlyPeriod.status, 'active')
					)
				)
		);
	} else if (decision.mode === 'delay_once') {
		endDate = decision.newEndDate;
		nextPayDateOverride = decision.targetPayDate;
		batchStatements.push(
			db
				.update(schema.monthlyPeriod)
				.set({
					endDate,
					nextPayDateOverride,
					payDateConfirmedFor
				})
				.where(
					and(
						eq(schema.monthlyPeriod.id, periodId),
						eq(schema.monthlyPeriod.userId, userId),
						eq(schema.monthlyPeriod.status, 'active')
					)
				)
		);
	} else if (decision.mode === 'revert_override') {
		endDate = decision.newEndDate;
		nextPayDateOverride = null;
		batchStatements.push(
			db
				.update(schema.monthlyPeriod)
				.set({
					endDate,
					nextPayDateOverride: null,
					payDateConfirmedFor
				})
				.where(
					and(
						eq(schema.monthlyPeriod.id, periodId),
						eq(schema.monthlyPeriod.userId, userId),
						eq(schema.monthlyPeriod.status, 'active')
					)
				)
		);
	} else {
		endDate = decision.newEndDate;
		nextPayDateOverride = null;
		updatedPayDay = decision.payDay;
		batchStatements.push(
			db
				.update(schema.userSettings)
				.set({
					payDay: decision.payDay,
					updatedAt: now
				})
				.where(eq(schema.userSettings.userId, userId))
		);
		batchStatements.push(
			db
				.update(schema.monthlyPeriod)
				.set({
					endDate,
					nextPayDateOverride: null,
					payDateConfirmedFor
				})
				.where(
					and(
						eq(schema.monthlyPeriod.id, periodId),
						eq(schema.monthlyPeriod.userId, userId),
						eq(schema.monthlyPeriod.status, 'active')
					)
				)
		);
	}

	await db.batch(batchStatements as [(typeof batchStatements)[0], ...typeof batchStatements]);
	invalidateActivePeriodCache(userId);

	return {
		success: true,
		mode: decision.mode,
		targetPayDate: decision.targetPayDate,
		endDate,
		...(updatedPayDay !== undefined ? { payDay: updatedPayDay } : {}),
		nextPayDateOverride,
		payDateConfirmedFor
	};
}
