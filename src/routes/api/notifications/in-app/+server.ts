import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getInAppNotifications } from '#lib/server/db/notifications.js';

export const GET: RequestHandler = async ({ locals, platform, url }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}
	if (locals.user.role === 'admin') {
		return json({ error: 'Forbidden' }, { status: 403 });
	}

	const d1 = platform?.env?.DB;
	if (!d1) {
		return json({ items: [], unreadCount: 0 });
	}

	const rawLimit = Number(url.searchParams.get('limit') ?? '20');
	const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.round(rawLimit))) : 20;

	const feed = await getInAppNotifications(d1, locals.user.id, { limit });
	return json(feed);
};
