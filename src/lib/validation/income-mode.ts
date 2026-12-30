import { addDaysISO, calculateCycleEndDate } from './period.js';

export const INCOME_MODES = ['with_income', 'no_income'] as const;
export type IncomeMode = (typeof INCOME_MODES)[number];

export interface NoIncomeCategoryPreset {
	name: string;
	percentage: number;
	isSavings: boolean;
}

/**
 * Safely normalizes an unknown value into a valid IncomeMode, defaulting to 'with_income'.
 */
export function normalizeIncomeMode(value: unknown): IncomeMode {
	return value === 'no_income' ? 'no_income' : 'with_income';
}

/**
 * Checks whether a value represents the No-Income Mode ('no_income').
 */
export function isNoIncomeMode(mode: unknown): boolean {
	return mode === 'no_income';
}

/**
 * Returns simple, percentage-free default categories for No-Income Mode onboarding.
 */
export function getDefaultNoIncomeCategories(locale: 'id' | 'en' = 'id'): NoIncomeCategoryPreset[] {
	if (locale === 'en') {
		return [
			{ name: 'Food & Drinks', percentage: 0, isSavings: false },
			{ name: 'Transportation', percentage: 0, isSavings: false },
			{ name: 'Daily Needs', percentage: 0, isSavings: false },
			{ name: 'Entertainment', percentage: 0, isSavings: false },
			{ name: 'Others', percentage: 0, isSavings: false }
		];
	}

	return [
		{ name: 'Makan & Minum', percentage: 0, isSavings: false },
		{ name: 'Transportasi', percentage: 0, isSavings: false },
		{ name: 'Kebutuhan Harian', percentage: 0, isSavings: false },
		{ name: 'Hiburan', percentage: 0, isSavings: false },
		{ name: 'Lainnya', percentage: 0, isSavings: false }
	];
}

/**
 * Validates categories in No-Income Mode:
 * - At least 1 category required.
 * - Each category name must be non-empty and <= 100 chars.
 * - Percentages and savings flags are ignored (no 100% sum check).
 */
export function validateNoIncomeCategories(
	categories: Array<{ name?: unknown }> | null | undefined,
	locale: 'id' | 'en' = 'id'
): string | null {
	if (!categories || !Array.isArray(categories) || categories.length === 0) {
		return locale === 'en'
			? 'Must have at least one category.'
			: 'Minimal harus memiliki satu kategori.';
	}

	for (const cat of categories) {
		const trimmedName = typeof cat?.name === 'string' ? cat.name.trim() : '';
		if (trimmedName.length === 0) {
			return locale === 'en'
				? 'Category name cannot be empty.'
				: 'Nama kategori tidak boleh kosong.';
		}
		if (trimmedName.length > 100) {
			return locale === 'en'
				? 'Category name cannot exceed 100 characters.'
				: 'Nama kategori maksimal 100 karakter.';
		}
	}

	return null;
}

/**
 * Computes the non-overlapping end date for a closed period during a mid-month mode transition.
 * If the transition happens on the same day the old period started, keeps oldStartDate so
 * startDate <= endDate is always preserved.
 */
export function computeTransitionOldEndDate(oldStartDate: string, todayISO: string): string {
	return todayISO > oldStartDate ? addDaysISO(todayISO, -1) : oldStartDate;
}

export interface ModeSwitchDatePreview {
	newStartDate: string;
	newEndDate: string;
	nextCycleStartDate: string;
	oldPeriodEndDate: string;
	payDay: number;
}

/**
 * Previews period boundary dates when switching between No-Income Mode and With-Income Mode.
 */
export function previewModeSwitchDates(
	todayISO: string,
	targetPayDay: number,
	oldStartDate?: string
): ModeSwitchDatePreview {
	const safePayDay = Math.max(1, Math.min(31, Math.round(Number(targetPayDay) || 1)));
	const newEndDate = calculateCycleEndDate(todayISO, safePayDay);
	return {
		newStartDate: todayISO,
		newEndDate,
		nextCycleStartDate: addDaysISO(newEndDate, 1),
		oldPeriodEndDate: computeTransitionOldEndDate(oldStartDate ?? todayISO, todayISO),
		payDay: safePayDay
	};
}
