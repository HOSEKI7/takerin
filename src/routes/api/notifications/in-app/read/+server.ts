import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import {
	getInAppNotifications,
	markAllInAppNotificationsRead,
	markInAppNotificationRead
} from '#lib/server/db/notifications.js';

async function jsonUnreadCount(d1: D1Database, userId: string) {
	const feed = await getInAppNotifications(d1, userId, { limit: 1 });
	return json({ success: true, unreadCount: feed.unreadCount });
}

export const POST: RequestHandler = async ({ locals, platform, request }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}
	if (locals.user.role === 'admin') {
		return json({ error: 'Forbidden' }, { status: 403 });
	}

	const d1 = platform?.env?.DB;
	if (!d1) {
		return json({ error: 'Database unavailable' }, { status: 500 });
	}

	let parsed: unknown;
	try {
		parsed = await request.json();
	} catch {
		return json({ error: 'Invalid request payload' }, { status: 400 });
	}

	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return json({ error: 'Invalid request payload' }, { status: 400 });
	}

	const body = parsed as { id?: unknown; all?: unknown };

	if (body.all === true) {
		await markAllInAppNotificationsRead(d1, locals.user.id);
		return jsonUnreadCount(d1, locals.user.id);
	}

	if (typeof body.id === 'string' && body.id.trim().length > 0) {
		await markInAppNotificationRead(d1, locals.user.id, body.id.trim());
		return jsonUnreadCount(d1, locals.user.id);
	}

	return json({ error: 'Missing notification id or all flag' }, { status: 400 });
};
