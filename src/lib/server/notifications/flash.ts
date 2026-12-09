import type { Cookies } from '@sveltejs/kit';
import type { FlashToastPayload, ToastVariant } from '#lib/notifications/types.js';

export const FLASH_TOAST_COOKIE = 'takerin_flash_toast';

const VALID_VARIANTS = new Set<ToastVariant>(['success', 'milestone', 'warning', 'error', 'info']);

/**
 * Stores a short-lived flash toast payload in cookies so server 303 redirects
 * preserve animated floating feedback upon arrival at the target route.
 */
export function setFlashToastCookie(
	cookies: Cookies | undefined,
	payload: FlashToastPayload,
	maxAgeSeconds = 30
): void {
	if (!cookies?.set) return;

	try {
		cookies.set(FLASH_TOAST_COOKIE, JSON.stringify(payload), {
			path: '/',
			httpOnly: false,
			sameSite: 'lax',
			maxAge: maxAgeSeconds
		});
	} catch {
		// Ignore cookie serialization issues in partial request mocks
	}
}

/**
 * Reads and immediately clears the flash toast cookie.
 */
export function consumeFlashToastCookie(cookies: Cookies | undefined): FlashToastPayload | null {
	if (!cookies?.get) return null;

	const raw = cookies.get(FLASH_TOAST_COOKIE);
	if (!raw) return null;

	try {
		cookies.delete?.(FLASH_TOAST_COOKIE, { path: '/' });
	} catch {
		// Ignore deletion error in read-only test mocks
	}

	try {
		const parsed = JSON.parse(raw) as Partial<FlashToastPayload>;
		if (
			!parsed ||
			typeof parsed !== 'object' ||
			typeof parsed.titleKey !== 'string' ||
			!parsed.titleKey ||
			typeof parsed.variant !== 'string' ||
			!VALID_VARIANTS.has(parsed.variant as ToastVariant)
		) {
			return null;
		}

		return {
			titleKey: parsed.titleKey,
			descriptionKey: typeof parsed.descriptionKey === 'string' ? parsed.descriptionKey : undefined,
			params:
				parsed.params && typeof parsed.params === 'object' && !Array.isArray(parsed.params)
					? parsed.params
					: undefined,
			variant: parsed.variant as ToastVariant,
			celebrate: Boolean(parsed.celebrate),
			actionUrl: typeof parsed.actionUrl === 'string' ? parsed.actionUrl : undefined,
			actionLabelKey: typeof parsed.actionLabelKey === 'string' ? parsed.actionLabelKey : undefined
		};
	} catch {
		return null;
	}
}
