import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.js';
import * as schema from '#lib/server/db/schema.js';
import {
	getNotificationPreference,
	tryClaimNotificationDispatch
} from '#lib/server/db/notifications.js';
import type { FlashToastPayload, NotificationPreferenceDTO } from '#lib/notifications/types.js';
import {
	dispatchUnifiedNotification,
	type DispatchExecutionOptions
} from '#lib/server/notifications/dispatcher.js';
import { formatRupiah } from '#lib/validation/onboarding.js';
import { isNoIncomeMode, type IncomeMode } from '#lib/validation/income-mode.js';

export interface EvaluateExpenseNotificationParams {
	userId: string;
	periodId: string;
	categoryId: string;
	expenseName: string;
	amount: number;
	isUpdate?: boolean;
}

export type EvaluateExpenseNotificationOptions = DispatchExecutionOptions;

export interface ExpenseNotificationResult {
	flashToast: FlashToastPayload;
	notificationCreated: boolean;
}

/**
 * Evaluates category budget threshold or savings milestone after an expense is created/updated,
 * persists deduplicated in-app notifications in D1, triggers Web Push when enabled,
 * and returns the localized flash toast payload.
 */
export async function evaluateExpenseNotifications(
	d1: D1Database,
	params: EvaluateExpenseNotificationParams,
	options?: EvaluateExpenseNotificationOptions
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

	let periodRows: Array<{ totalIncome: number; incomeMode?: IncomeMode }>;
	let categoryRows: Array<{ name: string; percentage: number; isSavings: boolean }>;
	let spentRows: Array<{ totalSpent: number }>;
	let preferences: NotificationPreferenceDTO;

	try {
		[periodRows, categoryRows, spentRows, preferences] = await Promise.all([
			db
				.select({
					totalIncome: schema.monthlyPeriod.totalIncome,
					incomeMode: schema.monthlyPeriod.incomeMode
				})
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
				),
			getNotificationPreference(d1, params.userId)
		]);
	} catch (err) {
		console.error(
			JSON.stringify({
				component: 'budget-evaluator',
				event: 'evaluation_query_failed',
				error: err instanceof Error ? err.message : 'Unknown error'
			})
		);
		return { flashToast: fallbackToast, notificationCreated: false };
	}

	const period = periodRows[0];
	const cat = categoryRows[0];
	if (!period || !cat) {
		return { flashToast: fallbackToast, notificationCreated: false };
	}

	if (isNoIncomeMode(period.incomeMode)) {
		return { flashToast: fallbackToast, notificationCreated: false };
	}

	const allocation = Math.round(period.totalIncome * (cat.percentage / 100));
	const totalSpent = spentRows[0]?.totalSpent ?? 0;
	const balance = allocation - totalSpent;
	const spentPercentage =
		allocation > 0 ? Math.round((totalSpent / allocation) * 100) : totalSpent > 0 ? 100 : 0;

	if (cat.isSavings) {
		return handleSavingsEvaluation(
			d1,
			{
				userId: params.userId,
				periodId: params.periodId,
				categoryId: params.categoryId,
				categoryName: cat.name,
				amount: params.amount,
				allocation,
				totalSpent,
				spentPercentage,
				isUpdate: Boolean(params.isUpdate),
				preferences
			},
			options
		);
	}

	const threshold = preferences.budgetAlertThreshold;

	if (threshold > 0 && balance < 0) {
		const notifData = {
			categoryName: cat.name,
			percentage: spentPercentage,
			overAmount: Math.abs(balance),
			remaining: balance
		};
		const [dispatched] = await Promise.all([
			dispatchUnifiedNotification(
				d1,
				{
					userId: params.userId,
					eventKey: `budget_100:${params.categoryId}:${params.periodId}`,
					type: 'budget_exceeded',
					data: notifData,
					actionUrl: '/categories',
					tag: `budget_100_${params.categoryId}`,
					urgency: 'high',
					preferences
				},
				options
			),
			tryClaimNotificationDispatch(
				d1,
				params.userId,
				`budget_${threshold}:${params.categoryId}:${params.periodId}`
			)
		]);

		return {
			notificationCreated: dispatched.created,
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

	if (threshold > 0 && allocation > 0 && totalSpent * 100 >= allocation * threshold) {
		const notifData = {
			categoryName: cat.name,
			percentage: spentPercentage,
			remaining: balance
		};
		const dispatched = await dispatchUnifiedNotification(
			d1,
			{
				userId: params.userId,
				eventKey: `budget_${threshold}:${params.categoryId}:${params.periodId}`,
				type: 'budget_warning',
				data: notifData,
				actionUrl: '/categories',
				tag: `budget_${threshold}_${params.categoryId}`,
				urgency: 'normal',
				preferences
			},
			options
		);

		return {
			notificationCreated: dispatched.created,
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
		preferences: NotificationPreferenceDTO;
	},
	options?: EvaluateExpenseNotificationOptions
): Promise<ExpenseNotificationResult> {
	if (input.allocation > 0 && input.totalSpent >= input.allocation) {
		const notifData = {
			categoryName: input.categoryName,
			amount: input.totalSpent,
			allocation: input.allocation,
			percentage: input.spentPercentage
		};
		const dispatched = input.preferences.savingsMilestoneEnabled
			? await dispatchUnifiedNotification(
					d1,
					{
						userId: input.userId,
						eventKey: `savings_100:${input.categoryId}:${input.periodId}`,
						type: 'savings_goal',
						data: notifData,
						actionUrl: '/dashboard',
						tag: `savings_100_${input.categoryId}`,
						urgency: 'normal',
						preferences: input.preferences
					},
					options
				)
			: { created: false };

		return {
			notificationCreated: dispatched.created,
			flashToast: {
				titleKey: dispatched.created
					? 'notifications.toast.savingsGoalReachedTitle'
					: input.isUpdate
						? 'notifications.toast.expenseUpdatedTitle'
						: 'notifications.toast.savingsAddedTitle',
				descriptionKey: dispatched.created
					? 'notifications.toast.savingsGoalReachedDesc'
					: input.isUpdate
						? 'notifications.toast.savingsUpdatedDesc'
						: 'notifications.toast.savingsAddedDesc',
				params: {
					categoryName: input.categoryName,
					amount: formatRupiah(dispatched.created ? input.totalSpent : input.amount),
					allocation: formatRupiah(input.allocation),
					percentage: input.spentPercentage
				},
				variant: 'milestone',
				celebrate: dispatched.created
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
