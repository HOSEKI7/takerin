import { describe, it, expect } from 'vitest';
import {
	isPeriodExpired,
	calculateCurrentPeriodDates,
	formatDateISOInTimeZone,
	getFirstPayDateOnOrAfter,
	calculateCycleEndDate,
	previewPayDayTransition,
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
				effectiveEndDate: '2026-12-31',
				nextPeriodStartDate: '2027-01-01',
				isExtended: false,
				isPendingChange: true,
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
	});
});
