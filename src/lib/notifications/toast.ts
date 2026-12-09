import { toast } from 'svelte-sonner';
import { t } from '#lib/i18n/index.js';
import type { FlashToastPayload, ToastVariant } from './types.js';
import TakerinToastCard from '#lib/components/notifications/TakerinToastCard.svelte';

export interface TakerinToastOptions {
	title: string;
	description?: string;
	variant?: ToastVariant;
	celebrate?: boolean;
	duration?: number;
	actionLabel?: string;
	actionUrl?: string;
}

const DEFAULT_DURATIONS: Record<ToastVariant, number> = {
	success: 4200,
	milestone: 5600,
	warning: 6200,
	error: 5400,
	info: 4400
};

/**
 * Triggers a tasteful Takerin-branded confetti celebration when reduced-motion is not active.
 */
export async function fireCelebrationConfetti(): Promise<void> {
	if (typeof window === 'undefined') return;
	if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

	try {
		const { default: confetti } = await import('canvas-confetti');
		const colors = ['#163300', '#9fe870', '#054d28', '#e2f6d5'];

		await confetti({
			particleCount: 55,
			spread: 68,
			startVelocity: 32,
			origin: { y: 0.72 },
			colors,
			disableForReducedMotion: true
		});
	} catch {
		// Silently skip celebration if canvas/confetti fails in headless or restricted contexts
	}
}

/**
 * Displays an animated floating Takerin toast card using svelte-sonner.
 */
export function showTakerinToast(options: TakerinToastOptions): string | number {
	const variant: ToastVariant = options.variant ?? 'success';
	const duration = options.duration ?? DEFAULT_DURATIONS[variant];

	if (options.celebrate) {
		void fireCelebrationConfetti();
	}

	return toast.custom(TakerinToastCard, {
		duration,
		componentProps: {
			title: options.title,
			description: options.description,
			variant,
			celebrate: Boolean(options.celebrate),
			duration,
			actionLabel: options.actionLabel,
			actionUrl: options.actionUrl
		}
	});
}

/**
 * Resolves a server-provided flash toast payload via i18n and displays it.
 */
export function showFlashToast(payload: FlashToastPayload): string | number {
	return showTakerinToast({
		title: t(payload.titleKey, payload.params),
		description: payload.descriptionKey ? t(payload.descriptionKey, payload.params) : undefined,
		variant: payload.variant,
		celebrate: Boolean(payload.celebrate),
		actionLabel: payload.actionLabelKey ? t(payload.actionLabelKey) : undefined,
		actionUrl: payload.actionUrl
	});
}

export function notifySuccess(title: string, description?: string): string | number {
	return showTakerinToast({ title, description, variant: 'success' });
}

export function notifyMilestone(
	title: string,
	description?: string,
	celebrate = true
): string | number {
	return showTakerinToast({ title, description, variant: 'milestone', celebrate });
}

export function notifyWarning(
	title: string,
	description?: string,
	action?: { label: string; url: string }
): string | number {
	return showTakerinToast({
		title,
		description,
		variant: 'warning',
		actionLabel: action?.label,
		actionUrl: action?.url
	});
}

export function notifyError(title: string, description?: string): string | number {
	return showTakerinToast({ title, description, variant: 'error' });
}
