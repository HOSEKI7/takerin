import { describe, it, expect } from 'vitest';
import {
	computeTransitionOldEndDate,
	getDefaultNoIncomeCategories,
	isNoIncomeMode,
	normalizeIncomeMode,
	previewModeSwitchDates,
	validateNoIncomeCategories
} from './income-mode.js';
import { evaluatePayDateConfirmationGate } from './period.js';
import { hasCategoryChanges, validateCategoryManagementInput } from './category.js';

describe('income-mode validation helpers', () => {
	it('normalizes unknown values safely to with_income', () => {
		expect(normalizeIncomeMode('no_income')).toBe('no_income');
		expect(normalizeIncomeMode('with_income')).toBe('with_income');
		expect(normalizeIncomeMode(undefined)).toBe('with_income');
		expect(normalizeIncomeMode('invalid')).toBe('with_income');
		expect(isNoIncomeMode('no_income')).toBe(true);
		expect(isNoIncomeMode('with_income')).toBe(false);
	});

	it('returns percentage-free default categories in both languages', () => {
		const idPresets = getDefaultNoIncomeCategories('id');
		const enPresets = getDefaultNoIncomeCategories('en');
		expect(idPresets.length).toBeGreaterThanOrEqual(4);
		expect(enPresets.length).toBe(idPresets.length);
		expect(idPresets.every((c) => c.percentage === 0 && c.isSavings === false)).toBe(true);
		expect(enPresets.every((c) => c.percentage === 0 && c.isSavings === false)).toBe(true);
	});

	it('validates no-income categories without requiring percentages summing to 100%', () => {
		expect(validateNoIncomeCategories([], 'id')).toMatch(/satu kategori/i);
		expect(validateNoIncomeCategories([{ name: '   ' }], 'en')).toMatch(/cannot be empty/i);
		expect(validateNoIncomeCategories([{ name: 'A'.repeat(101) }], 'id')).toMatch(/100 karakter/i);
		expect(validateNoIncomeCategories([{ name: 'Makan' }, { name: 'Transport' }], 'id')).toBeNull();
	});

	it('computes non-overlapping closed end dates for mid-month transitions', () => {
		expect(computeTransitionOldEndDate('2026-12-01', '2026-12-15')).toBe('2026-12-14');
		expect(computeTransitionOldEndDate('2026-12-15', '2026-12-15')).toBe('2026-12-15');
	});

	it('previews switch dates cleanly including Dec 31 boundary', () => {
		const decMid = previewModeSwitchDates('2026-12-15', 1, '2026-12-01');
		expect(decMid.newStartDate).toBe('2026-12-15');
		expect(decMid.newEndDate).toBe('2026-12-31');
		expect(decMid.oldPeriodEndDate).toBe('2026-12-14');

		const decEnd = previewModeSwitchDates('2026-12-31', 1, '2026-12-01');
		expect(decEnd.newStartDate).toBe('2026-12-31');
		expect(decEnd.newEndDate).toBe('2026-12-31');
		expect(decEnd.nextCycleStartDate).toBe('2027-01-01');

		const payDay25 = previewModeSwitchDates('2026-12-15', 25, '2026-12-01');
		expect(payDay25.newEndDate).toBe('2026-12-24');
		expect(payDay25.nextCycleStartDate).toBe('2026-12-25');
	});

	it('suppresses pay date confirmation gate in no_income mode', () => {
		const gate = evaluatePayDateConfirmationGate(
			{
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				incomeMode: 'no_income',
				incomeConfirmedAt: new Date('2026-12-01T00:00:00Z')
			},
			1,
			'2026-12-30'
		);
		expect(gate).toBeNull();
	});

	it('validates category management & change detection in no_income mode', () => {
		const result = validateCategoryManagementInput(
			[
				{ id: 'c1', name: 'Makan', percentage: 0 },
				{ id: 'c2', name: 'Transport', percentage: 42 }
			],
			{ mode: 'no_income' }
		);
		expect(result.success).toBe(true);
		expect(result.data?.every((c) => c.percentage === 0)).toBe(true);

		expect(
			hasCategoryChanges({
				initialActive: [{ id: 'c1', name: 'Makan', percentage: 50, isSavings: true }],
				currentActive: [{ id: 'c1', name: 'Makan', percentage: 0, isSavings: false }],
				mode: 'no_income'
			})
		).toBe(false);

		expect(
			hasCategoryChanges({
				initialActive: [{ id: 'c1', name: 'Makan', percentage: 0, isSavings: false }],
				currentActive: [{ id: 'c1', name: 'Kuliner', percentage: 0, isSavings: false }],
				mode: 'no_income'
			})
		).toBe(true);
	});
});
