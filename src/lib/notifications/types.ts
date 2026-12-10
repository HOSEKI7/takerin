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

export type BudgetAlertThresholdOption = 0 | 75 | 80 | 90;

export interface NotificationPreferenceDTO {
	pushEnabled: boolean;
	dailyExpenseReminder: boolean;
	dailyReminderHour: number;
	paydayReminder: boolean;
	hMinusLockReminder: boolean;
	budgetAlertThreshold: BudgetAlertThresholdOption;
	savingsMilestoneEnabled: boolean;
	blogUpdatesEnabled: boolean;
	timezone: string;
}

export interface PushSubscriptionItemDTO {
	id: string;
	endpoint: string;
	deviceLabel: string;
	lastUsedAt: string | null;
	createdAt: string;
}
