import { resolve } from '$app/paths';

export type PublicRouteId =
	| '/'
	| '/kalkulator'
	| '/blog'
	| '/tentang'
	| '/privacy'
	| '/terms'
	| '/auth/login'
	| '/auth/register';

export interface PublicNavItem {
	id: string;
	label: string;
	route: PublicRouteId;
	sectionId?: string;
	matchPrefix?: string;
}

/**
 * Single source of truth for the top navigation bar across all public pages.
 * Consistent order, labels, and items on `/`, `/kalkulator`, `/blog`, `/blog/[slug]`,
 * `/tentang`, `/privacy`, and `/terms`.
 */
export const PUBLIC_PRIMARY_NAV: readonly PublicNavItem[] = [
	{ id: 'home', label: 'Beranda', route: '/' },
	{ id: 'features', label: 'Fitur', route: '/', sectionId: 'fitur' },
	{ id: 'how-it-works', label: 'Cara Kerja', route: '/', sectionId: 'cara-kerja' },
	{ id: 'calculator', label: 'Kalkulator', route: '/kalkulator', matchPrefix: '/kalkulator' },
	{ id: 'blog', label: 'Blog', route: '/blog', matchPrefix: '/blog' },
	{ id: 'about', label: 'Tentang', route: '/tentang', matchPrefix: '/tentang' }
];

/**
 * Unified footer navigation links shared across all public pages.
 * Uses the exact same labels as PUBLIC_PRIMARY_NAV plus FAQ anchor.
 */
export const PUBLIC_FOOTER_NAV: readonly PublicNavItem[] = [
	...PUBLIC_PRIMARY_NAV,
	{ id: 'faq', label: 'Tanya Jawab', route: '/', sectionId: 'faq' }
];

export const PUBLIC_LEGAL_LINKS: readonly PublicNavItem[] = [
	{ id: 'privacy', label: 'Kebijakan Privasi', route: '/privacy', matchPrefix: '/privacy' },
	{ id: 'terms', label: 'Syarat & Ketentuan', route: '/terms', matchPrefix: '/terms' }
];

export const PUBLIC_ACCOUNT_LINKS: readonly PublicNavItem[] = [
	{ id: 'login', label: 'Masuk', route: '/auth/login' },
	{ id: 'register', label: 'Mulai Gratis', route: '/auth/register' }
];

export const LANDING_SECTION_IDS = PUBLIC_PRIMARY_NAV.map((item) => item.sectionId).filter(
	(id): id is string => Boolean(id)
);

/**
 * Normalizes a pathname by trimming trailing slashes (except root `/`).
 */
export function normalizePublicPath(pathname: string): string {
	const withoutTrailing = pathname.replace(/\/+$/, '');
	return withoutTrailing === '' ? '/' : withoutTrailing;
}

/**
 * Resolves a public nav item's href safely using SvelteKit `resolve()`.
 * - On `/`, section links return `#<sectionId>` for direct in-page navigation.
 * - On other public pages, section links return `<resolved '/'>#<sectionId>`.
 */
export function resolvePublicHref(item: PublicNavItem, currentPath: string): string {
	const isLanding = normalizePublicPath(currentPath) === '/';
	if (item.sectionId) {
		if (isLanding) {
			return `#${item.sectionId}`;
		}
		return `${resolve('/')}` + `#${item.sectionId}`;
	}
	return resolve(item.route);
}

/**
 * Returns the appropriate `aria-current` value for a public navigation item.
 * - `'page'` for the currently active route (including `/` when no section is highlighted).
 * - `'true'` for an in-page section currently highlighted by scrollspy on `/`.
 * - `undefined` when inactive.
 */
export function getPublicNavAriaCurrent(
	item: PublicNavItem,
	currentPath: string,
	activeSectionId: string | null = null
): 'page' | 'true' | undefined {
	const normalized = normalizePublicPath(currentPath);

	if (item.sectionId) {
		if (normalized === '/' && activeSectionId === item.sectionId) {
			return 'true';
		}
		return undefined;
	}

	if (item.route === '/') {
		if (normalized === '/' && !activeSectionId) {
			return 'page';
		}
		return undefined;
	}

	const prefix = item.matchPrefix ?? item.route;
	if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
		return 'page';
	}
	return undefined;
}

export function isPublicNavActive(
	item: PublicNavItem,
	currentPath: string,
	activeSectionId: string | null = null
): boolean {
	return getPublicNavAriaCurrent(item, currentPath, activeSectionId) !== undefined;
}
