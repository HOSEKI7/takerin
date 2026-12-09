import type { LayoutServerLoad } from './$types.js';
import { getIncomeSources } from '#lib/server/db/onboarding.js';
import { getInAppNotifications } from '#lib/server/db/notifications.js';
import { consumeFlashToastCookie } from '#lib/server/notifications/flash.js';
import { confirmIncomeAction } from '#lib/server/actions/confirm-income.js';
import type { InAppNotificationDTO } from '#lib/notifications/types.js';

export const load: LayoutServerLoad = async ({ locals, platform, cookies, depends }) => {
	depends?.('app:notifications');

	const d1 = platform?.env?.DB;
	const isRegularUser = Boolean(locals.user?.id && locals.user.role !== 'admin');
	const flashToast = isRegularUser ? consumeFlashToastCookie(cookies) : null;

	let incomeSources: Array<{ id: string; name: string; amount: number }> = [];
	let notifications: InAppNotificationDTO[] = [];
	let unreadNotificationCount = 0;

	if (d1 && locals.user?.id) {
		try {
			const [sources, feed] = await Promise.all([
				getIncomeSources(d1, locals.user.id, locals.activePeriod?.id),
				isRegularUser
					? getInAppNotifications(d1, locals.user.id, { limit: 20 })
					: Promise.resolve({ items: [], unreadCount: 0 })
			]);
			incomeSources = sources.map((s) => ({
				id: s.id,
				name: s.name,
				amount: s.amount
			}));
			notifications = feed.items;
			unreadNotificationCount = feed.unreadCount;
		} catch (err) {
			console.error('Error fetching app layout data:', err);
		}
	}

	return {
		activePeriod: locals.activePeriod ?? null,
		incomeConfirmedAt: locals.activePeriod?.incomeConfirmedAt ?? null,
		incomeSources,
		flashToast,
		notifications,
		unreadNotificationCount,
		canUseNotifications: isRegularUser
	};
};

/**
 * Monthly income confirmation action handler.
 * Named with leading underscore to conform with SvelteKit's layout server exports rules.
 */
export const _confirmIncome = confirmIncomeAction;
