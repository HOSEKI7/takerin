<script lang="ts">
	import { onMount } from 'svelte';
	import { Toaster, type ToasterProps } from 'svelte-sonner';
	import { t } from '#lib/i18n/index.js';

	let isMobileViewport = $state(false);
	let currentTheme = $state<ToasterProps['theme']>('light');

	onMount(() => {
		const mq = window.matchMedia('(max-width: 1023px)');
		const updateViewport = () => {
			isMobileViewport = mq.matches;
		};
		updateViewport();
		mq.addEventListener('change', updateViewport);

		const syncTheme = () => {
			currentTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
		};
		syncTheme();

		const observer = new MutationObserver(syncTheme);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['class']
		});

		return () => {
			mq.removeEventListener('change', updateViewport);
			observer.disconnect();
		};
	});
</script>

<Toaster
	position={isMobileViewport ? 'top-center' : 'bottom-right'}
	theme={currentTheme}
	visibleToasts={4}
	gap={10}
	offset={{ bottom: '24px', right: '24px' }}
	mobileOffset={{
		top: 'calc(env(safe-area-inset-top, 0px) + 56px)',
		left: '12px',
		right: '12px'
	}}
	containerAriaLabel={t('notifications.toast.containerAria')}
	toastOptions={{
		class: 'w-full sm:w-[372px] !bg-transparent !border-0 !shadow-none !p-0'
	}}
/>
