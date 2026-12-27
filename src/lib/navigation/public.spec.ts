import { describe, it, expect } from 'vitest';
import {
	PUBLIC_PRIMARY_NAV,
	PUBLIC_FOOTER_NAV,
	PUBLIC_LEGAL_LINKS,
	PUBLIC_ACCOUNT_LINKS,
	normalizePublicPath,
	resolvePublicHref,
	getPublicNavAriaCurrent,
	isPublicNavActive
} from './public.js';

describe('Public Navigation Config & Helpers', () => {
	it('defines the unified 6-item primary navigation without forbidden glossary terms', () => {
		expect(PUBLIC_PRIMARY_NAV.map((item) => item.label)).toEqual([
			'Beranda',
			'Fitur',
			'Cara Kerja',
			'Kalkulator',
			'Blog',
			'Tentang'
		]);

		const allLabels = [
			...PUBLIC_PRIMARY_NAV,
			...PUBLIC_FOOTER_NAV,
			...PUBLIC_LEGAL_LINKS,
			...PUBLIC_ACCOUNT_LINKS
		]
			.map((item) => item.label.toLowerCase())
			.join(' ');

		expect(allLabels).not.toMatch(/\b(transaksi|spending|pos)\b/);
	});

	it('keeps footer navigation aligned with primary nav plus FAQ anchor', () => {
		expect(PUBLIC_FOOTER_NAV.slice(0, PUBLIC_PRIMARY_NAV.length)).toEqual(PUBLIC_PRIMARY_NAV);
		expect(PUBLIC_FOOTER_NAV.at(-1)).toMatchObject({
			id: 'faq',
			label: 'Tanya Jawab',
			route: '/',
			sectionId: 'faq'
		});
	});

	it('normalizes trailing slashes while keeping root intact', () => {
		expect(normalizePublicPath('/')).toBe('/');
		expect(normalizePublicPath('')).toBe('/');
		expect(normalizePublicPath('/blog/')).toBe('/blog');
		expect(normalizePublicPath('/kalkulator///')).toBe('/kalkulator');
	});

	it('resolves section hrefs as same-page hash on / and home-anchored hash on sub-pages', () => {
		const features = PUBLIC_PRIMARY_NAV.find((item) => item.id === 'features')!;
		const blog = PUBLIC_PRIMARY_NAV.find((item) => item.id === 'blog')!;

		expect(resolvePublicHref(features, '/')).toBe('#fitur');
		expect(resolvePublicHref(features, '/blog')).toBe('/#fitur');
		expect(resolvePublicHref(features, '/blog/tips-hemat-anak-kos')).toBe('/#fitur');
		expect(resolvePublicHref(features, '/tentang')).toBe('/#fitur');

		expect(resolvePublicHref(blog, '/')).toBe('/blog');
		expect(resolvePublicHref(blog, '/kalkulator')).toBe('/blog');
	});

	it('computes accurate aria-current values across routes and landing scrollspy', () => {
		const home = PUBLIC_PRIMARY_NAV.find((item) => item.id === 'home')!;
		const features = PUBLIC_PRIMARY_NAV.find((item) => item.id === 'features')!;
		const blog = PUBLIC_PRIMARY_NAV.find((item) => item.id === 'blog')!;
		const calculator = PUBLIC_PRIMARY_NAV.find((item) => item.id === 'calculator')!;
		const about = PUBLIC_PRIMARY_NAV.find((item) => item.id === 'about')!;

		// Landing page top (no active section)
		expect(getPublicNavAriaCurrent(home, '/', null)).toBe('page');
		expect(getPublicNavAriaCurrent(features, '/', null)).toBeUndefined();
		expect(isPublicNavActive(home, '/', null)).toBe(true);

		// Landing page scrolled to #fitur
		expect(getPublicNavAriaCurrent(home, '/', 'fitur')).toBeUndefined();
		expect(getPublicNavAriaCurrent(features, '/', 'fitur')).toBe('true');
		expect(isPublicNavActive(features, '/', 'fitur')).toBe(true);

		// Sub-pages
		expect(getPublicNavAriaCurrent(home, '/blog', null)).toBeUndefined();
		expect(getPublicNavAriaCurrent(blog, '/blog', null)).toBe('page');
		expect(getPublicNavAriaCurrent(blog, '/blog/tips-hemat-anak-kos', null)).toBe('page');
		expect(getPublicNavAriaCurrent(calculator, '/kalkulator', null)).toBe('page');
		expect(getPublicNavAriaCurrent(about, '/tentang', null)).toBe('page');
		expect(getPublicNavAriaCurrent(home, '/privacy', null)).toBeUndefined();
		expect(getPublicNavAriaCurrent(about, '/privacy', null)).toBeUndefined();
	});
});
