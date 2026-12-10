import type { Locale } from '#lib/i18n/index.js';
import { translateNotificationKey } from '#lib/notifications/format.js';
import type { BudgetAlertThresholdOption } from '#lib/notifications/types.js';

export const VALID_BUDGET_THRESHOLDS: readonly BudgetAlertThresholdOption[] = [0, 75, 80, 90];

export const DEFAULT_TIMEZONE = 'Asia/Jakarta';

export interface ValidatedPushSubscribeInput {
	endpoint: string;
	keys: {
		p256dh: string;
		auth: string;
	};
	oldEndpoint?: string;
	timezone?: string;
	isStandalone?: boolean;
	isBrave?: boolean;
}

export interface NotificationPreferencePatchInput {
	pushEnabled?: boolean;
	dailyExpenseReminder?: boolean;
	dailyReminderHour?: number;
	paydayReminder?: boolean;
	hMinusLockReminder?: boolean;
	budgetAlertThreshold?: BudgetAlertThresholdOption;
	savingsMilestoneEnabled?: boolean;
	timezone?: string;
}

export type NotificationValidationFailure = {
	valid: false;
	errorKey: string;
	error: string;
};

function validationError(errorKey: string, locale: Locale): NotificationValidationFailure {
	return {
		valid: false,
		errorKey,
		error: translateNotificationKey(locale, errorKey)
	};
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isValidKeyToken(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const trimmed = value.trim();
	return trimmed.length >= 16 && trimmed.length <= 512 && /^[A-Za-z0-9\-_=+/.]+$/.test(trimmed);
}

/**
 * Checks whether a string is a valid IANA time zone identifier.
 */
export function isValidIanaTimeZone(timeZone: unknown): timeZone is string {
	if (typeof timeZone !== 'string') return false;
	const trimmed = timeZone.trim();
	if (!trimmed || trimmed.length > 64) return false;

	try {
		new Intl.DateTimeFormat(undefined, { timeZone: trimmed });
		return true;
	} catch {
		return false;
	}
}

/**
 * Normalizes a numeric threshold into one of the supported discrete options.
 */
export function normalizeBudgetAlertThreshold(value: unknown): BudgetAlertThresholdOption {
	return VALID_BUDGET_THRESHOLDS.includes(value as BudgetAlertThresholdOption)
		? (value as BudgetAlertThresholdOption)
		: 80;
}

/**
 * Formats a concise human-readable browser + OS label from a User-Agent string.
 */
export function parseDeviceLabel(
	userAgent: string | null | undefined,
	hints?: { isStandalone?: boolean; isBrave?: boolean }
): string {
	const ua = userAgent ?? '';

	let browser = 'Browser';
	if (hints?.isBrave || /\bBrave\b/i.test(ua)) {
		browser = 'Brave';
	} else if (/\bEdg(?:e|A|iOS)?\//i.test(ua)) {
		browser = 'Edge';
	} else if (/\b(?:OPR|Opera)\//i.test(ua)) {
		browser = 'Opera';
	} else if (/\b(?:Firefox|FxiOS)\//i.test(ua)) {
		browser = 'Firefox';
	} else if (/\b(?:Chrome|CriOS)\//i.test(ua)) {
		browser = 'Chrome';
	} else if (/\bSafari\//i.test(ua)) {
		browser = 'Safari';
	}

	if (hints?.isStandalone) {
		browser = browser === 'Browser' ? 'Takerin PWA' : `${browser} PWA`;
	}

	let os = 'Device';
	if (/iPhone/i.test(ua)) {
		os = 'iPhone';
	} else if (/iPad/i.test(ua)) {
		os = 'iPad';
	} else if (/Android/i.test(ua)) {
		os = 'Android';
	} else if (/Macintosh|Mac OS X/i.test(ua)) {
		os = 'macOS';
	} else if (/Windows/i.test(ua)) {
		os = 'Windows';
	} else if (/Linux/i.test(ua)) {
		os = 'Linux';
	}

	return `${browser} · ${os}`;
}

function isValidHttpsEndpoint(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const trimmed = value.trim();
	if (!trimmed || trimmed.length > 2048) return false;

	try {
		const parsed = new URL(trimmed);
		return parsed.protocol === 'https:';
	} catch {
		return false;
	}
}

/**
 * Validates payload submitted to POST /api/notifications/subscribe.
 */
export function validatePushSubscribeInput(
	raw: unknown,
	locale: Locale = 'id'
): { valid: true; data: ValidatedPushSubscribeInput } | NotificationValidationFailure {
	if (!isPlainRecord(raw)) {
		return validationError('notifications.errors.invalidSubscribePayload', locale);
	}

	if (!isValidHttpsEndpoint(raw.endpoint)) {
		return validationError('notifications.errors.invalidHttpsEndpoint', locale);
	}

	if (!isPlainRecord(raw.keys)) {
		return validationError('notifications.errors.missingSubscriptionKeys', locale);
	}

	if (!isValidKeyToken(raw.keys.p256dh) || !isValidKeyToken(raw.keys.auth)) {
		return validationError('notifications.errors.invalidSubscriptionKeys', locale);
	}

	let oldEndpoint: string | undefined;
	if (raw.oldEndpoint !== undefined && raw.oldEndpoint !== null) {
		if (!isValidHttpsEndpoint(raw.oldEndpoint)) {
			return validationError('notifications.errors.invalidHttpsEndpoint', locale);
		}
		oldEndpoint = raw.oldEndpoint.trim();
	}

	let timezone: string | undefined;
	if (typeof raw.timezone === 'string' && raw.timezone.trim()) {
		if (!isValidIanaTimeZone(raw.timezone)) {
			return validationError('notifications.errors.invalidTimezone', locale);
		}
		timezone = raw.timezone.trim();
	}

	return {
		valid: true,
		data: {
			endpoint: raw.endpoint.trim(),
			keys: {
				p256dh: raw.keys.p256dh.trim(),
				auth: raw.keys.auth.trim()
			},
			oldEndpoint,
			timezone,
			isStandalone: typeof raw.isStandalone === 'boolean' ? raw.isStandalone : undefined,
			isBrave: typeof raw.isBrave === 'boolean' ? raw.isBrave : undefined
		}
	};
}

/**
 * Validates partial update payload submitted to PATCH /api/notifications/preferences.
 */
export function validateNotificationPreferencePatch(
	raw: unknown,
	locale: Locale = 'id'
): { valid: true; data: NotificationPreferencePatchInput } | NotificationValidationFailure {
	if (!isPlainRecord(raw)) {
		return validationError('notifications.errors.invalidPreferencePayload', locale);
	}

	const patch: NotificationPreferencePatchInput = {};
	const booleanKeys = [
		'pushEnabled',
		'dailyExpenseReminder',
		'paydayReminder',
		'hMinusLockReminder',
		'savingsMilestoneEnabled'
	] as const;

	for (const key of booleanKeys) {
		if (key in raw && raw[key] !== undefined) {
			if (typeof raw[key] !== 'boolean') {
				return validationError('notifications.errors.invalidBooleanField', locale);
			}
			patch[key] = raw[key];
		}
	}

	if ('dailyReminderHour' in raw && raw.dailyReminderHour !== undefined) {
		const hour = raw.dailyReminderHour;
		if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) {
			return validationError('notifications.errors.invalidReminderHour', locale);
		}
		patch.dailyReminderHour = hour;
	}

	if ('budgetAlertThreshold' in raw && raw.budgetAlertThreshold !== undefined) {
		const threshold = raw.budgetAlertThreshold;
		if (!VALID_BUDGET_THRESHOLDS.includes(threshold as BudgetAlertThresholdOption)) {
			return validationError('notifications.errors.invalidBudgetThreshold', locale);
		}
		patch.budgetAlertThreshold = threshold as BudgetAlertThresholdOption;
	}

	if ('timezone' in raw && raw.timezone !== undefined) {
		if (!isValidIanaTimeZone(raw.timezone)) {
			return validationError('notifications.errors.invalidTimezone', locale);
		}
		patch.timezone = raw.timezone.trim();
	}

	if (Object.keys(patch).length === 0) {
		return validationError('notifications.errors.noPreferenceChanges', locale);
	}

	return { valid: true, data: patch };
}
