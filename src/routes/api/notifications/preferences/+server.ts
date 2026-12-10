import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import {
	localizedErrorJson,
	parseJsonBodyObject,
	requireNotificationDbUser
} from '#lib/server/notifications/api-guard.js';
import {
	getNotificationPreference,
	listUserPushSubscriptionItems,
	upsertNotificationPreference
} from '#lib/server/db/notifications.js';
import { validateNotificationPreferencePatch } from '#lib/validation/notifications.js';
import { getVapidPublicKey } from '#lib/server/notifications/web-push.js';

export const GET: RequestHandler = async ({ locals, platform, cookies }) => {
	const guard = requireNotificationDbUser(locals, platform, cookies);
	if (!guard.ok) return guard.response;

	const [preferences, subscriptions] = await Promise.all([
		getNotificationPreference(guard.d1, guard.userId),
		listUserPushSubscriptionItems(guard.d1, guard.userId)
	]);

	return json({
		preferences,
		subscriptions,
		vapidPublicKey: getVapidPublicKey(platform?.env)
	});
};

export const PATCH: RequestHandler = async ({ request, locals, platform, cookies }) => {
	const guard = requireNotificationDbUser(locals, platform, cookies);
	if (!guard.ok) return guard.response;

	const body = await parseJsonBodyObject(request);
	if (!body) {
		return localizedErrorJson(guard.locale, 'notifications.errors.invalidJsonBody', 400);
	}

	const validation = validateNotificationPreferencePatch(body, guard.locale);
	if (!validation.valid) {
		return json({ error: validation.error, errorKey: validation.errorKey }, { status: 400 });
	}

	const preferences = await upsertNotificationPreference(guard.d1, guard.userId, validation.data);
	return json({ preferences });
};
