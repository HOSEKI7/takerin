import { eq, and, sql } from 'drizzle-orm';
import { getDb } from './index.js';
import * as schema from './schema.js';
import { ensureActivePeriod } from './period.js';
import {
	validateCategoryManagementInput,
	type ManagedCategoryInput
} from '#lib/validation/category.js';
import {
	isNoIncomeMode,
	normalizeIncomeMode,
	type IncomeMode
} from '#lib/validation/income-mode.js';

export interface CategoryManagementItem {
	id: string;
	name: string;
	percentage: number;
	allocation: number;
	spent: number;
	balance: number;
	isSavings: boolean;
	status: string;
}

export interface ManageCategoriesData {
	period: {
		id: string;
		startDate: string;
		endDate: string;
		payDay: number;
		totalIncome: number;
		incomeMode: IncomeMode;
		status: string;
	} | null;
	activeCategories: CategoryManagementItem[];
	frozenCategories: CategoryManagementItem[];
}

export interface UpdateCategoriesMidPeriodParams {
	userId: string;
	periodId: string;
	activeCategories: ManagedCategoryInput[];
	freezeCategoryIds?: string[];
	frozenCategoryRenames?: Array<{ id: string; name: string }>;
	locale?: 'id' | 'en';
}

/**
 * Retrieves category management data for the active monthly period.
 * Returns active and frozen categories with calculated allocations and balances.
 */
export async function getManageCategoriesData(
	d1: D1Database,
	userId: string,
	existingActivePeriod?: typeof schema.monthlyPeriod.$inferSelect | null
): Promise<ManageCategoriesData> {
	const db = getDb(d1);

	// 1. Ensure up-to-date active monthly period (re-use passed active period if available)
	const activePeriod =
		existingActivePeriod !== undefined
			? existingActivePeriod
			: (await ensureActivePeriod(d1, userId)).period;

	if (!activePeriod) {
		return {
			period: null,
			activeCategories: [],
			frozenCategories: []
		};
	}

	// 2. Concurrently fetch all categories and native SQL aggregated expenses for this period
	const [categories, categoryExpenses] = await Promise.all([
		db
			.select()
			.from(schema.category)
			.where(
				and(eq(schema.category.userId, userId), eq(schema.category.periodId, activePeriod.id))
			),
		db
			.select({
				categoryId: schema.expense.categoryId,
				totalSpent: sql<number>`cast(coalesce(sum(${schema.expense.amount}), 0) as int)`
			})
			.from(schema.expense)
			.where(and(eq(schema.expense.userId, userId), eq(schema.expense.periodId, activePeriod.id)))
			.groupBy(schema.expense.categoryId)
	]);

	const spentByCat = new Map<string, number>();
	for (const row of categoryExpenses) {
		spentByCat.set(row.categoryId, row.totalSpent);
	}

	const activeCategories: CategoryManagementItem[] = [];
	const frozenCategories: CategoryManagementItem[] = [];
	const incomeMode = normalizeIncomeMode(activePeriod.incomeMode);
	const noIncome = isNoIncomeMode(incomeMode);

	for (const cat of categories) {
		const allocation = noIncome ? 0 : Math.round(activePeriod.totalIncome * (cat.percentage / 100));
		const spent = spentByCat.get(cat.id) ?? 0;
		const balance = noIncome ? 0 : allocation - spent;

		const item: CategoryManagementItem = {
			id: cat.id,
			name: cat.name,
			percentage: noIncome ? 0 : cat.percentage,
			allocation,
			spent,
			balance,
			isSavings: Boolean(cat.isSavings),
			status: cat.status
		};

		if (cat.status === 'frozen') {
			frozenCategories.push(item);
		} else {
			activeCategories.push(item);
		}
	}

	return {
		period: {
			id: activePeriod.id,
			startDate: activePeriod.startDate,
			endDate: activePeriod.endDate,
			payDay: activePeriod.payDay,
			totalIncome: noIncome ? 0 : activePeriod.totalIncome,
			incomeMode,
			status: activePeriod.status
		},
		activeCategories,
		frozenCategories
	};
}

/**
 * Updates categories mid-period atomically:
 * - Reads authoritative incomeMode directly from D1 monthly_period row
 * - Validates input (with_income: sum === 100%; no_income: non-empty names only, percentage = 0)
 * - Updates existing active categories (preserving isSavings in DB during no_income mode)
 * - Inserts newly added active categories
 * - Freezes requested categories (status: 'frozen')
 */
export async function updateCategoriesMidPeriod(
	d1: D1Database,
	params: UpdateCategoriesMidPeriodParams
): Promise<{ success: boolean }> {
	const db = getDb(d1);
	const now = new Date();

	// 1. Verify active monthly period belongs to user and get authoritative incomeMode
	const periodRows = await db
		.select()
		.from(schema.monthlyPeriod)
		.where(
			and(
				eq(schema.monthlyPeriod.id, params.periodId),
				eq(schema.monthlyPeriod.userId, params.userId),
				eq(schema.monthlyPeriod.status, 'active')
			)
		)
		.limit(1);

	const activePeriod = periodRows[0];
	if (!activePeriod) {
		throw new Error('Periode Bulan tidak ditemukan atau tidak aktif.');
	}

	const incomeMode = normalizeIncomeMode(activePeriod.incomeMode);
	const noIncome = isNoIncomeMode(incomeMode);

	// 2. Validate active categories input against authoritative mode
	const validation = validateCategoryManagementInput(params.activeCategories, {
		mode: incomeMode,
		locale: params.locale
	});
	if (!validation.success || !validation.data) {
		throw new Error(validation.error || 'Validasi kategori gagal.');
	}

	// 3. Prepare atomic batch statements
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const batchStatements: any[] = [];

	// A. Freeze requested categories (preserves percentage for historical allocation & remaining balance)
	if (params.freezeCategoryIds && params.freezeCategoryIds.length > 0) {
		for (const freezeId of params.freezeCategoryIds) {
			batchStatements.push(
				db
					.update(schema.category)
					.set({
						status: 'frozen',
						updatedAt: now
					})
					.where(
						and(
							eq(schema.category.id, freezeId),
							eq(schema.category.userId, params.userId),
							eq(schema.category.periodId, params.periodId)
						)
					)
			);
		}
	}

	// B. Rename frozen categories if requested
	if (params.frozenCategoryRenames && params.frozenCategoryRenames.length > 0) {
		for (const rename of params.frozenCategoryRenames) {
			const trimmed = rename.name.trim();
			if (trimmed.length > 0) {
				batchStatements.push(
					db
						.update(schema.category)
						.set({
							name: trimmed,
							updatedAt: now
						})
						.where(
							and(
								eq(schema.category.id, rename.id),
								eq(schema.category.userId, params.userId),
								eq(schema.category.periodId, params.periodId)
							)
						)
				);
			}
		}
	}

	// C. Update existing active categories or insert new active categories
	for (const cat of validation.data) {
		const isExisting = cat.id && !cat.id.startsWith('new-');
		if (isExisting && cat.id) {
			const updatePayload = noIncome
				? {
						name: cat.name,
						percentage: 0,
						status: 'active',
						updatedAt: now
					}
				: {
						name: cat.name,
						percentage: cat.percentage,
						isSavings: cat.isSavings,
						status: 'active',
						updatedAt: now
					};
			batchStatements.push(
				db
					.update(schema.category)
					.set(updatePayload)
					.where(
						and(
							eq(schema.category.id, cat.id),
							eq(schema.category.userId, params.userId),
							eq(schema.category.periodId, params.periodId)
						)
					)
			);
		} else {
			const newId = crypto.randomUUID();
			batchStatements.push(
				db.insert(schema.category).values({
					id: newId,
					userId: params.userId,
					periodId: params.periodId,
					name: cat.name,
					percentage: noIncome ? 0 : cat.percentage,
					isSavings: noIncome ? false : cat.isSavings,
					status: 'active',
					createdAt: now,
					updatedAt: now
				})
			);
		}
	}

	if (batchStatements.length > 0) {
		await db.batch(batchStatements as [(typeof batchStatements)[0], ...typeof batchStatements]);
	}

	return { success: true };
}
