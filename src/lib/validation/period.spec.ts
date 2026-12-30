import { describe, it, expect } from 'vitest';
import {
	isPeriodExpired,
	isValidISODate,
	calculateCurrentPeriodDates,
	formatDateISOInTimeZone,
	getFirstPayDateOnOrAfter,
	calculateCycleEndDate,
	previewPayDayTransition,
	evaluatePayDateConfirmationGate,
	validatePayDateConfirmationInput,
	resolvePeriodTransition
} from './period.js';

describe('Period Date & Lifecycle Calculations', () => {
	describe('isPeriodExpired', () => {
		it('returns false when today is before or on endDate', () => {
			const endDate = '2026-10-24';
			expect(isPeriodExpired(endDate, new Date('2026-10-20'))).toBe(false);
			expect(isPeriodExpired(endDate, new Date('2026-10-24'))).toBe(false);
		});

		it('returns true when today is strictly after endDate', () => {
			const endDate = '2026-10-24';
			expect(isPeriodExpired(endDate, new Date('2026-10-25'))).toBe(true);
			expect(isPeriodExpired(endDate, new Date('2026-11-01'))).toBe(true);
		});
	});

	describe('calculateCurrentPeriodDates', () => {
		it('calculates current period when today is before payDay in the month', () => {
			// Today is Oct 21, payDay is 25 -> cycle started in Sept 25, ends Oct 24
			const today = new Date('2026-10-21');
			const payDay = 25;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2026-09-25');
			expect(endDate).toBe('2026-10-24');
		});

		it('calculates current period when today is exactly on payDay', () => {
			// Today is Oct 25, payDay is 25 -> cycle started Oct 25, ends Nov 24
			const today = new Date('2026-10-25');
			const payDay = 25;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2026-10-25');
			expect(endDate).toBe('2026-11-24');
		});

		it('calculates current period when today is after payDay in the month', () => {
			// Today is Oct 28, payDay is 25 -> cycle started Oct 25, ends Nov 24
			const today = new Date('2026-10-28');
			const payDay = 25;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2026-10-25');
			expect(endDate).toBe('2026-11-24');
		});

		it('handles payDay fallback when month has 30 days and payDay is 31', () => {
			// Today is May 15, payDay is 31.
			// Current cycle started in April (30 days) -> clamped to 2026-04-30
			// Next payDay in May (31 days) -> 2026-05-31 -> ends 1 day before -> 2026-05-30
			const today = new Date('2026-05-15');
			const payDay = 31;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2026-04-30');
			expect(endDate).toBe('2026-05-30');
		});

		it('handles payDay fallback when previous month is February (28 days)', () => {
			// 2026 is non-leap year (Feb has 28 days).
			// Today is March 5, payDay is 31.
			// Previous month is Feb -> clamped to 2026-02-28
			// Next payDay is March 31 -> ends 1 day before -> 2026-03-30
			const today = new Date('2026-03-05');
			const payDay = 31;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2026-02-28');
			expect(endDate).toBe('2026-03-30');
		});

		it('handles payDay fallback when previous month is February in a leap year (29 days)', () => {
			// 2024 is a leap year (Feb has 29 days).
			// Today is March 5, 2024, payDay is 31.
			const today = new Date('2024-03-05');
			const payDay = 31;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2024-02-29');
			expect(endDate).toBe('2024-03-30');
		});

		it('handles year rollover when today is in January before payDay', () => {
			// Today is Jan 10, 2026, payDay is 25.
			// Started in Dec 2025 -> 2025-12-25
			// Ends 1 day before Jan 25, 2026 -> 2026-01-24
			const today = new Date('2026-01-10');
			const payDay = 25;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2025-12-25');
			expect(endDate).toBe('2026-01-24');
		});

		it('handles year rollover when today is in December on/after payDay', () => {
			// Today is Dec 25, 2026, payDay is 25.
			// Started Dec 25, 2026 -> 2026-12-25
			// Ends 1 day before Jan 25, 2027 -> 2027-01-24
			const today = new Date('2026-12-25');
			const payDay = 25;
			const { startDate, endDate } = calculateCurrentPeriodDates(today, payDay);

			expect(startDate).toBe('2026-12-25');
			expect(endDate).toBe('2027-01-24');
		});
	});

	describe('Timezone-aware ISO date formatting', () => {
		it('distinguishes late-night UTC from next-day WIB/WITA/WIT', () => {
			// 2026-12-31 17:30 UTC = 2027-01-01 00:30 WIB (UTC+7)
			const instant = new Date('2026-12-31T17:30:00.000Z');
			expect(formatDateISOInTimeZone(instant, 'UTC')).toBe('2026-12-31');
			expect(formatDateISOInTimeZone(instant, 'Asia/Jakarta')).toBe('2027-01-01');
			expect(formatDateISOInTimeZone(instant, 'Asia/Makassar')).toBe('2027-01-01');
			expect(formatDateISOInTimeZone(instant, 'Asia/Jayapura')).toBe('2027-01-01');
			expect(isPeriodExpired('2026-12-31', instant, 'UTC')).toBe(false);
			expect(isPeriodExpired('2026-12-31', instant, 'Asia/Jakarta')).toBe(true);
		});

		it('falls back to Asia/Jakarta for invalid or omitted timezone', () => {
			const instant = new Date('2026-12-31T17:30:00.000Z');
			expect(formatDateISOInTimeZone(instant, 'Invalid/Zone')).toBe('2027-01-01');
			expect(formatDateISOInTimeZone(instant)).toBe('2027-01-01');
		});
	});

	describe('Lazy Bridge Extension & Pay Date transitions', () => {
		it('computes clamped pay dates and cycle end dates cleanly across month lengths', () => {
			expect(getFirstPayDateOnOrAfter('2026-12-28', 1)).toBe('2027-01-01');
			expect(getFirstPayDateOnOrAfter('2027-01-01', 1)).toBe('2027-01-01');
			expect(getFirstPayDateOnOrAfter('2027-02-01', 31)).toBe('2027-02-28');
			expect(getFirstPayDateOnOrAfter('2028-02-01', 31)).toBe('2028-02-29');
			expect(calculateCycleEndDate('2026-11-28', 28)).toBe('2026-12-27');
			expect(calculateCycleEndDate('2026-01-31', 31)).toBe('2026-02-27');
			expect(calculateCycleEndDate('2026-02-28', 31)).toBe('2026-03-30');
		});

		it('handles 28 -> 1 transition (Muhammad Alif Yustio regression) without overlap or 4-day mini cycle', () => {
			const activePeriod = {
				startDate: '2026-11-28',
				endDate: '2026-12-27',
				payDay: 28
			};

			// Preview on Dec 18
			expect(previewPayDayTransition(activePeriod, 1)).toEqual({
				originalEndDate: '2026-12-27',
				baseUpcomingPayDate: '2027-01-01',
				effectiveEndDate: '2026-12-31',
				nextPeriodStartDate: '2027-01-01',
				isExtended: false,
				isPendingChange: true,
				isOneTimeOverride: false,
				hasScheduledPayDayChange: true
			});

			// Dec 18 -> keep
			expect(resolvePeriodTransition(activePeriod, 1, '2026-12-18')).toEqual({ action: 'keep' });

			// Dec 28 -> extend in place through Dec 31
			expect(resolvePeriodTransition(activePeriod, 1, '2026-12-28')).toEqual({
				action: 'extend',
				newEndDate: '2026-12-31'
			});

			const extendedPeriod = { ...activePeriod, endDate: '2026-12-31' };
			expect(previewPayDayTransition(extendedPeriod, 1)).toMatchObject({
				originalEndDate: '2026-12-27',
				effectiveEndDate: '2026-12-31',
				nextPeriodStartDate: '2027-01-01',
				isExtended: true,
				hasScheduledPayDayChange: true
			});

			// Dec 29..31 -> keep (idempotent)
			expect(resolvePeriodTransition(extendedPeriod, 1, '2026-12-29')).toEqual({ action: 'keep' });
			expect(resolvePeriodTransition(extendedPeriod, 1, '2026-12-31')).toEqual({ action: 'keep' });

			// Jan 1, 2027 -> clean rollover to 2027-01-01..2027-01-31
			expect(resolvePeriodTransition(extendedPeriod, 1, '2027-01-01')).toEqual({
				action: 'rollover',
				startDate: '2027-01-01',
				endDate: '2027-01-31',
				payDay: 1
			});

			// User absent until Jan 2 -> still rolls over cleanly to 2027-01-01..2027-01-31
			expect(resolvePeriodTransition(activePeriod, 1, '2027-01-02')).toEqual({
				action: 'rollover',
				startDate: '2027-01-01',
				endDate: '2027-01-31',
				payDay: 1
			});
		});

		it('handles reverse transition 1 -> 28 and 28 -> 25 without overlapping or truncating', () => {
			const decCycle = { startDate: '2026-12-01', endDate: '2026-12-31', payDay: 1 };
			expect(resolvePeriodTransition(decCycle, 28, '2027-01-01')).toEqual({
				action: 'extend',
				newEndDate: '2027-01-27'
			});
			expect(
				resolvePeriodTransition({ ...decCycle, endDate: '2027-01-27' }, 28, '2027-01-28')
			).toEqual({
				action: 'rollover',
				startDate: '2027-01-28',
				endDate: '2027-02-27',
				payDay: 28
			});

			const cycle28 = { startDate: '2026-11-28', endDate: '2026-12-27', payDay: 28 };
			expect(resolvePeriodTransition(cycle28, 25, '2026-12-28')).toEqual({
				action: 'extend',
				newEndDate: '2027-01-24'
			});
		});

		it('handles multi-month gap period by jumping directly to the cycle covering todayISO', () => {
			const oldPeriod = { startDate: '2026-01-25', endDate: '2026-02-24', payDay: 25 };
			expect(resolvePeriodTransition(oldPeriod, 25, '2026-05-10')).toEqual({
				action: 'rollover',
				startDate: '2026-04-25',
				endDate: '2026-05-24',
				payDay: 25
			});
		});

		it('supports reverting an eager endDate update before originalEndDate is reached', () => {
			// Started Dec 1 with payDay 1; eagerly extended to Jan 4 when user temporarily picked payDay 5 on Dec 29
			const eagerlyExtended = {
				startDate: '2026-12-01',
				endDate: '2027-01-04',
				payDay: 1
			};

			// On Dec 30 (<= originalEndDate Dec 31), reverting to payDay 1 cleanly restores Dec 31
			expect(previewPayDayTransition(eagerlyExtended, 1, '2026-12-30')).toMatchObject({
				originalEndDate: '2026-12-31',
				baseUpcomingPayDate: '2027-01-01',
				effectiveEndDate: '2026-12-31',
				nextPeriodStartDate: '2027-01-01',
				isOneTimeOverride: false,
				daysUntilNextPayDate: 2
			});
		});
	});

	describe('Pay Date Confirmation Gate & One-Time Override (ADR-0017)', () => {
		const confirmedDate = new Date('2026-12-01T00:00:00.000Z');
		const decCycle = {
			startDate: '2026-12-01',
			endDate: '2026-12-31',
			payDay: 1,
			incomeConfirmedAt: confirmedDate,
			payDateConfirmedFor: null as string | null,
			nextPayDateOverride: null as string | null
		};

		it('validates real calendar ISO dates strictly', () => {
			expect(isValidISODate('2027-01-05')).toBe(true);
			expect(isValidISODate('2028-02-29')).toBe(true);
			expect(isValidISODate('2027-02-29')).toBe(false);
			expect(isValidISODate('2027-02-30')).toBe(false);
			expect(isValidISODate('2027-13-01')).toBe(false);
			expect(isValidISODate('2027-1-5')).toBe(false);
		});

		it('activates H-3..H-1 gate only when income is confirmed and pay date is unconfirmed', () => {
			// H-4 -> off
			expect(evaluatePayDateConfirmationGate(decCycle, 1, '2026-12-28')?.shouldPrompt).toBe(false);
			// H-3, H-2, H-1 -> on
			expect(evaluatePayDateConfirmationGate(decCycle, 1, '2026-12-29')).toMatchObject({
				shouldPrompt: true,
				daysUntilPayDate: 3,
				upcomingPayDate: '2027-01-01',
				minOneTimeDate: '2027-01-02',
				maxOneTimeDate: '2027-01-21'
			});
			expect(evaluatePayDateConfirmationGate(decCycle, 1, '2026-12-30')?.shouldPrompt).toBe(true);
			expect(evaluatePayDateConfirmationGate(decCycle, 1, '2026-12-31')?.shouldPrompt).toBe(true);
			// H-0 -> off
			expect(evaluatePayDateConfirmationGate(decCycle, 1, '2027-01-01')?.shouldPrompt).toBe(false);

			// Income not confirmed -> off (IncomeConfirmationModal has priority)
			expect(
				evaluatePayDateConfirmationGate({ ...decCycle, incomeConfirmedAt: null }, 1, '2026-12-29')
					?.shouldPrompt
			).toBe(false);

			// Already confirmed for 2027-01-01 -> off across H-2 and H-1
			expect(
				evaluatePayDateConfirmationGate(
					{ ...decCycle, payDateConfirmedFor: '2027-01-01' },
					1,
					'2026-12-30'
				)?.shouldPrompt
			).toBe(false);
			expect(
				evaluatePayDateConfirmationGate(
					{ ...decCycle, payDateConfirmedFor: '2027-01-01' },
					1,
					'2026-12-31'
				)?.shouldPrompt
			).toBe(false);
		});

		it('clamps H-3..H-1 window correctly for payDay 31 in February and leap years', () => {
			const feb2027 = {
				startDate: '2027-01-31',
				endDate: '2027-02-27',
				payDay: 31,
				incomeConfirmedAt: confirmedDate,
				payDateConfirmedFor: null,
				nextPayDateOverride: null
			};
			expect(evaluatePayDateConfirmationGate(feb2027, 31, '2027-02-24')?.shouldPrompt).toBe(false);
			expect(evaluatePayDateConfirmationGate(feb2027, 31, '2027-02-25')).toMatchObject({
				shouldPrompt: true,
				upcomingPayDate: '2027-02-28',
				daysUntilPayDate: 3
			});

			const feb2028 = {
				startDate: '2028-01-31',
				endDate: '2028-02-28',
				payDay: 31,
				incomeConfirmedAt: confirmedDate,
				payDateConfirmedFor: null,
				nextPayDateOverride: null
			};
			expect(evaluatePayDateConfirmationGate(feb2028, 31, '2028-02-26')).toMatchObject({
				shouldPrompt: true,
				upcomingPayDate: '2028-02-29',
				daysUntilPayDate: 3
			});
		});

		it('keeps gate active during ADR-0016 transition extension (28 -> 1 on Dec 29)', () => {
			const transitionPeriod = {
				startDate: '2026-11-28',
				endDate: '2026-12-31',
				payDay: 28,
				incomeConfirmedAt: confirmedDate,
				payDateConfirmedFor: null,
				nextPayDateOverride: null
			};
			expect(evaluatePayDateConfirmationGate(transitionPeriod, 1, '2026-12-29')).toMatchObject({
				shouldPrompt: true,
				isInTransition: true,
				upcomingPayDate: '2027-01-01',
				daysUntilPayDate: 3
			});
		});

		it('does not re-prompt after delaying once and rolls back to routine payDay on next cycle', () => {
			const delayedOnce = {
				...decCycle,
				endDate: '2027-01-04',
				nextPayDateOverride: '2027-01-05',
				payDateConfirmedFor: '2027-01-05'
			};

			// Even on Jan 2..4 (H-3..H-1 of Jan 5), stays suppressed until Jan 5 arrives
			expect(evaluatePayDateConfirmationGate(delayedOnce, 1, '2027-01-02')?.shouldPrompt).toBe(
				false
			);
			expect(evaluatePayDateConfirmationGate(delayedOnce, 1, '2027-01-04')?.shouldPrompt).toBe(
				false
			);

			// On Jan 5, rollover produces Jan 5..Jan 31 with routine payDay = 1
			expect(resolvePeriodTransition(delayedOnce, 1, '2027-01-05')).toEqual({
				action: 'rollover',
				startDate: '2027-01-05',
				endDate: '2027-01-31',
				payDay: 1
			});
		});

		it('handles cross-month one-time override (28 Dec -> 3 Jan) returning to Jan 28', () => {
			const dec28Override = {
				startDate: '2026-11-28',
				endDate: '2027-01-02',
				payDay: 28,
				incomeConfirmedAt: confirmedDate,
				nextPayDateOverride: '2027-01-03',
				payDateConfirmedFor: '2027-01-03'
			};
			expect(resolvePeriodTransition(dec28Override, 28, '2027-01-03')).toEqual({
				action: 'rollover',
				startDate: '2027-01-03',
				endDate: '2027-01-27',
				payDay: 28
			});
		});

		it('validates keep, delay_once (with bounds & revert), and delay_forever inputs', () => {
			expect(validatePayDateConfirmationInput(decCycle, 1, '2026-12-29', { mode: 'keep' })).toEqual(
				{
					valid: true,
					mode: 'keep',
					targetPayDate: '2027-01-01'
				}
			);

			// Valid delay_once
			expect(
				validatePayDateConfirmationInput(decCycle, 1, '2026-12-29', {
					mode: 'delay_once',
					newPayDate: '2027-01-05'
				})
			).toEqual({
				valid: true,
				mode: 'delay_once',
				targetPayDate: '2027-01-05',
				newEndDate: '2027-01-04'
			});

			// Rejects invalid date, earlier/same date, and > 20 days delay
			expect(
				validatePayDateConfirmationInput(decCycle, 1, '2026-12-29', {
					mode: 'delay_once',
					newPayDate: '2027-02-30'
				}).valid
			).toBe(false);
			expect(
				validatePayDateConfirmationInput(decCycle, 1, '2026-12-29', {
					mode: 'delay_once',
					newPayDate: '2027-01-01'
				}).valid
			).toBe(false);
			expect(
				validatePayDateConfirmationInput(decCycle, 1, '2026-12-29', {
					mode: 'delay_once',
					newPayDate: '2027-01-22'
				}).valid
			).toBe(false);

			// Rejects on H-0
			expect(
				validatePayDateConfirmationInput(decCycle, 1, '2027-01-01', { mode: 'keep' }).valid
			).toBe(false);

			// Allows reverting active override back to base upcoming pay date in /settings
			const overridden = {
				...decCycle,
				endDate: '2027-01-04',
				nextPayDateOverride: '2027-01-05',
				payDateConfirmedFor: '2027-01-05'
			};
			expect(
				validatePayDateConfirmationInput(
					overridden,
					1,
					'2026-12-30',
					{ mode: 'delay_once', newPayDate: '2027-01-01' },
					{ allowShortenOrRevert: true }
				)
			).toEqual({
				valid: true,
				mode: 'revert_override',
				targetPayDate: '2027-01-01',
				newEndDate: '2026-12-31'
			});

			// Rejects reverting to past date when today is already Jan 2
			expect(
				validatePayDateConfirmationInput(
					overridden,
					1,
					'2027-01-02',
					{ mode: 'delay_once', newPayDate: '2027-01-01' },
					{ allowShortenOrRevert: true }
				).valid
			).toBe(false);

			// Valid delay_forever
			expect(
				validatePayDateConfirmationInput(decCycle, 1, '2026-12-29', {
					mode: 'delay_forever',
					newPayDay: 5
				})
			).toEqual({
				valid: true,
				mode: 'delay_forever',
				payDay: 5,
				targetPayDate: '2027-01-05',
				newEndDate: '2027-01-04'
			});

			// Same routine payDay rejected for delay_forever
			expect(
				validatePayDateConfirmationInput(decCycle, 1, '2026-12-29', {
					mode: 'delay_forever',
					newPayDay: 1
				}).valid
			).toBe(false);
		});
	});
});
