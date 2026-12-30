export const DEFAULT_TIMEZONE = 'Asia/Jakarta';
export const PAY_DATE_CONFIRM_WINDOW_DAYS = 3;
export const MAX_ONE_TIME_PAY_DATE_DELAY_DAYS = 20;
const MS_PER_DAY = 86_400_000;

/**
 * Returns the number of days in a given month (0-indexed monthIndex).
 */
export function getDaysInMonth(year: number, monthIndex: number): number {
	return new Date(year, monthIndex + 1, 0).getDate();
}

export interface PeriodWindowInput {
	startDate: string;
	endDate: string;
	payDay: number;
	incomeMode?: 'with_income' | 'no_income';
	incomeConfirmedAt?: Date | string | null;
	nextPayDateOverride?: string | null;
	payDateConfirmedFor?: string | null;
}

export interface PayDayTransitionPreview {
	originalEndDate: string;
	baseUpcomingPayDate: string;
	effectiveEndDate: string;
	nextPeriodStartDate: string;
	isExtended: boolean;
	isPendingChange: boolean;
	isOneTimeOverride: boolean;
	hasScheduledPayDayChange: boolean;
	daysUntilNextPayDate?: number;
}

export interface PayDateConfirmationGateState {
	shouldPrompt: boolean;
	upcomingPayDate: string;
	baseUpcomingPayDate: string;
	effectiveEndDate: string;
	originalEndDate: string;
	daysUntilPayDate: number;
	isAlreadyConfirmed: boolean;
	isOneTimeOverride: boolean;
	isInTransition: boolean;
	routinePayDay: number;
	activePeriodPayDay: number;
	minOneTimeDate: string;
	maxOneTimeDate: string;
}

export type PayDateConfirmationMode = 'keep' | 'delay_once' | 'delay_forever';

export type ValidatePayDateConfirmationResult =
	| { valid: true; mode: 'keep'; targetPayDate: string }
	| { valid: true; mode: 'revert_override'; targetPayDate: string; newEndDate: string }
	| { valid: true; mode: 'delay_once'; targetPayDate: string; newEndDate: string }
	| {
			valid: true;
			mode: 'delay_forever';
			payDay: number;
			targetPayDate: string;
			newEndDate: string;
	  }
	| { valid: false; error: string };

export type PeriodTransitionDecision =
	| { action: 'keep' }
	| { action: 'extend'; newEndDate: string }
	| { action: 'rollover'; startDate: string; endDate: string; payDay: number };

/**
 * Checks whether a value is a real calendar date formatted as 'YYYY-MM-DD'.
 */
export function isValidISODate(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [y, m, d] = value.split('-').map((part) => Number(part));
	if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
	const check = new Date(Date.UTC(y, m - 1, d));
	return !Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === value;
}

/**
 * Checks whether a string is a valid IANA time zone identifier.
 */
export function isValidIanaTimeZone(timeZone: unknown): timeZone is string {
	if (typeof timeZone !== 'string') return false;
	const trimmed = timeZone.trim();
	if (!trimmed || trimmed.length > 64) return false;

	try {
		new Intl.DateTimeFormat(undefined, { timeZone: trimmed });
		return true;
	} catch {
		return false;
	}
}

/**
 * Resolves a candidate timezone to a valid IANA timezone, falling back to DEFAULT_TIMEZONE.
 */
export function resolveTimeZone(timeZone?: string | null): string {
	return isValidIanaTimeZone(timeZone) ? timeZone.trim() : DEFAULT_TIMEZONE;
}

/**
 * Formats a Date into 'YYYY-MM-DD' in the given IANA timezone (default Asia/Jakarta).
 */
export function formatDateISOInTimeZone(date: Date = new Date(), timeZone?: string | null): string {
	const safeZone = resolveTimeZone(timeZone);
	const formatter = new Intl.DateTimeFormat('en-CA', {
		timeZone: safeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	});

	const parts = formatter.formatToParts(date);
	const values: Record<string, string> = {};
	for (const part of parts) {
		if (part.type !== 'literal') {
			values[part.type] = part.value;
		}
	}

	return `${values.year}-${values.month}-${values.day}`;
}

function parseISODateParts(dateISO: string): [number, number, number] {
	const [y, m, d] = dateISO.split('-').map((part) => Number(part));
	return [y, m, d];
}

function formatPartsISO(year: number, monthIndex0: number, day: number): string {
	return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Adds or subtracts calendar days in a DST-safe UTC calendar calculation.
 */
export function addDaysISO(dateISO: string, deltaDays: number): string {
	const [y, m, d] = parseISODateParts(dateISO);
	return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

/**
 * Computes integer calendar day difference (`laterISO - earlierISO`).
 */
export function diffDaysISO(laterISO: string, earlierISO: string): number {
	const [ly, lm, ld] = parseISODateParts(laterISO);
	const [ey, em, ed] = parseISODateParts(earlierISO);
	return Math.round((Date.UTC(ly, lm - 1, ld) - Date.UTC(ey, em - 1, ed)) / MS_PER_DAY);
}

/**
 * Returns the first clamped occurrence of `payDay` that is on or after `minDateISO`.
 */
export function getFirstPayDateOnOrAfter(minDateISO: string, payDay: number): string {
	const [year, month1, day] = parseISODateParts(minDateISO);
	const month0 = month1 - 1;

	const clampedCurrent = Math.min(payDay, getDaysInMonth(year, month0));
	if (day <= clampedCurrent) {
		return formatPartsISO(year, month0, clampedCurrent);
	}

	const nextYear = month0 === 11 ? year + 1 : year;
	const nextMonth0 = month0 === 11 ? 0 : month0 + 1;
	const clampedNext = Math.min(payDay, getDaysInMonth(nextYear, nextMonth0));
	return formatPartsISO(nextYear, nextMonth0, clampedNext);
}

/**
 * Calculates the end date (H-1 before next clamped `payDay`) for a cycle starting on `cycleStartISO`.
 */
export function calculateCycleEndDate(cycleStartISO: string, payDay: number): string {
	const nextPayDate = getFirstPayDateOnOrAfter(addDaysISO(cycleStartISO, 1), payDay);
	return addDaysISO(nextPayDate, -1);
}

/**
 * Checks if a period has expired in the given timezone.
 * A period is expired if today's ISO date is strictly greater than endDate.
 */
export function isPeriodExpired(
	endDate: string,
	today: Date = new Date(),
	timeZone?: string | null
): boolean {
	const todayISO = formatDateISOInTimeZone(today, timeZone);
	return todayISO > endDate;
}

/**
 * Calculates start_date and end_date for the cycle covering `todayISO` given `payDay`.
 */
export function calculateCurrentPeriodDatesFromISO(
	todayISO: string,
	payDay: number
): { startDate: string; endDate: string } {
	const [currentYear, currentMonth1, currentDay] = parseISODateParts(todayISO);
	const currentMonth = currentMonth1 - 1; // 0-indexed (0 = Jan, 11 = Dec)

	const daysInCurrentMonth = getDaysInMonth(currentYear, currentMonth);
	const clampedPayDayCurrent = Math.min(payDay, daysInCurrentMonth);

	let startYear: number;
	let startMonth: number;
	let startDay: number;

	let nextYear: number;
	let nextMonth: number;
	let nextDay: number;

	if (currentDay < clampedPayDayCurrent) {
		if (currentMonth === 0) {
			startYear = currentYear - 1;
			startMonth = 11;
		} else {
			startYear = currentYear;
			startMonth = currentMonth - 1;
		}
		startDay = Math.min(payDay, getDaysInMonth(startYear, startMonth));

		nextYear = currentYear;
		nextMonth = currentMonth;
		nextDay = clampedPayDayCurrent;
	} else {
		startYear = currentYear;
		startMonth = currentMonth;
		startDay = clampedPayDayCurrent;

		if (currentMonth === 11) {
			nextYear = currentYear + 1;
			nextMonth = 0;
		} else {
			nextYear = currentYear;
			nextMonth = currentMonth + 1;
		}
		nextDay = Math.min(payDay, getDaysInMonth(nextYear, nextMonth));
	}

	const startDate = formatPartsISO(startYear, startMonth, startDay);
	const endDate = addDaysISO(formatPartsISO(nextYear, nextMonth, nextDay), -1);

	return { startDate, endDate };
}

/**
 * Calculates start_date and end_date for the current active monthly period
 * based on user's payDay and a given reference date (today) in `timeZone`.
 */
export function calculateCurrentPeriodDates(
	today: Date,
	payDay: number,
	timeZone?: string | null
): { startDate: string; endDate: string } {
	return calculateCurrentPeriodDatesFromISO(formatDateISOInTimeZone(today, timeZone), payDay);
}

/**
 * Previews how a pending or saved `targetPayDay` (or active `nextPayDateOverride`)
 * affects the currently active period under Bridge Extension: never truncates or overlaps.
 *
 * When `todayISO` is provided and `todayISO <= originalEndDate`, anchors routine
 * transitions from `originalEndDate + 1` so an eager `end_date` update can be reverted cleanly.
 */
export function previewPayDayTransition(
	activePeriod: PeriodWindowInput,
	targetPayDay: number,
	todayISO?: string
): PayDayTransitionPreview {
	const originalEndDate = calculateCycleEndDate(activePeriod.startDate, activePeriod.payDay);
	const originalNextStart = addDaysISO(originalEndDate, 1);
	const hasScheduledPayDayChange = targetPayDay !== activePeriod.payDay;
	const isExtended = activePeriod.endDate > originalEndDate;
	const baseUpcomingPayDate = getFirstPayDateOnOrAfter(originalNextStart, targetPayDay);

	const overrideDate = isValidISODate(activePeriod.nextPayDateOverride)
		? activePeriod.nextPayDateOverride
		: null;
	let nextPeriodStartDate: string;

	if (overrideDate) {
		nextPeriodStartDate = overrideDate;
	} else {
		const anchor =
			todayISO && todayISO <= originalEndDate
				? originalNextStart
				: addDaysISO(activePeriod.endDate, 1);
		nextPeriodStartDate = getFirstPayDateOnOrAfter(anchor, targetPayDay);
	}

	const effectiveEndDate = addDaysISO(nextPeriodStartDate, -1);
	const isOneTimeOverride = overrideDate !== null;
	const isPendingChange =
		(hasScheduledPayDayChange || isOneTimeOverride) && effectiveEndDate > activePeriod.endDate;

	const preview: PayDayTransitionPreview = {
		originalEndDate,
		baseUpcomingPayDate,
		effectiveEndDate,
		nextPeriodStartDate,
		isExtended,
		isPendingChange,
		isOneTimeOverride,
		hasScheduledPayDayChange
	};

	if (todayISO && isValidISODate(todayISO)) {
		preview.daysUntilNextPayDate = diffDaysISO(nextPeriodStartDate, todayISO);
	}

	return preview;
}

/**
 * Evaluates whether the blocking H-3..H-1 Pay Date Confirmation modal should open.
 * Only prompts when monthly income for the active period is already confirmed,
 * today is within 1..3 days before the upcoming pay date, and that pay date has not
 * yet been confirmed on the active monthly_period record.
 */
export function evaluatePayDateConfirmationGate(
	activePeriod: PeriodWindowInput | null | undefined,
	routinePayDay: number,
	todayISO: string
): PayDateConfirmationGateState | null {
	if (!activePeriod || activePeriod.incomeMode === 'no_income' || !isValidISODate(todayISO)) {
		return null;
	}

	const preview = previewPayDayTransition(activePeriod, routinePayDay, todayISO);
	const daysUntilPayDate = diffDaysISO(preview.nextPeriodStartDate, todayISO);
	const isAlreadyConfirmed = activePeriod.payDateConfirmedFor === preview.nextPeriodStartDate;
	const inWindow = daysUntilPayDate >= 1 && daysUntilPayDate <= PAY_DATE_CONFIRM_WINDOW_DAYS;
	const hasConfirmedIncome =
		activePeriod.incomeConfirmedAt !== null && activePeriod.incomeConfirmedAt !== undefined;

	const minAnchor = preview.nextPeriodStartDate > todayISO ? preview.nextPeriodStartDate : todayISO;
	const minOneTimeDate = addDaysISO(minAnchor, 1);
	const maxOneTimeDate = addDaysISO(preview.baseUpcomingPayDate, MAX_ONE_TIME_PAY_DATE_DELAY_DAYS);

	return {
		shouldPrompt: hasConfirmedIncome && inWindow && !isAlreadyConfirmed,
		upcomingPayDate: preview.nextPeriodStartDate,
		baseUpcomingPayDate: preview.baseUpcomingPayDate,
		effectiveEndDate: preview.effectiveEndDate,
		originalEndDate: preview.originalEndDate,
		daysUntilPayDate,
		isAlreadyConfirmed,
		isOneTimeOverride: preview.isOneTimeOverride,
		isInTransition: preview.isExtended && todayISO > preview.originalEndDate,
		routinePayDay,
		activePeriodPayDay: activePeriod.payDay,
		minOneTimeDate,
		maxOneTimeDate
	};
}

export interface ValidatePayDateConfirmationOptions {
	locale?: 'id' | 'en';
	/** Allows shortening or reverting an active one-time override back to the base upcoming pay date (used in /settings). */
	allowShortenOrRevert?: boolean;
}

/**
 * Validates input submitted from the H-3..H-1 Pay Date Confirmation modal or /settings override editor.
 */
export function validatePayDateConfirmationInput(
	activePeriod: PeriodWindowInput,
	routinePayDay: number,
	todayISO: string,
	input: {
		mode?: unknown;
		newPayDate?: unknown;
		newPayDay?: unknown;
	},
	options: ValidatePayDateConfirmationOptions = {}
): ValidatePayDateConfirmationResult {
	const locale = options.locale === 'en' ? 'en' : 'id';
	const preview = previewPayDayTransition(activePeriod, routinePayDay, todayISO);

	if (todayISO >= preview.nextPeriodStartDate) {
		return {
			valid: false,
			error:
				locale === 'en'
					? 'Pay Date can no longer be adjusted because Pay Date has arrived.'
					: 'Tanggal Gajian tidak dapat disesuaikan lagi karena Tanggal Gajian sudah tiba.'
		};
	}

	const mode = input.mode;
	if (mode === 'keep') {
		return {
			valid: true,
			mode: 'keep',
			targetPayDate: preview.nextPeriodStartDate
		};
	}

	if (mode === 'delay_once') {
		const rawDate = typeof input.newPayDate === 'string' ? input.newPayDate.trim() : '';
		if (!isValidISODate(rawDate)) {
			return {
				valid: false,
				error:
					locale === 'en'
						? 'Please choose a valid upcoming Pay Date (YYYY-MM-DD).'
						: 'Harap pilih Tanggal Gajian baru yang valid (YYYY-MM-DD).'
			};
		}

		const tomorrowISO = addDaysISO(todayISO, 1);
		const minDate = options.allowShortenOrRevert
			? preview.baseUpcomingPayDate > tomorrowISO
				? preview.baseUpcomingPayDate
				: tomorrowISO
			: addDaysISO(
					preview.nextPeriodStartDate > todayISO ? preview.nextPeriodStartDate : todayISO,
					1
				);
		const maxDate = addDaysISO(preview.baseUpcomingPayDate, MAX_ONE_TIME_PAY_DATE_DELAY_DAYS);

		if (rawDate < minDate) {
			return {
				valid: false,
				error:
					locale === 'en'
						? `The adjusted Pay Date must be on or after ${minDate}.`
						: `Tanggal Gajian penyesuaian minimal pada ${minDate}.`
			};
		}

		if (rawDate > maxDate) {
			return {
				valid: false,
				error:
					locale === 'en'
						? `A one-time delay cannot exceed ${MAX_ONE_TIME_PAY_DATE_DELAY_DAYS} days (maximum ${maxDate}).`
						: `Penundaan satu kali maksimal ${MAX_ONE_TIME_PAY_DATE_DELAY_DAYS} hari (maksimal ${maxDate}).`
			};
		}

		if (options.allowShortenOrRevert && rawDate === preview.baseUpcomingPayDate) {
			return {
				valid: true,
				mode: 'revert_override',
				targetPayDate: rawDate,
				newEndDate: addDaysISO(rawDate, -1)
			};
		}

		return {
			valid: true,
			mode: 'delay_once',
			targetPayDate: rawDate,
			newEndDate: addDaysISO(rawDate, -1)
		};
	}

	if (mode === 'delay_forever') {
		const rawDay = input.newPayDay;
		const parsed =
			typeof rawDay === 'number'
				? rawDay
				: typeof rawDay === 'string' && /^\d+$/.test(rawDay.trim())
					? parseInt(rawDay.trim(), 10)
					: NaN;

		if (Number.isNaN(parsed) || !Number.isInteger(parsed) || parsed < 1 || parsed > 31) {
			return {
				valid: false,
				error:
					locale === 'en'
						? 'Pay Date must be a whole number between 1 and 31.'
						: 'Tanggal Gajian harus berupa angka antara 1 sampai 31.'
			};
		}

		if (parsed === routinePayDay) {
			return {
				valid: false,
				error:
					locale === 'en'
						? 'Choose a different Pay Date or confirm the current schedule.'
						: 'Pilih angka Tanggal Gajian yang berbeda atau konfirmasi jadwal saat ini.'
			};
		}

		const newNextStartDate = getFirstPayDateOnOrAfter(
			addDaysISO(preview.nextPeriodStartDate, 1),
			parsed
		);

		return {
			valid: true,
			mode: 'delay_forever',
			payDay: parsed,
			targetPayDate: newNextStartDate,
			newEndDate: addDaysISO(newNextStartDate, -1)
		};
	}

	return {
		valid: false,
		error:
			locale === 'en'
				? 'Invalid Pay Date confirmation option.'
				: 'Pilihan konfirmasi Tanggal Gajian tidak valid.'
	};
}

/**
 * Determines whether the active period should be kept, extended (bridge until new payDay),
 * or rolled over into a new monthly period as of `todayISO`.
 * Shared by both `ensureActivePeriod` and the notification scheduler.
 */
export function resolvePeriodTransition(
	activePeriod: PeriodWindowInput,
	targetPayDay: number,
	todayISO: string
): PeriodTransitionDecision {
	if (todayISO <= activePeriod.endDate) {
		return { action: 'keep' };
	}

	const preview = previewPayDayTransition(activePeriod, targetPayDay, todayISO);

	if (preview.nextPeriodStartDate > todayISO) {
		return {
			action: 'extend',
			newEndDate: preview.effectiveEndDate
		};
	}

	const firstNewCycleEnd = calculateCycleEndDate(preview.nextPeriodStartDate, targetPayDay);
	if (todayISO <= firstNewCycleEnd) {
		return {
			action: 'rollover',
			startDate: preview.nextPeriodStartDate,
			endDate: firstNewCycleEnd,
			payDay: targetPayDay
		};
	}

	// Gap period (> 1 full cycle absent): jump to the cycle covering todayISO
	const fallback = calculateCurrentPeriodDatesFromISO(todayISO, targetPayDay);
	return {
		action: 'rollover',
		startDate: fallback.startDate,
		endDate: fallback.endDate,
		payDay: targetPayDay
	};
}
