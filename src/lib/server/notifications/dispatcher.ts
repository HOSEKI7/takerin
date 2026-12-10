import {
	createInAppNotification,
	getNotificationPreference,
	getUserNotificationLanguage,
	getUserPushSubscriptions,
	tryClaimNotificationDispatch
} from '#lib/server/db/notifications.js';
import type { InAppNotificationType, NotificationPreferenceDTO } from '#lib/notifications/types.js';
import {
	renderNotificationPushMessage,
	renderTestPushMessage
} from '#lib/server/notifications/push-messages.js';
import { sendPushToUser, type WebPushDispatchResult } from '#lib/server/notifications/web-push.js';

export interface DispatchExecutionOptions {
	platformEnv?: unknown;
	executionCtx?: {
		waitUntil: (promise: Promise<unknown>) => void;
	};
	fetchFn?: typeof fetch;
}

export interface DispatchPushParams {
	userId: string;
	type: InAppNotificationType;
	data: Record<string, string | number | boolean>;
	actionUrl?: string | null;
	tag?: string;
	urgency?: 'low' | 'normal' | 'high';
	preferences?: NotificationPreferenceDTO;
}

export interface UnifiedNotificationParams extends DispatchPushParams {
	eventKey?: string;
	actionUrl: string;
}

export interface UnifiedNotificationResult {
	created: boolean;
	pushScheduled: boolean;
	pushAttempted: number;
}

export interface DispatchPushResult extends WebPushDispatchResult {
	skippedReason?: 'push_disabled' | 'preference_disabled';
}

function isTypeEnabledByPreference(
	type: InAppNotificationType,
	prefs: NotificationPreferenceDTO
): boolean {
	switch (type) {
		case 'budget_warning':
		case 'budget_exceeded':
			return prefs.budgetAlertThreshold > 0;
		case 'savings_goal':
		case 'savings_progress':
			return prefs.savingsMilestoneEnabled;
		case 'daily_reminder':
			return prefs.dailyExpenseReminder;
		case 'payday_confirm':
			return prefs.paydayReminder;
		case 'h_minus_two_lock':
		case 'h_minus_one_lock':
			return prefs.hMinusLockReminder;
		case 'blog_published':
			return prefs.blogUpdatesEnabled;
		default:
			return true;
	}
}

/**
 * Coordinates localized Web Push delivery for a notification event while respecting user preferences.
 */
export async function dispatchNotificationPush(
	d1: D1Database,
	platformEnv: unknown,
	params: DispatchPushParams,
	fetchFn: typeof fetch = fetch
): Promise<DispatchPushResult> {
	const preferences = params.preferences ?? (await getNotificationPreference(d1, params.userId));

	if (!preferences.pushEnabled) {
		return {
			configured: true,
			attempted: 0,
			sent: 0,
			failed: 0,
			removedExpired: 0,
			skippedReason: 'push_disabled'
		};
	}

	if (!isTypeEnabledByPreference(params.type, preferences)) {
		return {
			configured: true,
			attempted: 0,
			sent: 0,
			failed: 0,
			removedExpired: 0,
			skippedReason: 'preference_disabled'
		};
	}

	const locale = await getUserNotificationLanguage(d1, params.userId);
	const rendered = renderNotificationPushMessage(locale, {
		type: params.type,
		data: params.data,
		actionUrl: params.actionUrl,
		tag: params.tag
	});

	return sendPushToUser(
		d1,
		platformEnv,
		params.userId,
		{
			title: rendered.title,
			body: rendered.body,
			url: rendered.url,
			tag: rendered.tag,
			urgency: params.urgency ?? 'normal'
		},
		fetchFn
	);
}

/**
 * Single unified entry point for persisting a deduplicated in-app notification in D1 and
 * dispatching a localized Web Push notification when enabled in user preferences.
 */
export async function dispatchUnifiedNotification(
	d1: D1Database,
	params: UnifiedNotificationParams,
	options?: DispatchExecutionOptions
): Promise<UnifiedNotificationResult> {
	if (params.eventKey) {
		const claimed = await tryClaimNotificationDispatch(d1, params.userId, params.eventKey);
		if (!claimed) {
			return { created: false, pushScheduled: false, pushAttempted: 0 };
		}
	}

	await createInAppNotification(d1, {
		userId: params.userId,
		type: params.type,
		data: params.data,
		actionUrl: params.actionUrl
	});

	const preferences = params.preferences ?? (await getNotificationPreference(d1, params.userId));
	if (!options?.platformEnv || !preferences.pushEnabled) {
		return { created: true, pushScheduled: false, pushAttempted: 0 };
	}

	let pushAttempted = 0;
	let pushScheduled = false;

	const pushTask = dispatchNotificationPush(
		d1,
		options.platformEnv,
		{
			userId: params.userId,
			type: params.type,
			data: params.data,
			actionUrl: params.actionUrl,
			tag: params.tag,
			urgency: params.urgency,
			preferences
		},
		options.fetchFn
	)
		.then((res) => {
			pushAttempted = res.attempted;
			pushScheduled = res.attempted > 0;
			return res;
		})
		.catch((err) => {
			console.error(
				JSON.stringify({
					component: 'notification-dispatcher',
					event: 'push_dispatch_failed',
					type: params.type,
					error: err instanceof Error ? err.message : 'Unknown error'
				})
			);
			return null;
		});

	if (options.executionCtx && typeof options.executionCtx.waitUntil === 'function') {
		options.executionCtx.waitUntil(pushTask);
		// Background waitUntil runs after response; assume push was scheduled when preference is enabled
		return { created: true, pushScheduled: true, pushAttempted: 0 };
	}

	await pushTask;
	return { created: true, pushScheduled, pushAttempted };
}

/**
 * Dispatches a localized test push notification to all connected devices for the user.
 */
export async function sendTestPushToUser(
	d1: D1Database,
	platformEnv: unknown,
	userId: string,
	fetchFn: typeof fetch = fetch
): Promise<WebPushDispatchResult & { hasSubscriptions: boolean }> {
	const [locale, subscriptions] = await Promise.all([
		getUserNotificationLanguage(d1, userId),
		getUserPushSubscriptions(d1, userId)
	]);

	if (subscriptions.length === 0) {
		return {
			hasSubscriptions: false,
			configured: true,
			attempted: 0,
			sent: 0,
			failed: 0,
			removedExpired: 0
		};
	}

	const message = renderTestPushMessage(locale);
	const result = await sendPushToUser(
		d1,
		platformEnv,
		userId,
		{
			title: message.title,
			body: message.body,
			url: message.url,
			tag: message.tag,
			urgency: 'high'
		},
		fetchFn
	);

	return {
		hasSubscriptions: true,
		...result
	};
}
