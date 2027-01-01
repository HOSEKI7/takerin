import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { setLocale } from '#lib/i18n/index.js';
import Input from './Input.svelte';

describe('Input component password reveal toggle (Svelte SSR)', () => {
	it('renders accessible show/hide toggle for type="password" in Indonesian', async () => {
		await setLocale('id');

		const { html } = render(Input, {
			props: {
				id: 'test-password',
				label: 'Kata Sandi',
				type: 'password',
				autocomplete: 'current-password'
			}
		});

		expect(html).toContain('type="password"');
		expect(html).toContain('id="test-password"');
		expect(html).toContain('type="button"');
		expect(html).toContain('aria-label="Tampilkan kata sandi"');
		expect(html).toContain('title="Tampilkan kata sandi"');
		expect(html).toContain('aria-pressed="false"');
		expect(html).toContain('aria-controls="test-password"');
		expect(html).toContain('pr-12');
		expect(html).toContain('spellcheck="false"');
		expect(html).toContain('autocapitalize="none"');
		expect(html).toContain('autocorrect="off"');
	});

	it('renders English aria-label and title when locale is "en"', async () => {
		await setLocale('en');

		const { html } = render(Input, {
			props: {
				id: 'en-password',
				label: 'Password',
				type: 'password'
			}
		});

		expect(html).toContain('aria-label="Show password"');
		expect(html).toContain('title="Show password"');
		expect(html).toContain('aria-pressed="false"');
	});

	it('disables the toggle button when password input is disabled', async () => {
		await setLocale('id');

		const { html } = render(Input, {
			props: {
				id: 'disabled-password',
				type: 'password',
				disabled: true
			}
		});

		const buttonMatch = html.match(/<button[^>]*>/);
		expect(buttonMatch).not.toBeNull();
		expect(buttonMatch![0]).toContain('disabled');
		expect(buttonMatch![0]).toContain('disabled:cursor-not-allowed');
	});

	it('does not render toggle button or password attributes for non-password types', async () => {
		await setLocale('id');

		for (const type of ['text', 'email', 'number', 'search'] as const) {
			const { html } = render(Input, {
				props: {
					id: `field-${type}`,
					type
				}
			});

			expect(html).not.toContain('<button');
			expect(html).not.toContain('aria-pressed');
			expect(html).not.toContain('pr-12');
			expect(html).not.toContain('autocorrect="off"');
			expect(html).toContain('px-4');
		}
	});
});
