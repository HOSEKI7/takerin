<script lang="ts">
	import './layout.css';
	import type { LayoutProps } from './$types.js';
	import { initI18n, setLocale } from '#lib/i18n/index.js';
	import PwaInstallPrompt from '#lib/components/PwaInstallPrompt.svelte';
	import NavigationProgressBar from '#lib/components/NavigationProgressBar.svelte';
	import TakerinToaster from '#lib/components/notifications/TakerinToaster.svelte';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';

	let { data, children }: LayoutProps = $props();

	// Initialize i18n
	initI18n(untrack(() => data.language));

	const INDONESIAN_PUBLIC_PREFIXES = ['/blog', '/kalkulator', '/tentang', '/privacy', '/terms'];

	const isIndonesianOnlyPage = $derived(
		page.url.pathname === '/' ||
			INDONESIAN_PUBLIC_PREFIXES.some((prefix) => page.url.pathname.startsWith(prefix))
	);

	$effect(() => {
		if (data.language) {
			setLocale(data.language);
		}
	});

	$effect(() => {
		if (typeof document !== 'undefined') {
			document.documentElement.lang = isIndonesianOnlyPage ? 'id' : data.language || 'id';
		}
	});

	onMount(() => {
		const handleLangChange = (e: Event) => {
			const ce = e as CustomEvent<{ locale: string }>;
			if (ce.detail?.locale && typeof document !== 'undefined') {
				if (!isIndonesianOnlyPage) {
					document.documentElement.lang = ce.detail.locale;
				}
			}
		};
		window.addEventListener('takerin:langchange', handleLangChange);

		return () => {
			window.removeEventListener('takerin:langchange', handleLangChange);
		};
	});
</script>

<svelte:head>
	<meta property="og:site_name" content="Takerin" />
	<meta property="og:locale" content="id_ID" />
</svelte:head>

<NavigationProgressBar />
<TakerinToaster />

{@render children()}

<PwaInstallPrompt />
