import type { InAppNotificationType } from '../server/db/schema.js';

export type { InAppNotificationType };

export type ToastVariant = 'success' | 'milestone' | 'warning' | 'error' | 'info';

export interface FlashToastPayload {
	titleKey: string;
	descriptionKey?: string;
	params?: Record<string, string | number>;
	variant: ToastVariant;
	celebrate?: boolean;
	actionUrl?: string;
	actionLabelKey?: string;
}

export interface InAppNotificationDTO {
	id: string;
	type: InAppNotificationType;
	data: Record<string, string | number | boolean>;
	actionUrl: string | null;
	readAt: string | null;
	createdAt: string;
}
