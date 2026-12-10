import idDict from '#lib/i18n/id.json' with { type: 'json' };
import enDict from '#lib/i18n/en.json' with { type: 'json' };
import { t, type Locale } from '#lib/i18n/index.js';
import { formatDate, formatRupiah } from '#lib/validation/onboarding.js';
import type { NotificationTone } from './styles.js';
import type { InAppNotificationDTO, InAppNotificationType } from './types.js';

export type { NotificationTone };
export type NotificationIconKind = 'alert' | 'piggy' | 'sparkles' | 'calendar' | 'bell';

export interface FormattedNotification {
	title: string;
	description: string;
	tone: NotificationTone;
	iconKind: NotificationIconKind;
	actionLabel: string;
}

interface NotificationTemplateSpec {
	titleKey: string;
	descriptionKey: string;
	actionLabelKey: string;
	tone: NotificationTone;
	iconKind: NotificationIconKind;
	buildParams: (data: Record<string, string | number | boolean>) => Record<string, string | number>;
}

function strVal(value: unknown, fallback = ''): string {
	return typeof value === 'string'
		? value
		: value !== undefined && value !== null
			? String(value)
			: fallback;
}

function numVal(value: unknown, fallback = 0): number {
	const num = Number(value);
	return Number.isFinite(num) ? num : fallback;
}

const NOTIFICATION_TEMPLATES: Record<InAppNotificationType, NotificationTemplateSpec> = {
	budget_warning: {
		titleKey: 'notifications.center.items.budgetWarningTitle',
		descriptionKey: 'notifications.center.items.budgetWarningDesc',
		actionLabelKey: 'notifications.center.actions.viewCategories',
		tone: 'warning',
		iconKind: 'alert',
		buildParams: (data) => ({
			categoryName: strVal(data.categoryName),
			percentage: numVal(data.percentage),
			remaining: formatRupiah(numVal(data.remaining))
		})
	},
	budget_exceeded: {
		titleKey: 'notifications.center.items.budgetExceededTitle',
		descriptionKey: 'notifications.center.items.budgetExceededDesc',
		actionLabelKey: 'notifications.center.actions.reviewCategories',
		tone: 'danger',
		iconKind: 'alert',
		buildParams: (data) => ({
			categoryName: strVal(data.categoryName),
			percentage: numVal(data.percentage),
			overAmount: formatRupiah(numVal(data.overAmount))
		})
	},
	savings_progress: {
		titleKey: 'notifications.center.items.savingsProgressTitle',
		descriptionKey: 'notifications.center.items.savingsProgressDesc',
		actionLabelKey: 'notifications.center.actions.viewDashboard',
		tone: 'milestone',
		iconKind: 'piggy',
		buildParams: (data) => ({
			categoryName: strVal(data.categoryName),
			percentage: numVal(data.percentage),
			amount: formatRupiah(numVal(data.amount))
		})
	},
	savings_goal: {
		titleKey: 'notifications.center.items.savingsGoalTitle',
		descriptionKey: 'notifications.center.items.savingsGoalDesc',
		actionLabelKey: 'notifications.center.actions.viewDashboard',
		tone: 'milestone',
		iconKind: 'sparkles',
		buildParams: (data) => ({
			categoryName: strVal(data.categoryName),
			amount: formatRupiah(numVal(data.amount)),
			allocation: formatRupiah(numVal(data.allocation))
		})
	},
	payday_confirm: {
		titleKey: 'notifications.center.items.paydayConfirmTitle',
		descriptionKey: 'notifications.center.items.paydayConfirmDesc',
		actionLabelKey: 'notifications.center.actions.confirmIncome',
		tone: 'info',
		iconKind: 'calendar',
		buildParams: (data) => ({
			dayCount: numVal(data.dayCount, 1)
		})
	},
	h_minus_two_lock: {
		titleKey: 'notifications.center.items.hMinusTwoLockTitle',
		descriptionKey: 'notifications.center.items.hMinusTwoLockDesc',
		actionLabelKey: 'notifications.center.actions.manageIncome',
		tone: 'warning',
		iconKind: 'alert',
		buildParams: () => ({})
	},
	h_minus_one_lock: {
		titleKey: 'notifications.center.items.hMinusOneLockTitle',
		descriptionKey: 'notifications.center.items.hMinusOneLockDesc',
		actionLabelKey: 'notifications.center.actions.viewPeriod',
		tone: 'info',
		iconKind: 'alert',
		buildParams: () => ({})
	},
	daily_reminder: {
		titleKey: 'notifications.center.items.dailyReminderTitle',
		descriptionKey: 'notifications.center.items.dailyReminderDesc',
		actionLabelKey: 'notifications.center.actions.addExpense',
		tone: 'neutral',
		iconKind: 'bell',
		buildParams: () => ({})
	},
	blog_published: {
		titleKey: 'notifications.center.items.blogPublishedTitle',
		descriptionKey: 'notifications.center.items.blogPublishedDesc',
		actionLabelKey: 'notifications.center.actions.readArticle',
		tone: 'info',
		iconKind: 'sparkles',
		buildParams: (data) => ({
			title: strVal(data.title)
		})
	},
	system: {
		titleKey: 'notifications.center.items.systemTitle',
		descriptionKey: 'notifications.center.items.systemDesc',
		actionLabelKey: 'notifications.center.actions.viewDashboard',
		tone: 'info',
		iconKind: 'sparkles',
		buildParams: () => ({})
	}
};

function lookupTranslation(dict: Record<string, unknown>, key: string): string | null {
	const parts = key.split('.');
	let cursor: unknown = dict;

	for (const part of parts) {
		if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) {
			return null;
		}
		cursor = (cursor as Record<string, unknown>)[part];
	}

	return typeof cursor === 'string' ? cursor : null;
}

function interpolateTemplate(template: string, params?: Record<string, string | number>): string {
	if (!params) return template;

	return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, name: string) => {
		if (Object.prototype.hasOwnProperty.call(params, name)) {
			return String(params[name]);
		}
		return match;
	});
}

/**
 * Stateless translator reading bilingual dictionaries directly without mutating global locale state.
 */
export function translateNotificationKey(
	locale: Locale,
	key: string,
	params?: Record<string, string | number>
): string {
	const primaryDict = (locale === 'en' ? enDict : idDict) as Record<string, unknown>;
	const fallbackDict = idDict as Record<string, unknown>;
	const raw = lookupTranslation(primaryDict, key) ?? lookupTranslation(fallbackDict, key) ?? key;
	return interpolateTemplate(raw, params);
}

/**
 * Resolves the translation keys, visual tone, icon kind, and formatted interpolation params
 * for a persisted notification without mutating global client locale state.
 */
export function resolveNotificationCopySpec(
	type: InAppNotificationType,
	data: Record<string, string | number | boolean>
): {
	titleKey: string;
	descriptionKey: string;
	actionLabelKey: string;
	tone: NotificationTone;
	iconKind: NotificationIconKind;
	params: Record<string, string | number>;
} {
	const spec = NOTIFICATION_TEMPLATES[type] ?? NOTIFICATION_TEMPLATES.system;
	const params = spec.buildParams(data);

	if (type === 'payday_confirm') {
		const dayCount = Number(params.dayCount);
		if (dayCount >= 1 && dayCount <= 7 && Number.isInteger(dayCount)) {
			return {
				titleKey: `notifications.center.items.paydayConfirmDay${dayCount}Title`,
				descriptionKey: `notifications.center.items.paydayConfirmDay${dayCount}Desc`,
				actionLabelKey: spec.actionLabelKey,
				tone: spec.tone,
				iconKind: spec.iconKind,
				params
			};
		}
	}

	return {
		titleKey: spec.titleKey,
		descriptionKey: spec.descriptionKey,
		actionLabelKey: spec.actionLabelKey,
		tone: spec.tone,
		iconKind: spec.iconKind,
		params
	};
}

/**
 * Formats a persisted in-app notification into localized UI copy using `t(...)`.
 */
export function formatInAppNotification(item: InAppNotificationDTO): FormattedNotification {
	const resolved = resolveNotificationCopySpec(item.type, item.data);

	return {
		title: t(resolved.titleKey, resolved.params),
		description: t(resolved.descriptionKey, resolved.params),
		actionLabel: t(resolved.actionLabelKey),
		tone: resolved.tone,
		iconKind: resolved.iconKind
	};
}

/**
 * Formats notification timestamp into concise locale-aware relative time.
 */
export function formatNotificationTime(isoString: string, locale: Locale = 'id'): string {
	const target = new Date(isoString);
	if (Number.isNaN(target.getTime())) return '';

	const diffSeconds = Math.round((target.getTime() - Date.now()) / 1000);
	const absSeconds = Math.abs(diffSeconds);

	try {
		const rtf = new Intl.RelativeTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
			numeric: 'auto'
		});

		if (absSeconds < 60) {
			return t('notifications.center.justNow');
		}
		if (absSeconds < 3600) {
			return rtf.format(Math.round(diffSeconds / 60), 'minute');
		}
		if (absSeconds < 86400) {
			return rtf.format(Math.round(diffSeconds / 3600), 'hour');
		}
		if (absSeconds < 604800) {
			return rtf.format(Math.round(diffSeconds / 86400), 'day');
		}
	} catch {
		// Fall back to formatted calendar date below
	}

	return formatDate(target, locale);
}
