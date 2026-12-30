<script lang="ts">
	import type { LayoutProps } from './$types.js';
	import DesktopSidebar from '#lib/components/DesktopSidebar.svelte';
	import MobileNav from '#lib/components/MobileNav.svelte';
	import ContentHeader from '#lib/components/ContentHeader.svelte';
	import IncomeConfirmationModal from '#lib/components/IncomeConfirmationModal.svelte';
	import PayDateConfirmationModal from '#lib/components/PayDateConfirmationModal.svelte';
	import ReviewFeedbackModal from '#lib/components/ReviewFeedbackModal.svelte';
	import { showFlashToast } from '#lib/notifications/toast.js';
	import type { FlashToastPayload } from '#lib/notifications/types.js';
	import { authClient } from '#lib/auth-client.js';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	let { data, children }: LayoutProps = $props();

	let isLoggingOut = $state(false);
	let isSidebarCollapsed = $state(false);

	const isNoIncome = $derived(data.activePeriod?.incomeMode === 'no_income');
	const showIncomeGate = $derived(
		Boolean(data.activePeriod && !isNoIncome && data.incomeConfirmedAt === null)
	);

	// Feedback auto-trigger gate & user-scoped session deferral (Issue #55)
	const feedbackStorageKey = $derived('takerin_feedback_deferred_' + (data.user?.id || 'default'));
	const isExpenseFormRoute = $derived(
		page.url.pathname.endsWith('/expenses/new') || page.url.pathname.includes('/edit')
	);
	const isPayDateExcludedRoute = $derived(
		isExpenseFormRoute || page.url.pathname.startsWith('/settings')
	);
	const showPayDateGate = $derived(
		Boolean(
			!showIncomeGate && !isPayDateExcludedRoute && !isNoIncome && data.payDateGate?.shouldPrompt
		)
	);
	const isBlockingGateActive = $derived(showIncomeGate || showPayDateGate);
	const hasReviewPromptParam = $derived(page.url.searchParams.get('reviewPrompt') === 'true');

	let isFeedbackModalOpen = $state(false);
	let hasDismissedThisSession = $state(false);
	let hasSubmittedFeedbackLocally = $state(false);
	let lastShownFlash: FlashToastPayload | null = null;

	$effect(() => {
		const flash = data.canUseNotifications ? data.flashToast : null;
		if (flash && flash !== lastShownFlash) {
			lastShownFlash = flash;
			showFlashToast(flash);
		}
	});

	$effect(() => {
		if (
			hasReviewPromptParam &&
			!isExpenseFormRoute &&
			!hasSubmittedFeedbackLocally &&
			!showIncomeGate &&
			!showPayDateGate &&
			!hasDismissedThisSession &&
			!isFeedbackModalOpen
		) {
			if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
				const isDeferred = sessionStorage.getItem(feedbackStorageKey) === 'true';
				if (!isDeferred) {
					isFeedbackModalOpen = true;
				}
				// Clean up reviewPrompt query param from URL so refresh does not re-trigger
				const cleanUrl = new URL(window.location.href);
				cleanUrl.searchParams.delete('reviewPrompt');
				window.history.replaceState(
					{},
					'',
					cleanUrl.pathname + (cleanUrl.search ? cleanUrl.search : '')
				);
			}
		}
	});

	function handleFeedbackModalClose() {
		isFeedbackModalOpen = false;
		hasDismissedThisSession = true;
	}

	function handleFeedbackSuccess() {
		hasSubmittedFeedbackLocally = true;
	}

	// Prevent client-side navigation bypass while a blocking confirmation gate is active
	beforeNavigate(({ cancel, type }) => {
		if (isBlockingGateActive && !isLoggingOut && (type === 'link' || type === 'popstate')) {
			cancel();
		}
	});

	async function handleLogout() {
		isLoggingOut = true;
		try {
			if (typeof sessionStorage !== 'undefined') {
				sessionStorage.removeItem(feedbackStorageKey);
			}
			await authClient.signOut();
			goto(resolve('/auth/login'));
		} catch (error) {
			console.error('Gagal logout:', error);
			isLoggingOut = false;
		}
	}
</script>

<div
	class="min-h-screen bg-paper font-sans text-charcoal transition-colors dark:bg-dark-surface dark:text-linen-mist"
>
	<!-- App Shell: rendered inert and non-interactive when a blocking confirmation gate is active -->
	<div
		inert={isBlockingGateActive ? true : undefined}
		class={isBlockingGateActive ? 'pointer-events-none select-none' : ''}
	>
		<!-- Desktop Sidebar Navigation (≥ 1024px) -->
		<DesktopSidebar
			user={data?.user}
			bind:isCollapsed={isSidebarCollapsed}
			{isLoggingOut}
			onLogout={handleLogout}
		/>

		<!-- Mobile & Tablet Navigation (< 1024px) -->
		<MobileNav
			user={data?.user}
			{isLoggingOut}
			onLogout={handleLogout}
			notifications={data.notifications}
			unreadNotificationCount={data.unreadNotificationCount}
			showNotificationBell={Boolean(data.canUseNotifications)}
		/>

		<!-- App Content Shell with responsive desktop left padding -->
		<div
			class="min-h-screen transition-[padding] duration-300 {isSidebarCollapsed
				? 'lg:pl-[72px]'
				: 'lg:pl-64'}"
		>
			<div class="app-content-shell flex min-h-screen flex-col">
				<!-- Minimalist Content Header with Dynamic Breadcrumbs (hidden on mobile < lg) -->
				<ContentHeader
					class="hidden lg:block"
					notifications={data.notifications}
					unreadNotificationCount={data.unreadNotificationCount}
					showNotificationBell={Boolean(data.canUseNotifications)}
				/>

				<div class="flex-1 pb-20 lg:pb-0">
					{@render children()}
				</div>
			</div>
		</div>
	</div>

	<!-- Blocking Income Confirmation Gate (Issue #48) -->
	<IncomeConfirmationModal
		isOpen={showIncomeGate}
		initialSources={data.incomeSources}
		actionUrl="/dashboard?/confirmIncome"
	/>

	<!-- Blocking H-3..H-1 Pay Date Confirmation Gate (ADR-0017) -->
	<PayDateConfirmationModal
		isOpen={showPayDateGate}
		gate={data.payDateGate ?? null}
		actionUrl="/dashboard?/confirmPayDate"
	/>

	<!-- Non-intrusive Automated & Global Review/Feedback Modal (Issue #55) -->
	<ReviewFeedbackModal
		bind:isOpen={isFeedbackModalOpen}
		showSessionDeferCheckbox={true}
		storageKey={feedbackStorageKey}
		actionUrl="/settings?/submitFeedback"
		onClose={handleFeedbackModalClose}
		onSuccess={handleFeedbackSuccess}
	/>
</div>
