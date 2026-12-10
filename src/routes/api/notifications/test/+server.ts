import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { requireNotificationDbUser } from '#lib/server/notifications/api-guard.js';
import { sendTestPushToUser } from '#lib/server/notifications/dispatcher.js';

export const POST: RequestHandler = async ({ locals, platform, cookies }) => {
	const guard = requireNotificationDbUser(locals, platform, cookies);
	if (!guard.ok) return guard.response;

	const result = await sendTestPushToUser(guard.d1, platform?.env, guard.userId);

	if (!result.configured) {
		return json({ error: 'VAPID_NOT_CONFIGURED', ...result }, { status: 503 });
	}

	if (!result.hasSubscriptions) {
		return json({ error: 'NO_SUBSCRIPTIONS', ...result }, { status: 400 });
	}

	if (result.sent === 0 && result.removedExpired > 0 && result.failed === 0) {
		return json({ error: 'SUBSCRIPTIONS_EXPIRED', ...result }, { status: 410 });
	}

	if (result.sent === 0) {
		return json({ error: 'PUSH_DELIVERY_FAILED', ...result }, { status: 502 });
	}

	return json(result);
};
