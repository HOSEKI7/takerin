<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BrandLogo from './BrandLogo.svelte';
	import ThemeToggle from './ThemeToggle.svelte';
	import {
		PUBLIC_PRIMARY_NAV,
		LANDING_SECTION_IDS,
		normalizePublicPath,
		resolvePublicHref,
		getPublicNavAriaCurrent,
		type PublicNavItem
	} from '../navigation/public.js';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Menu01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';

	interface Props {
		class?: string;
		currentPath?: string;
		mobileMenuOpen?: boolean;
	}

	let {
		class: className = '',
		currentPath: propCurrentPath,
		mobileMenuOpen = $bindable(false)
	}: Props = $props();

	let menuButtonEl = $state<HTMLButtonElement | undefined>(undefined);
	let activeSectionId = $state<string | null>(null);

	const currentPath = $derived(
		normalizePublicPath(
			propCurrentPath ?? (typeof page !== 'undefined' && page?.url ? page.url.pathname : '/')
		)
	);
	const isLandingPage = $derived(currentPath === '/');

	const navLinkBaseClass =
		'inline-flex items-center rounded-full whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:ring-offset-2 focus-visible:outline-none dark:focus-visible:ring-lime-voltage dark:focus-visible:ring-offset-dark-surface';

	const secondaryCtaClass =
		'inline-flex items-center justify-center rounded-full border border-forest-ink bg-paper px-4 py-2 text-sm font-semibold whitespace-nowrap text-forest-ink transition hover:bg-fog focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none dark:border-dark-border dark:bg-dark-surface dark:text-linen-mist dark:hover:bg-dark-card dark:focus-visible:ring-lime-voltage dark:focus-visible:ring-offset-dark-surface';

	const primaryCtaClass =
		'inline-flex items-center justify-center rounded-full bg-lime-voltage px-4 py-2 text-sm font-semibold whitespace-nowrap text-forest-ink shadow-xs transition hover:brightness-95 active:brightness-90 focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none dark:focus-visible:ring-lime-voltage dark:focus-visible:ring-offset-dark-surface';

	function closeMobileMenu() {
		mobileMenuOpen = false;
	}

	function toggleMobileMenu() {
		mobileMenuOpen = !mobileMenuOpen;
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && mobileMenuOpen) {
			mobileMenuOpen = false;
			menuButtonEl?.focus();
		}
	}

	function handleWindowResize() {
		if (mobileMenuOpen && window.matchMedia('(min-width: 1024px)').matches) {
			mobileMenuOpen = false;
		}
	}

	function prefersReducedMotion(): boolean {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	function handleNavClick(event: MouseEvent, item: PublicNavItem) {
		closeMobileMenu();

		if (
			!isLandingPage ||
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}

		const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';

		if (item.sectionId) {
			const target = document.getElementById(item.sectionId);
			if (target) {
				event.preventDefault();
				activeSectionId = item.sectionId;
				target.scrollIntoView({ behavior, block: 'start' });
				// eslint-disable-next-line svelte/no-navigation-without-resolve
				void goto(`${resolve('/')}#${item.sectionId}`, { shallow: true, replace: true });
				target.focus({ preventScroll: true });
			}
			return;
		}

		if (item.route === '/') {
			event.preventDefault();
			activeSectionId = null;
			window.scrollTo({ top: 0, behavior });
			if (window.location.hash) {
				void goto(resolve('/'), { shallow: true, replace: true });
			}
		}
	}

	afterNavigate(() => {
		mobileMenuOpen = false;
	});

	$effect(() => {
		if (!isLandingPage) {
			activeSectionId = null;
			return;
		}

		const sectionElements = LANDING_SECTION_IDS.map((id) => document.getElementById(id)).filter(
			(el): el is HTMLElement => el !== null
		);

		if (sectionElements.length === 0) {
			activeSectionId = null;
			return;
		}

		const syncActiveSection = () => {
			if (window.scrollY < 160) {
				activeSectionId = null;
				return;
			}
			const probeY = Math.min(240, window.innerHeight * 0.35);
			let matched: string | null = null;
			for (const el of sectionElements) {
				const rect = el.getBoundingClientRect();
				if (rect.top <= probeY && rect.bottom > probeY) {
					matched = el.id;
					break;
				}
			}
			activeSectionId = matched;
		};

		const observer = new IntersectionObserver(syncActiveSection, {
			rootMargin: '-12% 0px -55% 0px',
			threshold: [0, 0.25, 0.5]
		});

		for (const el of sectionElements) {
			observer.observe(el);
		}
		// Observe surrounding sections so leaving tracked sections resets activeSectionId
		for (const boundaryId of ['masalah', 'faq']) {
			const boundaryEl = document.getElementById(boundaryId);
			if (boundaryEl) observer.observe(boundaryEl);
		}

		const handleHashChange = () => {
			const hashId = window.location.hash.replace(/^#/, '');
			activeSectionId = LANDING_SECTION_IDS.includes(hashId) ? hashId : null;
		};

		syncActiveSection();
		window.addEventListener('hashchange', handleHashChange);
		window.addEventListener('scroll', syncActiveSection, { passive: true });

		return () => {
			observer.disconnect();
			window.removeEventListener('hashchange', handleHashChange);
			window.removeEventListener('scroll', syncActiveSection);
		};
	});
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -->

<svelte:window onkeydown={handleWindowKeydown} onresize={handleWindowResize} />

<header
	class="sticky top-0 z-50 h-16 border-b border-fog bg-paper/92 backdrop-blur-md transition-colors motion-reduce:transition-none dark:border-dark-border dark:bg-dark-surface/92 {className}"
>
	<div class="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
		<div class="flex min-w-0 items-center gap-6 xl:gap-8">
			<BrandLogo href="/" size="md" class="shrink-0" />

			<!-- Desktop Primary Navigation (consistent across all public routes) -->
			<nav class="hidden lg:flex" aria-label="Navigasi Utama">
				<ul class="flex items-center gap-1">
					{#each PUBLIC_PRIMARY_NAV as item (item.id)}
						{@const href = resolvePublicHref(item, currentPath)}
						{@const ariaCurrent = getPublicNavAriaCurrent(item, currentPath, activeSectionId)}
						<li>
							<a
								{href}
								onclick={(event) => handleNavClick(event, item)}
								aria-current={ariaCurrent}
								class="{navLinkBaseClass} px-3.5 py-1.5 text-sm {ariaCurrent
									? 'bg-linen-mist font-semibold text-forest-ink dark:bg-dark-card dark:text-lime-voltage'
									: 'font-medium text-charcoal hover:bg-fog/70 hover:text-forest-ink dark:text-fog dark:hover:bg-dark-card/70 dark:hover:text-lime-voltage'}"
							>
								{item.label}
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		</div>

		<!-- Desktop Action Cluster -->
		<div class="hidden shrink-0 items-center gap-2.5 lg:flex">
			<ThemeToggle />
			<a href={resolve('/auth/login')} class={secondaryCtaClass}>Masuk</a>
			<a href={resolve('/auth/register')} class={primaryCtaClass}>Mulai Gratis</a>
		</div>

		<!-- Tablet & Mobile Controls -->
		<div class="flex shrink-0 items-center gap-2 lg:hidden">
			<ThemeToggle />
			<button
				bind:this={menuButtonEl}
				type="button"
				onclick={toggleMobileMenu}
				class="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-fog bg-paper text-forest-ink transition-colors hover:bg-fog focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none dark:border-dark-border dark:bg-dark-surface dark:text-fog dark:hover:bg-dark-card dark:focus-visible:ring-lime-voltage dark:focus-visible:ring-offset-dark-surface"
				aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'}
				aria-expanded={mobileMenuOpen}
				aria-controls="public-mobile-menu"
			>
				{#if mobileMenuOpen}
					<HugeiconsIcon icon={Cancel01Icon} size={20} aria-hidden="true" />
				{:else}
					<HugeiconsIcon icon={Menu01Icon} size={20} aria-hidden="true" />
				{/if}
			</button>
		</div>
	</div>
</header>

<!-- Tablet & Mobile Navigation Panel + Backdrop (outside header so backdrop-filter doesn't trap fixed positioning) -->
{#if mobileMenuOpen}
	<button
		type="button"
		tabindex="-1"
		aria-hidden="true"
		onclick={closeMobileMenu}
		class="fixed inset-x-0 top-16 bottom-0 z-40 cursor-default bg-obsidian/30 lg:hidden dark:bg-obsidian/60"
	></button>

	<div
		id="public-mobile-menu"
		class="fixed inset-x-0 top-16 z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-fog bg-paper px-4 py-4 shadow-lg lg:hidden dark:border-dark-border dark:bg-dark-surface"
	>
		<nav aria-label="Navigasi Mobile" class="mx-auto max-w-6xl">
			<ul class="flex flex-col gap-1">
				{#each PUBLIC_PRIMARY_NAV as item (item.id)}
					{@const href = resolvePublicHref(item, currentPath)}
					{@const ariaCurrent = getPublicNavAriaCurrent(item, currentPath, activeSectionId)}
					<li>
						<a
							{href}
							onclick={(event) => handleNavClick(event, item)}
							aria-current={ariaCurrent}
							class="{navLinkBaseClass} min-h-11 w-full px-4 py-2.5 text-sm {ariaCurrent
								? 'bg-linen-mist font-semibold text-forest-ink dark:bg-dark-card dark:text-lime-voltage'
								: 'font-medium text-charcoal hover:bg-fog/70 hover:text-forest-ink dark:text-fog dark:hover:bg-dark-card/70 dark:hover:text-lime-voltage'}"
						>
							{item.label}
						</a>
					</li>
				{/each}
			</ul>

			<div class="mt-3 flex flex-col gap-2.5 border-t border-fog pt-3 dark:border-dark-border">
				<a
					href={resolve('/auth/login')}
					onclick={closeMobileMenu}
					class="{secondaryCtaClass} min-h-11 w-full"
				>
					Masuk
				</a>
				<a
					href={resolve('/auth/register')}
					onclick={closeMobileMenu}
					class="{primaryCtaClass} min-h-11 w-full"
				>
					Mulai Gratis
				</a>
			</div>
		</nav>
	</div>
{/if}
