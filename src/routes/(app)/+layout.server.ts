import type { LayoutServerLoad } from './$types.js';
import { getIncomeSources, getUserSettings } from '#lib/server/db/onboarding.js';
import { getInAppNotifications, getNotificationPreference } from '#lib/server/db/notifications.js';
import { consumeFlashToastCookie } from '#lib/server/notifications/flash.js';
import { confirmIncomeAction } from '#lib/server/actions/confirm-income.js';
import { confirmPayDateAction } from '#lib/server/actions/confirm-pay-date.js';
import {
	DEFAULT_TIMEZONE,
	evaluatePayDateConfirmationGate,
	formatDateISOInTimeZone,
	resolveTimeZone,
	type PayDateConfirmationGateState
} from '#lib/validation/period.js';
import { isNoIncomeMode } from '#lib/validation/income-mode.js';
import type { FlashToastPayload, InAppNotificationDTO } from '#lib/notifications/types.js';

export const load: LayoutServerLoad = async ({ locals, platform, cookies, depends }) => {
	depends?.('app:notifications');

	const d1 = platform?.env?.DB;
	const isRegularUser = Boolean(locals.user?.id && locals.user.role !== 'admin');
	const isNoIncome = isNoIncomeMode(locals.activePeriod?.incomeMode);
	const consumedFlashToast = isRegularUser ? consumeFlashToastCookie(cookies) : null;
	const flashToast: FlashToastPayload | null =
		consumedFlashToast ??
		(isRegularUser && locals.periodTransitioned && isNoIncome
			? {
					titleKey: 'notifications.toast.noIncomeRolloverTitle',
					descriptionKey: 'notifications.toast.noIncomeRolloverDesc',
					variant: 'info'
				}
			: null);

	let incomeSources: Array<{ id: string; name: string; amount: number }> = [];
	let notifications: InAppNotificationDTO[] = [];
	let unreadNotificationCount = 0;
	let payDateGate: PayDateConfirmationGateState | null = null;

	if (d1 && locals.user?.id) {
		try {
			const canQueryD1 = typeof (d1 as Partial<D1Database>).prepare === 'function';
			const shouldCheckPayDateGate = Boolean(
				isRegularUser && locals.activePeriod && !isNoIncome && canQueryD1
			);
			const [sources, feed, settings, pref] = await Promise.all([
				isNoIncome
					? Promise.resolve([])
					: getIncomeSources(d1, locals.user.id, locals.activePeriod?.id),
				isRegularUser
					? getInAppNotifications(d1, locals.user.id, { limit: 20 })
					: Promise.resolve({ items: [], unreadCount: 0 }),
				shouldCheckPayDateGate
					? getUserSettings(d1, locals.user.id).catch(() => null)
					: Promise.resolve(null),
				shouldCheckPayDateGate
					? getNotificationPreference(d1, locals.user.id).catch(() => null)
					: Promise.resolve(null)
			]);
			incomeSources = sources.map((s) => ({
				id: s.id,
				name: s.name,
				amount: s.amount
			}));
			notifications = feed.items;
			unreadNotificationCount = feed.unreadCount;

			if (isRegularUser && locals.activePeriod && !isNoIncome) {
				const routinePayDay = settings?.payDay ?? locals.activePeriod.payDay;
				const timeZone = resolveTimeZone(pref?.timezone ?? DEFAULT_TIMEZONE);
				const todayISO = formatDateISOInTimeZone(new Date(), timeZone);
				payDateGate = evaluatePayDateConfirmationGate(locals.activePeriod, routinePayDay, todayISO);
			}
		} catch (err) {
			console.error('Error fetching app layout data:', err);
		}
	}

	return {
		activePeriod: locals.activePeriod ?? null,
		incomeConfirmedAt: locals.activePeriod?.incomeConfirmedAt ?? null,
		incomeSources,
		payDateGate,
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

/**
 * Pay date confirmation action handler (H-3..H-1).
 */
export const _confirmPayDate = confirmPayDateAction;
