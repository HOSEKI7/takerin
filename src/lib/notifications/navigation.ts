import { goto } from '$app/navigation';
import { resolve } from '$app/paths';

const ROUTE_NAVIGATORS: Record<string, () => Promise<void>> = {
	'/dashboard': () => goto(resolve('/(app)/dashboard')),
	'/expenses': () => goto(resolve('/(app)/expenses')),
	'/expenses/new': () => goto(resolve('/(app)/expenses/new')),
	'/incomes': () => goto(resolve('/(app)/incomes')),
	'/categories': () => goto(resolve('/(app)/categories')),
	'/history': () => goto(resolve('/(app)/history')),
	'/settings': () => goto(resolve('/(app)/settings'))
};

/**
 * Navigates safely to a known in-app notification destination using SvelteKit `resolve()`.
 */
export async function navigateToNotificationUrl(
	actionUrl: string | null | undefined
): Promise<void> {
	if (!actionUrl) return;
	const navigate = ROUTE_NAVIGATORS[actionUrl];
	if (navigate) {
		await navigate();
		return;
	}
	await goto(resolve('/(app)/dashboard'));
}
