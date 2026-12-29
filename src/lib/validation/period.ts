export const DEFAULT_TIMEZONE = 'Asia/Jakarta';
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
}

export interface PayDayTransitionPreview {
	originalEndDate: string;
	effectiveEndDate: string;
	nextPeriodStartDate: string;
	isExtended: boolean;
	isPendingChange: boolean;
	hasScheduledPayDayChange: boolean;
}

export type PeriodTransitionDecision =
	| { action: 'keep' }
	| { action: 'extend'; newEndDate: string }
	| { action: 'rollover'; startDate: string; endDate: string; payDay: number };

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
 * Previews how a pending or saved `targetPayDay` affects the currently active period
 * under Lazy Bridge Extension: never truncates or overlaps the current cycle.
 */
export function previewPayDayTransition(
	activePeriod: PeriodWindowInput,
	targetPayDay: number
): PayDayTransitionPreview {
	const originalEndDate = calculateCycleEndDate(activePeriod.startDate, activePeriod.payDay);
	const candidateNextStart = addDaysISO(activePeriod.endDate, 1);
	const nextPeriodStartDate = getFirstPayDateOnOrAfter(candidateNextStart, targetPayDay);
	const effectiveEndDate = addDaysISO(nextPeriodStartDate, -1);
	const isExtended = activePeriod.endDate > originalEndDate;
	const hasScheduledPayDayChange = targetPayDay !== activePeriod.payDay;
	const isPendingChange = hasScheduledPayDayChange && effectiveEndDate > activePeriod.endDate;

	return {
		originalEndDate,
		effectiveEndDate,
		nextPeriodStartDate,
		isExtended,
		isPendingChange,
		hasScheduledPayDayChange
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

	const preview = previewPayDayTransition(activePeriod, targetPayDay);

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
