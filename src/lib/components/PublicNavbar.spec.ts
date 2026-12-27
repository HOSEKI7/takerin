import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import PublicNavbar from './PublicNavbar.svelte';
import PublicFooter from './PublicFooter.svelte';

const ALL_PUBLIC_ROUTES = [
	'/',
	'/kalkulator',
	'/blog',
	'/blog/tips-hemat-anak-kos',
	'/tentang',
	'/privacy',
	'/terms'
] as const;

const EXPECTED_NAV_LABELS = ['Beranda', 'Fitur', 'Cara Kerja', 'Kalkulator', 'Blog', 'Tentang'];
const EXPECTED_FOOTER_LABELS = [...EXPECTED_NAV_LABELS, 'Tanya Jawab'];

function extractAnchorLabels(html: string, navRegex: RegExp): string[] {
	const navMatch = html.match(navRegex);
	if (!navMatch) return [];
	return [...navMatch[1].matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((m) =>
		m[1].replace(/<[^>]+>/g, '').trim()
	);
}

describe('PublicNavbar & PublicFooter Consistency', () => {
	it('exports PublicNavbar and PublicFooter components', () => {
		expect(PublicNavbar).toBeDefined();
		expect(PublicFooter).toBeDefined();
	});

	it('renders the exact same 6 primary links in the same order across all 7 public routes', () => {
		for (const route of ALL_PUBLIC_ROUTES) {
			const { html } = render(PublicNavbar, {
				props: { currentPath: route }
			});

			const labels = extractAnchorLabels(
				html,
				/<nav[^>]*aria-label="Navigasi Utama"[^>]*>([\s\S]*?)<\/nav>/
			);
			expect(labels, `Mismatch on route ${route}`).toEqual(EXPECTED_NAV_LABELS);

			// Must use lg: breakpoint so tablet 768px never overflows
			expect(html).toContain('hidden lg:flex');
			expect(html).toContain('lg:hidden');

			// Must not nest <button> inside <a>
			for (const anchor of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
				expect(anchor[1]).not.toMatch(/<button\b/);
			}

			// Mobile trigger must declare aria-controls and aria-expanded
			expect(html).toContain('aria-controls="public-mobile-menu"');
			expect(html).toContain('aria-expanded="false"');
		}
	});

	it('resolves section anchor links relative to current route', () => {
		const { html: homeHtml } = render(PublicNavbar, { props: { currentPath: '/' } });
		expect(homeHtml).toContain('href="#fitur"');
		expect(homeHtml).toContain('href="#cara-kerja"');
		expect(homeHtml).not.toContain('href="/#fitur"');
		expect(homeHtml).not.toContain('href="/#cara-kerja"');

		for (const subRoute of ALL_PUBLIC_ROUTES.filter((r) => r !== '/')) {
			const { html } = render(PublicNavbar, { props: { currentPath: subRoute } });
			expect(html, `Expected /#fitur on ${subRoute}`).toContain('href="/#fitur"');
			expect(html, `Expected /#cara-kerja on ${subRoute}`).toContain('href="/#cara-kerja"');
		}
	});

	it('marks the active route with aria-current="page" and Linen Mist / Dark Card pill styling', () => {
		const activeChecks: Array<{ route: string; expectedLabel: string }> = [
			{ route: '/', expectedLabel: 'Beranda' },
			{ route: '/kalkulator', expectedLabel: 'Kalkulator' },
			{ route: '/blog', expectedLabel: 'Blog' },
			{ route: '/blog/tips-hemat-anak-kos', expectedLabel: 'Blog' },
			{ route: '/tentang', expectedLabel: 'Tentang' }
		];

		for (const { route, expectedLabel } of activeChecks) {
			const { html } = render(PublicNavbar, { props: { currentPath: route } });
			const navMatch = html.match(/<nav[^>]*aria-label="Navigasi Utama"[^>]*>([\s\S]*?)<\/nav>/);
			expect(navMatch).not.toBeNull();
			const activeAnchor = [...navMatch![1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].find((m) =>
				m[1].includes('aria-current="page"')
			);
			expect(activeAnchor, `Expected active anchor on ${route}`).toBeDefined();
			expect(activeAnchor![2].trim()).toBe(expectedLabel);
			expect(activeAnchor![1]).toContain('bg-linen-mist');
			expect(activeAnchor![1]).toContain('text-forest-ink');
			expect(activeAnchor![1]).toContain('dark:bg-dark-card');
			expect(activeAnchor![1]).toContain('dark:text-lime-voltage');
		}

		// Legal pages do not highlight any primary nav item
		for (const legalRoute of ['/privacy', '/terms']) {
			const { html } = render(PublicNavbar, { props: { currentPath: legalRoute } });
			expect(html).not.toContain('aria-current="page"');
		}
	});

	it('renders the unified mobile menu with matching links and CTA actions when open', () => {
		const { html } = render(PublicNavbar, {
			props: { currentPath: '/blog', mobileMenuOpen: true }
		});

		expect(html).toContain('aria-expanded="true"');
		expect(html).toContain('aria-label="Tutup menu"');
		expect(html).toContain('id="public-mobile-menu"');

		const mobileLinks = extractAnchorLabels(
			html,
			/<nav[^>]*aria-label="Navigasi Mobile"[^>]*>([\s\S]*?)<\/nav>/
		);
		expect(mobileLinks).toEqual([...EXPECTED_NAV_LABELS, 'Masuk', 'Mulai Gratis']);
		for (const anchor of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
			expect(anchor[1]).not.toMatch(/<button\b/);
		}
	});

	it('renders identical footer navigation links without duplicate Tentang link across all 7 routes', () => {
		for (const route of ALL_PUBLIC_ROUTES) {
			const { html } = render(PublicFooter, { props: { currentPath: route } });
			const navListMatch = html.match(/<h3[^>]*>\s*Navigasi\s*<\/h3>\s*<ul[^>]*>([\s\S]*?)<\/ul>/);
			expect(navListMatch, `Expected footer Navigasi list on ${route}`).not.toBeNull();
			const labels = [...navListMatch![1].matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((m) =>
				m[1].trim()
			);
			expect(labels, `Footer mismatch on ${route}`).toEqual(EXPECTED_FOOTER_LABELS);
			expect(html).not.toContain('Profil Pengembang');
			expect(html).toContain('Kebijakan Privasi');
			expect(html).toContain('Syarat &amp; Ketentuan');
			expect(html).toContain('Masuk');
			expect(html).toContain('Mulai Gratis');
		}
	});
});
