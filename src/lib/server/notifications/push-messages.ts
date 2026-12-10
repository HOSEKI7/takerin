import type { Locale } from '#lib/i18n/index.js';
import {
	resolveNotificationCopySpec,
	translateNotificationKey
} from '#lib/notifications/format.js';
import type { InAppNotificationType } from '#lib/notifications/types.js';

export interface LocalizedPushMessage {
	title: string;
	body: string;
	url: string;
	tag: string;
}

function safePushTargetUrl(actionUrl: string | null | undefined): string {
	if (!actionUrl) return '/dashboard';
	const trimmed = actionUrl.trim();
	return trimmed.startsWith('/') && !trimmed.startsWith('//') ? trimmed : '/dashboard';
}

/**
 * Stateless server-side translator alias for Edge Worker push dispatch.
 */
export const translatePushKey = translateNotificationKey;

/**
 * Renders localized push payload for a persisted notification event.
 */
export function renderNotificationPushMessage(
	locale: Locale,
	input: {
		type: InAppNotificationType;
		data: Record<string, string | number | boolean>;
		actionUrl?: string | null;
		tag?: string;
	}
): LocalizedPushMessage {
	const spec = resolveNotificationCopySpec(input.type, input.data);

	return {
		title: translatePushKey(locale, spec.titleKey, spec.params),
		body: translatePushKey(locale, spec.descriptionKey, spec.params),
		url: safePushTargetUrl(input.actionUrl),
		tag: input.tag || `takerin-${input.type}`
	};
}

/**
 * Renders localized test push notification copy.
 */
export function renderTestPushMessage(locale: Locale): LocalizedPushMessage {
	return {
		title: translatePushKey(locale, 'notifications.push.testTitle'),
		body: translatePushKey(locale, 'notifications.push.testBody'),
		url: '/settings',
		tag: 'takerin-test'
	};
}
