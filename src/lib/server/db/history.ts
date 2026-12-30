import { eq, and, desc, inArray, sql } from 'drizzle-orm';
import { getDb } from './index.js';
import * as schema from './schema.js';
import { getIncomeSources } from './onboarding.js';
import type { AiAggregateData, AiExpenseItem } from '#lib/server/ai/summary.js';
import {
	isNoIncomeMode,
	normalizeIncomeMode,
	type IncomeMode
} from '#lib/validation/income-mode.js';

export interface PeriodFinancialMetrics {
	totalIncome: number;
	totalSpent: number;
	remaining: number;
	spentPercentage: number;
}

export interface CompletedPeriodListItem extends PeriodFinancialMetrics {
	id: string;
	startDate: string;
	endDate: string;
	payDay: number;
	incomeMode: IncomeMode;
	aiSummary: string | null;
	createdAt: Date;
}

export interface CompletedCategoryDetail {
	id: string;
	name: string;
	percentage: number;
	allocation: number;
	spent: number;
	balance: number;
	spentPercentage: number;
	isSavings: boolean;
	status: 'active' | 'frozen';
}

export interface CompletedIncomeSourceDetail {
	id: string;
	name: string;
	amount: number;
}

export interface CompletedPeriodDetail {
	period: {
		id: string;
		startDate: string;
		endDate: string;
		payDay: number;
		totalIncome: number;
		incomeMode: IncomeMode;
		status: string;
		aiSummary: string | null;
	};
	summary: PeriodFinancialMetrics;
	categories: CompletedCategoryDetail[];
	incomeSources: CompletedIncomeSourceDetail[];
	aiAggregateData: AiAggregateData;
}

function computeCategoryFinancials(
	totalIncome: number,
	percentage: number,
	spent: number
): { allocation: number; balance: number; spentPercentage: number } {
	const allocation = Math.round(totalIncome * (percentage / 100));
	const balance = allocation - spent;
	const spentPercentage = allocation > 0 ? Math.round((spent / allocation) * 100) : 0;
	return { allocation, balance, spentPercentage };
}

/**
 * Returns all completed monthly periods for the given user, ordered by startDate descending.
 * Aggregates total spent and remaining balance for each completed cycle.
 */
export async function getCompletedPeriods(
	d1: D1Database,
	userId: string
): Promise<CompletedPeriodListItem[]> {
	const db = getDb(d1);

	// Fetch all completed periods for this user
	const periods = await db
		.select()
		.from(schema.monthlyPeriod)
		.where(
			and(eq(schema.monthlyPeriod.userId, userId), eq(schema.monthlyPeriod.status, 'completed'))
		)
		.orderBy(desc(schema.monthlyPeriod.startDate), desc(schema.monthlyPeriod.createdAt));

	if (periods.length === 0) {
		return [];
	}

	const periodIds = periods.map((p) => p.id);

	// Aggregate expenses per period via native SQL GROUP BY
	const periodExpenses = await db
		.select({
			periodId: schema.expense.periodId,
			totalSpent: sql<number>`cast(coalesce(sum(${schema.expense.amount}), 0) as int)`
		})
		.from(schema.expense)
		.where(and(eq(schema.expense.userId, userId), inArray(schema.expense.periodId, periodIds)))
		.groupBy(schema.expense.periodId);

	// Map aggregated spent per period
	const spentByPeriod = new Map<string, number>();
	for (const row of periodExpenses) {
		spentByPeriod.set(row.periodId, row.totalSpent);
	}

	return periods.map((p) => {
		const incomeMode = normalizeIncomeMode(p.incomeMode);
		const noIncome = isNoIncomeMode(incomeMode);
		const totalSpent = spentByPeriod.get(p.id) ?? 0;
		const remaining = noIncome ? 0 : p.totalIncome - totalSpent;
		const spentPercentage =
			!noIncome && p.totalIncome > 0 ? Math.round((totalSpent / p.totalIncome) * 100) : 0;

		return {
			id: p.id,
			startDate: p.startDate,
			endDate: p.endDate,
			payDay: p.payDay,
			totalIncome: noIncome ? 0 : p.totalIncome,
			incomeMode,
			totalSpent,
			remaining,
			spentPercentage,
			aiSummary: p.aiSummary,
			createdAt: p.createdAt
		};
	});
}

/**
 * Fetches the complete details of a single completed monthly period:
 * - Period info & summary metrics
 * - All categories for that period (both active and frozen categories)
 * - Aggregate data formatted for AI summary generation
 */
export async function getCompletedPeriodDetail(
	d1: D1Database,
	userId: string,
	periodId: string,
	options?: { skipAiAggregate?: boolean }
): Promise<CompletedPeriodDetail | null> {
	const db = getDb(d1);

	// 1. Fetch completed period (strictly completed)
	const periods = await db
		.select()
		.from(schema.monthlyPeriod)
		.where(
			and(
				eq(schema.monthlyPeriod.id, periodId),
				eq(schema.monthlyPeriod.userId, userId),
				eq(schema.monthlyPeriod.status, 'completed')
			)
		)
		.limit(1);

	const period = periods[0] ?? null;
	if (!period) {
		return null;
	}

	const incomeMode = normalizeIncomeMode(period.incomeMode);
	const noIncome = isNoIncomeMode(incomeMode);

	// 2. Fetch categories, aggregated expenses, income sources, and optional AI context in parallel
	const skipAiAggregate = Boolean(options?.skipAiAggregate);
	const [categories, categoryExpenses, rawSources, recurringRows, topNominalRows] =
		await Promise.all([
			db
				.select()
				.from(schema.category)
				.where(and(eq(schema.category.userId, userId), eq(schema.category.periodId, periodId))),
			db
				.select({
					categoryId: schema.expense.categoryId,
					totalSpent: sql<number>`cast(coalesce(sum(${schema.expense.amount}), 0) as int)`
				})
				.from(schema.expense)
				.where(and(eq(schema.expense.userId, userId), eq(schema.expense.periodId, periodId)))
				.groupBy(schema.expense.categoryId),
			noIncome ? Promise.resolve([]) : getIncomeSources(d1, userId, periodId),
			skipAiAggregate
				? Promise.resolve([])
				: db
						.select({
							name: schema.expense.name,
							categoryId: schema.expense.categoryId,
							totalAmount: sql<number>`cast(coalesce(sum(${schema.expense.amount}), 0) as int)`,
							count: sql<number>`cast(count(${schema.expense.id}) as int)`
						})
						.from(schema.expense)
						.where(and(eq(schema.expense.userId, userId), eq(schema.expense.periodId, periodId)))
						.groupBy(schema.expense.name, schema.expense.categoryId)
						.having(sql`count(${schema.expense.id}) >= 2`)
						.orderBy(
							desc(sql`count(${schema.expense.id})`),
							desc(sql`sum(${schema.expense.amount})`)
						)
						.limit(5),
			skipAiAggregate
				? Promise.resolve([])
				: db
						.select({
							name: schema.expense.name,
							amount: schema.expense.amount,
							categoryId: schema.expense.categoryId
						})
						.from(schema.expense)
						.where(and(eq(schema.expense.userId, userId), eq(schema.expense.periodId, periodId)))
						.orderBy(desc(schema.expense.amount))
						.limit(10)
		]);

	// Group spent by category
	const spentByCat = new Map<string, number>();
	let totalSpent = 0;

	for (const row of categoryExpenses) {
		spentByCat.set(row.categoryId, row.totalSpent);
		totalSpent += row.totalSpent;
	}

	const detailedCategories: CompletedCategoryDetail[] = categories.map((cat) => {
		const spent = spentByCat.get(cat.id) ?? 0;
		if (noIncome) {
			return {
				id: cat.id,
				name: cat.name,
				percentage: 0,
				allocation: 0,
				spent,
				balance: 0,
				spentPercentage: 0,
				isSavings: Boolean(cat.isSavings),
				status: cat.status as 'active' | 'frozen'
			};
		}

		const financials = computeCategoryFinancials(period.totalIncome, cat.percentage, spent);

		return {
			id: cat.id,
			name: cat.name,
			percentage: cat.percentage,
			allocation: financials.allocation,
			spent,
			balance: financials.balance,
			spentPercentage: financials.spentPercentage,
			isSavings: Boolean(cat.isSavings),
			status: cat.status as 'active' | 'frozen'
		};
	});

	const remaining = noIncome ? 0 : period.totalIncome - totalSpent;
	const spentPercentage =
		!noIncome && period.totalIncome > 0 ? Math.round((totalSpent / period.totalIncome) * 100) : 0;

	const summary: PeriodFinancialMetrics = {
		totalIncome: noIncome ? 0 : period.totalIncome,
		totalSpent,
		remaining,
		spentPercentage
	};

	// 3. Build curated top and recurring expenses for AI context
	const topExpenses: AiExpenseItem[] = [];
	if (!skipAiAggregate) {
		const catNameMap = new Map(categories.map((c) => [c.id, c.name]));
		const seenNames = new Set<string>();

		for (const row of recurringRows) {
			topExpenses.push({
				name: row.name,
				amount: row.totalAmount,
				categoryName: catNameMap.get(row.categoryId) ?? 'Lainnya',
				count: row.count
			});
			seenNames.add(row.name.toLowerCase().trim());
		}

		for (const row of topNominalRows) {
			if (topExpenses.length >= 15) break;
			const norm = row.name.toLowerCase().trim();
			if (!seenNames.has(norm)) {
				topExpenses.push({
					name: row.name,
					amount: row.amount,
					categoryName: catNameMap.get(row.categoryId) ?? 'Lainnya'
				});
				seenNames.add(norm);
			}
		}
	}

	const aiAggregateData: AiAggregateData = {
		incomeMode,
		totalIncome: noIncome ? 0 : period.totalIncome,
		totalSpent,
		remaining,
		spentPercentage,
		categories: detailedCategories.map((c) => ({
			name: c.name,
			percentage: c.percentage,
			allocation: c.allocation,
			spent: c.spent,
			spentPercentage: c.spentPercentage,
			isSavings: c.isSavings,
			status: c.status
		})),
		topExpenses
	};

	const detailedIncomeSources: CompletedIncomeSourceDetail[] = noIncome
		? []
		: rawSources.map((s) => ({
				id: s.id,
				name: s.name,
				amount: s.amount
			}));

	return {
		period: {
			id: period.id,
			startDate: period.startDate,
			endDate: period.endDate,
			payDay: period.payDay,
			totalIncome: noIncome ? 0 : period.totalIncome,
			incomeMode,
			status: period.status,
			aiSummary: period.aiSummary
		},
		summary,
		categories: detailedCategories,
		incomeSources: detailedIncomeSources,
		aiAggregateData
	};
}

/**
 * Persists generated AI summary phrase to monthly_period table so subsequent visits do not call AI APIs.
 */
export async function savePeriodAiSummary(
	d1: D1Database,
	periodId: string,
	userId: string,
	aiSummary: string
): Promise<void> {
	const db = getDb(d1);

	await db
		.update(schema.monthlyPeriod)
		.set({ aiSummary })
		.where(and(eq(schema.monthlyPeriod.id, periodId), eq(schema.monthlyPeriod.userId, userId)));
}

export interface CompletedCategoryOverview {
	period: {
		id: string;
		startDate: string;
		endDate: string;
		payDay: number;
		totalIncome: number;
		incomeMode: IncomeMode;
		status: string;
	};
	category: CompletedCategoryDetail;
}

/**
 * Fetches the details and financial metrics of a single category within a completed monthly period.
 * Verifies period is completed and belongs to user, and category belongs to user and period.
 */
export async function getCompletedCategoryDetail(
	d1: D1Database,
	userId: string,
	periodId: string,
	categoryId: string
): Promise<CompletedCategoryOverview | null> {
	const db = getDb(d1);

	// 1. Fetch completed period
	const periods = await db
		.select()
		.from(schema.monthlyPeriod)
		.where(
			and(
				eq(schema.monthlyPeriod.id, periodId),
				eq(schema.monthlyPeriod.userId, userId),
				eq(schema.monthlyPeriod.status, 'completed')
			)
		)
		.limit(1);

	const period = periods[0] ?? null;
	if (!period) {
		return null;
	}

	// 2. Fetch category
	const categories = await db
		.select()
		.from(schema.category)
		.where(
			and(
				eq(schema.category.id, categoryId),
				eq(schema.category.userId, userId),
				eq(schema.category.periodId, periodId)
			)
		)
		.limit(1);

	const cat = categories[0] ?? null;
	if (!cat) {
		return null;
	}

	// 3. Aggregate spent for this category
	const spentRows = await db
		.select({
			totalSpent: sql<number>`cast(coalesce(sum(${schema.expense.amount}), 0) as int)`
		})
		.from(schema.expense)
		.where(
			and(
				eq(schema.expense.userId, userId),
				eq(schema.expense.periodId, periodId),
				eq(schema.expense.categoryId, categoryId)
			)
		);

	const incomeMode = normalizeIncomeMode(period.incomeMode);
	const noIncome = isNoIncomeMode(incomeMode);
	const spent = spentRows[0]?.totalSpent ?? 0;
	const financials = noIncome
		? { allocation: 0, balance: 0, spentPercentage: 0 }
		: computeCategoryFinancials(period.totalIncome, cat.percentage, spent);

	return {
		period: {
			id: period.id,
			startDate: period.startDate,
			endDate: period.endDate,
			payDay: period.payDay,
			totalIncome: noIncome ? 0 : period.totalIncome,
			incomeMode,
			status: period.status
		},
		category: {
			id: cat.id,
			name: cat.name,
			percentage: noIncome ? 0 : cat.percentage,
			allocation: financials.allocation,
			spent,
			balance: financials.balance,
			spentPercentage: financials.spentPercentage,
			isSavings: Boolean(cat.isSavings),
			status: cat.status as 'active' | 'frozen'
		}
	};
}
