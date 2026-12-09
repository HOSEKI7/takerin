import { describe, it, expect } from 'vitest';
import { FLASH_TOAST_COOKIE, setFlashToastCookie, consumeFlashToastCookie } from './flash';
import type { Cookies } from '@sveltejs/kit';

function createMockCookies() {
	const store = new Map<string, string>();
	const cookies = {
		get: (name: string) => store.get(name),
		set: (name: string, value: string) => {
			store.set(name, value);
		},
		delete: (name: string) => {
			store.delete(name);
		}
	};
	return { store, cookies: cookies as unknown as Cookies };
}

describe('Flash Toast Cookie Helper', () => {
	it('stores and consumes a valid flash toast payload once', () => {
		const { store, cookies } = createMockCookies();

		setFlashToastCookie(cookies, {
			titleKey: 'notifications.toast.expenseSavedTitle',
			descriptionKey: 'notifications.toast.expenseSavedDesc',
			params: { name: 'Kopi', amount: 'Rp 25.000', categoryName: 'Makan', remaining: 'Rp 100.000' },
			variant: 'success',
			celebrate: false
		});

		expect(store.has(FLASH_TOAST_COOKIE)).toBe(true);

		const consumed = consumeFlashToastCookie(cookies);
		expect(consumed).toEqual({
			titleKey: 'notifications.toast.expenseSavedTitle',
			descriptionKey: 'notifications.toast.expenseSavedDesc',
			params: { name: 'Kopi', amount: 'Rp 25.000', categoryName: 'Makan', remaining: 'Rp 100.000' },
			variant: 'success',
			celebrate: false,
			actionUrl: undefined,
			actionLabelKey: undefined
		});

		// Second consume returns null
		expect(consumeFlashToastCookie(cookies)).toBeNull();
	});

	it('returns null on invalid JSON or invalid variant and cleans cookie', () => {
		const { store, cookies } = createMockCookies();
		store.set(FLASH_TOAST_COOKIE, '{bad-json');
		expect(consumeFlashToastCookie(cookies)).toBeNull();
		expect(store.has(FLASH_TOAST_COOKIE)).toBe(false);

		store.set(FLASH_TOAST_COOKIE, JSON.stringify({ titleKey: 'x', variant: 'invalid-variant' }));
		expect(consumeFlashToastCookie(cookies)).toBeNull();
		expect(store.has(FLASH_TOAST_COOKIE)).toBe(false);
	});

	it('handles undefined cookies gracefully', () => {
		expect(() =>
			setFlashToastCookie(undefined, {
				titleKey: 'notifications.toast.expenseSavedTitle',
				variant: 'success'
			})
		).not.toThrow();
		expect(consumeFlashToastCookie(undefined)).toBeNull();
	});
});
