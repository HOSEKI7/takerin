import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { requireRegularNotificationUser } from '#lib/server/notifications/api-guard.js';
import { getVapidPublicKey } from '#lib/server/notifications/web-push.js';

export const GET: RequestHandler = async ({ locals, platform, cookies }) => {
	const guard = requireRegularNotificationUser(locals, cookies);
	if (!guard.ok) return guard.response;

	const publicKey = getVapidPublicKey(platform?.env);
	return json({
		configured: Boolean(publicKey),
		publicKey
	});
};
