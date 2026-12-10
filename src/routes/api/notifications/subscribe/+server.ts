import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import {
	localizedErrorJson,
	parseJsonBodyObject,
	requireNotificationDbUser
} from '#lib/server/notifications/api-guard.js';
import { parseDeviceLabel, validatePushSubscribeInput } from '#lib/validation/notifications.js';
import { deletePushSubscription, upsertPushSubscription } from '#lib/server/db/notifications.js';

export const POST: RequestHandler = async ({ request, locals, platform, cookies }) => {
	const guard = requireNotificationDbUser(locals, platform, cookies);
	if (!guard.ok) return guard.response;

	const body = await parseJsonBodyObject(request);
	if (!body) {
		return localizedErrorJson(guard.locale, 'notifications.errors.invalidJsonBody', 400);
	}

	const validation = validatePushSubscribeInput(body, guard.locale);
	if (!validation.valid) {
		return json({ error: validation.error, errorKey: validation.errorKey }, { status: 400 });
	}

	const userAgent = request.headers.get('user-agent');
	const deviceLabel = parseDeviceLabel(userAgent, {
		isStandalone: validation.data.isStandalone,
		isBrave: validation.data.isBrave
	});

	const result = await upsertPushSubscription(guard.d1, {
		userId: guard.userId,
		endpoint: validation.data.endpoint,
		p256dh: validation.data.keys.p256dh,
		auth: validation.data.keys.auth,
		deviceLabel,
		userAgent,
		timezone: validation.data.timezone
	});

	if (validation.data.oldEndpoint && validation.data.oldEndpoint !== validation.data.endpoint) {
		await deletePushSubscription(guard.d1, guard.userId, {
			endpoint: validation.data.oldEndpoint
		});
	}

	return json(result);
};

export const DELETE: RequestHandler = async ({ request, locals, platform, cookies }) => {
	const guard = requireNotificationDbUser(locals, platform, cookies);
	if (!guard.ok) return guard.response;

	const body = await parseJsonBodyObject(request);
	if (!body) {
		return localizedErrorJson(guard.locale, 'notifications.errors.invalidJsonBody', 400);
	}

	const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined;
	const endpoint =
		typeof body.endpoint === 'string' && body.endpoint.trim() ? body.endpoint.trim() : undefined;

	if (!id && !endpoint) {
		return localizedErrorJson(guard.locale, 'notifications.errors.subscribeTargetRequired', 400);
	}

	const result = await deletePushSubscription(guard.d1, guard.userId, { id, endpoint });
	return json(result);
};
