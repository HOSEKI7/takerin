<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { navigateToNotificationUrl } from '#lib/notifications/navigation.js';
	import { NOTIFICATION_BADGE_STYLES, TOAST_VARIANT_TO_TONE } from '#lib/notifications/styles.js';
	import type { ToastVariant } from '#lib/notifications/types.js';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Alert02Icon,
		AlertCircleIcon,
		ArrowRight01Icon,
		Cancel01Icon,
		CheckmarkCircle02Icon,
		Notification02Icon,
		SparklesIcon
	} from '@hugeicons/core-free-icons';

	interface Props {
		title: string;
		description?: string;
		variant?: ToastVariant;
		celebrate?: boolean;
		duration?: number;
		actionLabel?: string;
		actionUrl?: string;
		closeToast?: () => void;
	}

	let {
		title,
		description,
		variant = 'success',
		celebrate = false,
		duration = 4200,
		actionLabel,
		actionUrl,
		closeToast
	}: Props = $props();

	const VARIANT_META: Record<
		ToastVariant,
		{
			card: string;
			bar: string;
			icon: typeof CheckmarkCircle02Icon;
		}
	> = {
		success: {
			card: 'border-fog bg-paper text-obsidian dark:border-dark-border dark:bg-dark-card dark:text-paper',
			bar: 'bg-forest-ink dark:bg-lime-voltage',
			icon: CheckmarkCircle02Icon
		},
		milestone: {
			card: 'border-lime-voltage/60 bg-paper text-obsidian dark:border-lime-voltage/40 dark:bg-dark-card dark:text-paper',
			bar: 'bg-lime-voltage',
			icon: SparklesIcon
		},
		warning: {
			card: 'border-amber-300/70 bg-paper text-obsidian dark:border-amber-500/40 dark:bg-dark-card dark:text-paper',
			bar: 'bg-amber-500',
			icon: Alert02Icon
		},
		error: {
			card: 'border-alarm-red/40 bg-paper text-obsidian dark:border-alarm-red/50 dark:bg-dark-card dark:text-paper',
			bar: 'bg-alarm-red',
			icon: AlertCircleIcon
		},
		info: {
			card: 'border-signal-blue/25 bg-paper text-obsidian dark:border-sky-400/30 dark:bg-dark-card dark:text-paper',
			bar: 'bg-signal-blue dark:bg-sky-400',
			icon: Notification02Icon
		}
	};

	const meta = $derived(VARIANT_META[variant] ?? VARIANT_META.success);
	const badgeClass = $derived(
		NOTIFICATION_BADGE_STYLES[TOAST_VARIANT_TO_TONE[variant] ?? 'neutral']
	);

	function handleActionClick() {
		closeToast?.();
		if (actionUrl) {
			void navigateToNotificationUrl(actionUrl);
		}
	}
</script>

<div
	role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
	data-testid="takerin-toast-card"
	data-variant={variant}
	class={[
		'takerin-toast-card group relative w-full overflow-hidden rounded-[10px] border p-3.5 shadow-xl transition-transform duration-200 hover:-translate-y-0.5 sm:w-[372px]',
		meta.card
	]}
>
	{#if variant === 'milestone'}
		<div
			aria-hidden="true"
			class="takerin-milestone-shimmer pointer-events-none absolute inset-0"
		></div>
	{/if}

	<div class="relative flex items-start gap-3">
		<div
			class={[
				'takerin-toast-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
				badgeClass,
				{
					'ring-4 ring-lime-voltage/25': variant === 'milestone',
					'takerin-toast-celebrate': celebrate
				}
			]}
		>
			<HugeiconsIcon icon={meta.icon} size={18} />
		</div>

		<div class="min-w-0 flex-1 pt-0.5">
			<p class="text-sm leading-snug font-bold tracking-tight text-obsidian dark:text-paper">
				{title}
			</p>
			{#if description}
				<p class="mt-0.5 text-xs leading-relaxed text-slate dark:text-pebble">
					{description}
				</p>
			{/if}

			{#if actionLabel && actionUrl}
				<button
					type="button"
					onclick={handleActionClick}
					class="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-full bg-forest-ink px-3 py-1 text-xs font-bold text-lime-voltage transition hover:bg-spruce focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:bg-lime-voltage dark:text-forest-ink dark:hover:brightness-95"
				>
					<span>{actionLabel}</span>
					<HugeiconsIcon icon={ArrowRight01Icon} size={12} />
				</button>
			{/if}
		</div>

		{#if closeToast}
			<button
				type="button"
				onclick={() => closeToast?.()}
				aria-label={t('notifications.toast.closeAria')}
				class="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate transition-colors hover:bg-fog hover:text-obsidian focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-pebble dark:hover:bg-dark-border dark:hover:text-paper dark:focus-visible:ring-lime-voltage"
			>
				<HugeiconsIcon icon={Cancel01Icon} size={14} />
			</button>
		{/if}
	</div>

	<div
		aria-hidden="true"
		class="takerin-toast-progress absolute right-0 bottom-0 left-0 h-[3px] origin-left {meta.bar}"
		style:--toast-duration="{duration}ms"
	></div>
</div>

<style>
	.takerin-toast-icon {
		animation: takerin-pop 380ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.takerin-toast-celebrate {
		animation: takerin-celebrate 580ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.takerin-milestone-shimmer {
		background: linear-gradient(
			110deg,
			transparent 25%,
			rgba(159, 232, 112, 0.16) 45%,
			transparent 65%
		);
		transform: translateX(-100%);
		animation: takerin-shimmer 1.1s ease-out 150ms forwards;
	}

	.takerin-toast-progress {
		animation: takerin-countdown var(--toast-duration, 4200ms) linear forwards;
	}

	.takerin-toast-card:hover .takerin-toast-progress {
		animation-play-state: paused;
	}

	@keyframes takerin-pop {
		0% {
			opacity: 0;
			transform: scale(0.72) rotate(-8deg);
		}
		65% {
			opacity: 1;
			transform: scale(1.08) rotate(2deg);
		}
		100% {
			opacity: 1;
			transform: scale(1) rotate(0deg);
		}
	}

	@keyframes takerin-celebrate {
		0% {
			opacity: 0;
			transform: scale(0.65) rotate(-14deg);
		}
		55% {
			opacity: 1;
			transform: scale(1.16) rotate(6deg);
		}
		100% {
			opacity: 1;
			transform: scale(1) rotate(0deg);
		}
	}

	@keyframes takerin-shimmer {
		to {
			transform: translateX(100%);
		}
	}

	@keyframes takerin-countdown {
		from {
			transform: scaleX(1);
		}
		to {
			transform: scaleX(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.takerin-toast-icon,
		.takerin-toast-celebrate,
		.takerin-milestone-shimmer {
			animation: none;
		}
		.takerin-milestone-shimmer {
			display: none;
		}
		.takerin-toast-progress {
			animation: none;
			opacity: 0.35;
		}
	}
</style>
