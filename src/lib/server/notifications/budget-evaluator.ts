import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.js';
import * as schema from '#lib/server/db/schema.js';
import {
	createInAppNotification,
	tryClaimNotificationDispatch
} from '#lib/server/db/notifications.js';
import type { FlashToastPayload, InAppNotificationType } from '#lib/notifications/types.js';
import { formatRupiah } from '#lib/validation/onboarding.js';

export interface EvaluateExpenseNotificationParams {
	userId: string;
	periodId: string;
	categoryId: string;
	expenseName: string;
	amount: number;
	isUpdate?: boolean;
}

export interface ExpenseNotificationResult {
	flashToast: FlashToastPayload;
	notificationCreated: boolean;
}

async function claimAndCreateNotification(
	d1: D1Database,
	params: {
		userId: string;
		eventKey: string;
		type: InAppNotificationType;
		data: Record<string, string | number | boolean>;
		actionUrl: string;
	}
): Promise<boolean> {
	const claimed = await tryClaimNotificationDispatch(d1, params.userId, params.eventKey);
	if (!claimed) return false;

	await createInAppNotification(d1, {
		userId: params.userId,
		type: params.type,
		data: params.data,
		actionUrl: params.actionUrl
	});
	return true;
}

/**
 * Evaluates category budget threshold or savings milestone after an expense is created/updated,
 * persists deduplicated in-app notifications in D1, and returns the localized flash toast payload.
 */
export async function evaluateExpenseNotifications(
	d1: D1Database,
	params: EvaluateExpenseNotificationParams
): Promise<ExpenseNotificationResult> {
	const db = getDb(d1);
	const fallbackToast: FlashToastPayload = {
		titleKey: params.isUpdate
			? 'notifications.toast.expenseUpdatedTitle'
			: 'notifications.toast.expenseSavedTitle',
		descriptionKey: 'notifications.toast.expenseSavedFallbackDesc',
		params: {
			name: params.expenseName,
			amount: formatRupiah(params.amount)
		},
		variant: 'success'
	};

	let periodRows: Array<{ totalIncome: number }>;
	let categoryRows: Array<{ name: string; percentage: number; isSavings: boolean }>;
	let spentRows: Array<{ totalSpent: number }>;

	try {
		[periodRows, categoryRows, spentRows] = await Promise.all([
			db
				.select({ totalIncome: schema.monthlyPeriod.totalIncome })
				.from(schema.monthlyPeriod)
				.where(
					and(
						eq(schema.monthlyPeriod.id, params.periodId),
						eq(schema.monthlyPeriod.userId, params.userId)
					)
				)
				.limit(1),
			db
				.select({
					name: schema.category.name,
					percentage: schema.category.percentage,
					isSavings: schema.category.isSavings
				})
				.from(schema.category)
				.where(
					and(
						eq(schema.category.id, params.categoryId),
						eq(schema.category.periodId, params.periodId),
						eq(schema.category.userId, params.userId)
					)
				)
				.limit(1),
			db
				.select({
					totalSpent: sql<number>`cast(coalesce(sum(${schema.expense.amount}), 0) as int)`
				})
				.from(schema.expense)
				.where(
					and(
						eq(schema.expense.userId, params.userId),
						eq(schema.expense.periodId, params.periodId),
						eq(schema.expense.categoryId, params.categoryId)
					)
				)
		]);
	} catch (err) {
		console.error('Failed to evaluate expense notifications:', err);
		return { flashToast: fallbackToast, notificationCreated: false };
	}

	const period = periodRows[0];
	const cat = categoryRows[0];
	if (!period || !cat) {
		return { flashToast: fallbackToast, notificationCreated: false };
	}

	const allocation = Math.round(period.totalIncome * (cat.percentage / 100));
	const totalSpent = spentRows[0]?.totalSpent ?? 0;
	const balance = allocation - totalSpent;
	const spentPercentage =
		allocation > 0 ? Math.round((totalSpent / allocation) * 100) : totalSpent > 0 ? 100 : 0;

	if (cat.isSavings) {
		return handleSavingsEvaluation(d1, {
			userId: params.userId,
			periodId: params.periodId,
			categoryId: params.categoryId,
			categoryName: cat.name,
			amount: params.amount,
			allocation,
			totalSpent,
			spentPercentage,
			isUpdate: Boolean(params.isUpdate)
		});
	}

	if (balance < 0) {
		const [notificationCreated] = await Promise.all([
			claimAndCreateNotification(d1, {
				userId: params.userId,
				eventKey: `budget_100:${params.categoryId}:${params.periodId}`,
				type: 'budget_exceeded',
				data: {
					categoryName: cat.name,
					percentage: spentPercentage,
					overAmount: Math.abs(balance),
					remaining: balance
				},
				actionUrl: '/categories'
			}),
			tryClaimNotificationDispatch(
				d1,
				params.userId,
				`budget_80:${params.categoryId}:${params.periodId}`
			)
		]);

		return {
			notificationCreated,
			flashToast: {
				titleKey: params.isUpdate
					? 'notifications.toast.expenseUpdatedTitle'
					: 'notifications.toast.expenseSavedOverBudgetTitle',
				descriptionKey: 'notifications.toast.expenseSavedOverBudgetDesc',
				params: {
					name: params.expenseName,
					categoryName: cat.name,
					overAmount: formatRupiah(Math.abs(balance))
				},
				variant: 'warning',
				actionUrl: '/categories',
				actionLabelKey: 'notifications.center.actions.viewCategories'
			}
		};
	}

	if (allocation > 0 && totalSpent * 100 >= allocation * 80) {
		const notificationCreated = await claimAndCreateNotification(d1, {
			userId: params.userId,
			eventKey: `budget_80:${params.categoryId}:${params.periodId}`,
			type: 'budget_warning',
			data: {
				categoryName: cat.name,
				percentage: spentPercentage,
				remaining: balance
			},
			actionUrl: '/categories'
		});

		return {
			notificationCreated,
			flashToast: {
				titleKey: params.isUpdate
					? 'notifications.toast.expenseUpdatedTitle'
					: 'notifications.toast.expenseSavedWarningTitle',
				descriptionKey: 'notifications.toast.expenseSavedWarningDesc',
				params: {
					name: params.expenseName,
					categoryName: cat.name,
					percentage: spentPercentage,
					remaining: formatRupiah(balance)
				},
				variant: 'warning',
				actionUrl: '/categories',
				actionLabelKey: 'notifications.center.actions.viewCategories'
			}
		};
	}

	return {
		notificationCreated: false,
		flashToast: {
			titleKey: params.isUpdate
				? 'notifications.toast.expenseUpdatedTitle'
				: 'notifications.toast.expenseSavedTitle',
			descriptionKey: 'notifications.toast.expenseSavedDesc',
			params: {
				name: params.expenseName,
				categoryName: cat.name,
				amount: formatRupiah(params.amount),
				remaining: formatRupiah(balance)
			},
			variant: 'success'
		}
	};
}

async function handleSavingsEvaluation(
	d1: D1Database,
	input: {
		userId: string;
		periodId: string;
		categoryId: string;
		categoryName: string;
		amount: number;
		allocation: number;
		totalSpent: number;
		spentPercentage: number;
		isUpdate: boolean;
	}
): Promise<ExpenseNotificationResult> {
	if (input.allocation > 0 && input.totalSpent >= input.allocation) {
		const notificationCreated = await claimAndCreateNotification(d1, {
			userId: input.userId,
			eventKey: `savings_100:${input.categoryId}:${input.periodId}`,
			type: 'savings_goal',
			data: {
				categoryName: input.categoryName,
				amount: input.totalSpent,
				allocation: input.allocation,
				percentage: input.spentPercentage
			},
			actionUrl: '/dashboard'
		});

		return {
			notificationCreated,
			flashToast: {
				titleKey: notificationCreated
					? 'notifications.toast.savingsGoalReachedTitle'
					: input.isUpdate
						? 'notifications.toast.expenseUpdatedTitle'
						: 'notifications.toast.savingsAddedTitle',
				descriptionKey: notificationCreated
					? 'notifications.toast.savingsGoalReachedDesc'
					: input.isUpdate
						? 'notifications.toast.savingsUpdatedDesc'
						: 'notifications.toast.savingsAddedDesc',
				params: {
					categoryName: input.categoryName,
					amount: formatRupiah(notificationCreated ? input.totalSpent : input.amount),
					allocation: formatRupiah(input.allocation),
					percentage: input.spentPercentage
				},
				variant: 'milestone',
				celebrate: notificationCreated
			}
		};
	}

	return {
		notificationCreated: false,
		flashToast: {
			titleKey: input.isUpdate
				? 'notifications.toast.expenseUpdatedTitle'
				: 'notifications.toast.savingsAddedTitle',
			descriptionKey: input.isUpdate
				? 'notifications.toast.savingsUpdatedDesc'
				: 'notifications.toast.savingsAddedDesc',
			params: {
				categoryName: input.categoryName,
				amount: formatRupiah(input.amount),
				percentage: input.spentPercentage
			},
			variant: input.isUpdate ? 'success' : 'milestone',
			celebrate: false
		}
	};
}
