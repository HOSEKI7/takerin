import type { ToastVariant } from './types.js';

export type NotificationTone = 'warning' | 'danger' | 'milestone' | 'info' | 'neutral';

export const NOTIFICATION_BADGE_STYLES: Record<NotificationTone, string> = {
	neutral: 'bg-linen-mist text-forest-ink dark:bg-spruce dark:text-lime-voltage',
	milestone: 'bg-lime-voltage text-forest-ink dark:bg-lime-voltage dark:text-forest-ink',
	warning: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
	danger: 'bg-alarm-red/12 text-alarm-red dark:bg-alarm-red/20 dark:text-red-300',
	info: 'bg-signal-blue/10 text-signal-blue dark:bg-signal-blue/35 dark:text-sky-300'
};

export const TOAST_VARIANT_TO_TONE: Record<ToastVariant, NotificationTone> = {
	success: 'neutral',
	milestone: 'milestone',
	warning: 'warning',
	error: 'danger',
	info: 'info'
};
