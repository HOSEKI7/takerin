<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { invalidate } from '$app/navigation';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { lockScroll, unlockScroll } from '#lib/scroll-lock.js';
	import { navigateToNotificationUrl } from '#lib/notifications/navigation.js';
	import { NOTIFICATION_BADGE_STYLES } from '#lib/notifications/styles.js';
	import {
		formatInAppNotification,
		formatNotificationTime,
		type NotificationIconKind
	} from '#lib/notifications/format.js';
	import type { InAppNotificationDTO } from '#lib/notifications/types.js';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Alert02Icon,
		ArrowRight01Icon,
		BellDotIcon,
		Calendar01Icon,
		Cancel01Icon,
		Notification02Icon,
		PiggyBankIcon,
		SparklesIcon,
		TickDouble02Icon
	} from '@hugeicons/core-free-icons';

	interface Props {
		notifications?: InAppNotificationDTO[];
		unreadCount?: number;
		placement?: 'desktop' | 'mobile';
	}

	let { notifications = [], unreadCount = 0, placement = 'desktop' }: Props = $props();

	let isOpen = $state(false);
	let isBusy = $state(false);
	let containerEl = $state<HTMLElement | null>(null);
	let effectiveItems = $derived(notifications.map((item) => ({ ...item })));
	let effectiveUnreadCount = $derived(unreadCount);

	// Lock background scroll only when mobile bottom sheet is open
	$effect(() => {
		if (isOpen && placement === 'mobile') {
			lockScroll();
			return () => {
				unlockScroll();
			};
		}
	});

	/**
	 * Teleports the mobile bottom sheet to document.body so it escapes any ancestor
	 * containing blocks (such as MobileNav's sticky header with backdrop-blur-md).
	 */
	function portalToBody(node: HTMLElement) {
		if (typeof document === 'undefined') return;
		document.body.appendChild(node);
		return () => {
			node.remove();
		};
	}

	const ICON_MAP: Record<NotificationIconKind, typeof Notification02Icon> = {
		alert: Alert02Icon,
		piggy: PiggyBankIcon,
		sparkles: SparklesIcon,
		calendar: Calendar01Icon,
		bell: Notification02Icon
	};

	function togglePanel() {
		isOpen = !isOpen;
	}

	function closePanel() {
		isOpen = false;
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && isOpen) {
			closePanel();
		}
	}

	function handleWindowPointerDown(event: PointerEvent) {
		if (!isOpen || placement !== 'desktop') return;
		const target = event.target as Node | null;
		if (containerEl && target && !containerEl.contains(target)) {
			closePanel();
		}
	}

	async function markRead(id: string) {
		const target = effectiveItems.find((item) => item.id === id);
		if (!target || target.readAt) return;

		const prevItems = effectiveItems;
		const prevCount = effectiveUnreadCount;
		const nowIso = new Date().toISOString();
		effectiveItems = effectiveItems.map((item) =>
			item.id === id ? { ...item, readAt: nowIso } : item
		);
		effectiveUnreadCount = Math.max(0, effectiveUnreadCount - 1);

		try {
			const res = await fetch('/api/notifications/in-app/read', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id })
			});
			if (!res.ok) {
				throw new Error(`HTTP ${res.status}`);
			}
			await invalidate('app:notifications');
		} catch {
			effectiveItems = prevItems;
			effectiveUnreadCount = prevCount;
		}
	}

	async function markAllRead() {
		if (isBusy || effectiveUnreadCount === 0) return;
		isBusy = true;
		const prevItems = effectiveItems;
		const prevCount = effectiveUnreadCount;
		const nowIso = new Date().toISOString();
		effectiveItems = effectiveItems.map((item) =>
			item.readAt ? item : { ...item, readAt: nowIso }
		);
		effectiveUnreadCount = 0;

		try {
			const res = await fetch('/api/notifications/in-app/read', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ all: true })
			});
			if (!res.ok) {
				throw new Error(`HTTP ${res.status}`);
			}
			await invalidate('app:notifications');
		} catch {
			effectiveItems = prevItems;
			effectiveUnreadCount = prevCount;
		} finally {
			isBusy = false;
		}
	}

	async function handleItemClick(item: InAppNotificationDTO) {
		if (!item.readAt) {
			await markRead(item.id);
		}
		closePanel();
		if (item.actionUrl) {
			await navigateToNotificationUrl(item.actionUrl);
		}
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} onpointerdown={handleWindowPointerDown} />

{#snippet panelBody()}
	<!-- Header -->
	<div
		class="flex items-center justify-between border-b border-fog px-4 py-3.5 dark:border-dark-border"
	>
		<div class="flex items-center gap-2">
			<h2 class="text-sm font-bold text-charcoal dark:text-paper">
				{t('notifications.center.title')}
			</h2>
			{#if effectiveUnreadCount > 0}
				<span
					class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-lime-voltage px-1.5 text-xs font-extrabold text-forest-ink"
				>
					{effectiveUnreadCount > 9 ? '9+' : effectiveUnreadCount}
				</span>
			{/if}
		</div>

		<div class="flex items-center gap-1.5">
			{#if effectiveUnreadCount > 0}
				<button
					type="button"
					onclick={markAllRead}
					disabled={isBusy}
					class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-forest-ink transition hover:bg-linen-mist/70 focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none disabled:opacity-50 dark:text-lime-voltage dark:hover:bg-dark-border"
				>
					<HugeiconsIcon icon={TickDouble02Icon} size={14} />
					<span>{t('notifications.center.markAllRead')}</span>
				</button>
			{/if}

			{#if placement === 'mobile'}
				<button
					type="button"
					onclick={closePanel}
					aria-label={t('notifications.center.closeAria')}
					class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate transition hover:bg-fog hover:text-charcoal dark:text-pebble dark:hover:bg-dark-border dark:hover:text-paper"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={16} />
				</button>
			{/if}
		</div>
	</div>

	<!-- List / Empty State -->
	<div class="max-h-[60vh] overflow-y-auto overscroll-contain p-2 sm:max-h-[400px]">
		{#if effectiveItems.length === 0}
			<div class="px-4 py-8 text-center">
				<div
					class="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-linen-mist text-forest-ink dark:bg-spruce dark:text-lime-voltage"
				>
					<HugeiconsIcon icon={Notification02Icon} size={20} />
				</div>
				<p class="text-sm font-bold text-charcoal dark:text-paper">
					{t('notifications.center.emptyTitle')}
				</p>
				<p class="mx-auto mt-1 max-w-[260px] text-xs leading-relaxed text-slate dark:text-pebble">
					{t('notifications.center.emptyDesc')}
				</p>
			</div>
		{:else}
			<ul class="space-y-1">
				{#each effectiveItems as item (item.id)}
					{@const formatted = formatInAppNotification(item)}
					{@const isUnread = !item.readAt}
					<li>
						<button
							type="button"
							onclick={() => handleItemClick(item)}
							class="group flex w-full cursor-pointer items-start gap-3 rounded-[10px] p-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:focus-visible:ring-lime-voltage {isUnread
								? 'bg-linen-mist/45 hover:bg-linen-mist/70 dark:bg-dark-surface/80 dark:hover:bg-dark-border/60'
								: 'hover:bg-fog/60 dark:hover:bg-dark-surface/50'}"
						>
							<div
								class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full {NOTIFICATION_BADGE_STYLES[
									formatted.tone
								]}"
							>
								<HugeiconsIcon icon={ICON_MAP[formatted.iconKind]} size={16} />
							</div>

							<div class="min-w-0 flex-1">
								<div class="flex items-start justify-between gap-2">
									<p class="text-xs leading-snug font-bold text-charcoal dark:text-paper">
										{formatted.title}
									</p>
									{#if isUnread}
										<span
											aria-label={t('notifications.center.unreadBadgeAria')}
											class="mt-1 h-2 w-2 shrink-0 rounded-full bg-forest-ink dark:bg-lime-voltage"
										></span>
									{/if}
								</div>
								<p class="mt-0.5 text-xs leading-relaxed text-slate dark:text-pebble">
									{formatted.description}
								</p>
								<div class="mt-1.5 flex items-center justify-between gap-2">
									<span class="text-xs font-medium text-slate dark:text-pebble">
										{formatNotificationTime(item.createdAt, getLocale())}
									</span>
									{#if item.actionUrl}
										<span
											class="inline-flex items-center gap-0.5 text-xs font-bold text-forest-ink group-hover:underline dark:text-lime-voltage"
										>
											<span>{formatted.actionLabel}</span>
											<HugeiconsIcon icon={ArrowRight01Icon} size={12} />
										</span>
									{/if}
								</div>
							</div>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/snippet}

<div bind:this={containerEl} class="relative inline-flex items-center">
	<button
		type="button"
		onclick={togglePanel}
		aria-label={t('notifications.center.bellAria', { count: effectiveUnreadCount })}
		aria-expanded={isOpen}
		aria-haspopup="dialog"
		data-testid="notification-bell-button"
		class="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-charcoal transition-colors hover:bg-fog focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none active:scale-95 dark:text-linen-mist dark:hover:bg-dark-card dark:focus-visible:ring-lime-voltage"
	>
		<HugeiconsIcon icon={effectiveUnreadCount > 0 ? BellDotIcon : Notification02Icon} size={20} />
		{#if effectiveUnreadCount > 0}
			<span
				data-testid="notification-unread-badge"
				class="bell-badge-pop absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-lime-voltage px-1 text-xs leading-none font-extrabold text-forest-ink ring-2 ring-paper dark:ring-dark-card"
			>
				{effectiveUnreadCount > 9 ? '9+' : effectiveUnreadCount}
			</span>
		{/if}
	</button>

	{#if isOpen}
		{#if placement === 'desktop'}
			<div
				role="dialog"
				aria-modal="false"
				aria-label={t('notifications.center.title')}
				transition:fly={{ y: -8, duration: 180 }}
				data-testid="notification-center-popover"
				class="absolute top-full right-0 z-50 mt-2 w-[380px] overflow-hidden rounded-[10px] border border-fog bg-paper shadow-xl dark:border-dark-border dark:bg-dark-card"
			>
				{@render panelBody()}
			</div>
		{:else}
			<div {@attach portalToBody} class="fixed inset-0 z-50 lg:hidden">
				<button
					type="button"
					transition:fade={{ duration: 180 }}
					onclick={closePanel}
					aria-label={t('notifications.center.closeAria')}
					tabindex="-1"
					class="fixed inset-0 h-full w-full cursor-default border-none bg-charcoal/50 backdrop-blur-xs"
				></button>

				<div
					role="dialog"
					aria-modal="true"
					aria-label={t('notifications.center.title')}
					transition:fly={{ y: 240, duration: 220 }}
					data-testid="notification-center-sheet"
					class="fixed inset-x-0 bottom-0 z-10 overflow-hidden rounded-t-3xl border-t border-fog bg-paper pb-[env(safe-area-inset-bottom,0px)] shadow-xl dark:border-dark-border dark:bg-dark-card"
				>
					<div class="flex justify-center pt-2.5 pb-1" aria-hidden="true">
						<div class="h-1 w-10 rounded-full bg-fog dark:bg-dark-border"></div>
					</div>
					{@render panelBody()}
				</div>
			</div>
		{/if}
	{/if}
</div>

<style>
	.bell-badge-pop {
		animation: bell-pop 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes bell-pop {
		0% {
			transform: scale(0.5);
		}
		70% {
			transform: scale(1.15);
		}
		100% {
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bell-badge-pop {
			animation: none;
		}
	}
</style>
