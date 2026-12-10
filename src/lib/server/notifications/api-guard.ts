import { json, type Cookies } from '@sveltejs/kit';
import type { Locale } from '#lib/i18n/index.js';
import { translateNotificationKey } from '#lib/notifications/format.js';

export type NotificationGuardResult =
	{ ok: true; userId: string; d1: D1Database; locale: Locale } | { ok: false; response: Response };

export type AuthOnlyGuardResult =
	{ ok: true; userId: string; locale: Locale } | { ok: false; response: Response };

/**
 * Resolves request locale from `takerin_lang` cookie, falling back to `'id'`.
 */
export function resolveNotificationRequestLocale(cookies?: Cookies): Locale {
	return cookies?.get?.('takerin_lang') === 'en' ? 'en' : 'id';
}

/**
 * Returns a localized error JSON payload containing both `error` and stable `errorKey`.
 */
export function localizedErrorJson(locale: Locale, errorKey: string, status: number): Response {
	return json(
		{
			error: translateNotificationKey(locale, errorKey),
			errorKey
		},
		{ status }
	);
}

/**
 * Ensures the request comes from an authenticated non-admin user.
 */
export function requireRegularNotificationUser(
	locals: App.Locals,
	cookies?: Cookies
): AuthOnlyGuardResult {
	const locale = resolveNotificationRequestLocale(cookies);

	if (!locals.user) {
		return {
			ok: false,
			response: localizedErrorJson(locale, 'notifications.errors.unauthorized', 401)
		};
	}

	if (locals.user.role === 'admin') {
		return {
			ok: false,
			response: localizedErrorJson(locale, 'notifications.errors.forbidden', 403)
		};
	}

	return { ok: true, userId: locals.user.id, locale };
}

/**
 * Ensures the request comes from an authenticated non-admin user and D1 database is available.
 */
export function requireNotificationDbUser(
	locals: App.Locals,
	platform: App.Platform | undefined,
	cookies?: Cookies
): NotificationGuardResult {
	const auth = requireRegularNotificationUser(locals, cookies);
	if (!auth.ok) return auth;

	const d1 = platform?.env?.DB;
	if (!d1) {
		return {
			ok: false,
			response: localizedErrorJson(auth.locale, 'notifications.errors.databaseUnavailable', 503)
		};
	}

	return { ok: true, userId: auth.userId, d1, locale: auth.locale };
}

/**
 * Safely parses a JSON request body and guarantees a plain object (not null or array).
 */
export async function parseJsonBodyObject(
	request: Request
): Promise<Record<string, unknown> | null> {
	try {
		const parsed = await request.json();
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			return parsed as Record<string, unknown>;
		}
	} catch {
		// Invalid JSON body
	}
	return null;
}

export const MIN_CRON_SECRET_LENGTH = 32;

type SubtleWithTimingSafeEqual = SubtleCrypto & {
	timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean;
};

/**
 * Constant-time Bearer token comparison using fixed-length SHA-256 digests.
 */
export async function verifyCronBearerToken(
	authorizationHeader: string | null,
	expectedSecret: string
): Promise<boolean> {
	if (!authorizationHeader || expectedSecret.length < MIN_CRON_SECRET_LENGTH) return false;

	const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
	if (!match) return false;

	const providedToken = match[1].trim();
	if (!providedToken) return false;

	const encoder = new TextEncoder();
	const [providedDigest, expectedDigest] = await Promise.all([
		crypto.subtle.digest('SHA-256', encoder.encode(providedToken)),
		crypto.subtle.digest('SHA-256', encoder.encode(expectedSecret))
	]);

	const subtle = crypto.subtle as SubtleWithTimingSafeEqual;
	if (typeof subtle.timingSafeEqual === 'function') {
		return subtle.timingSafeEqual(providedDigest, expectedDigest);
	}

	const a = new Uint8Array(providedDigest);
	const b = new Uint8Array(expectedDigest);
	let diff = 0;
	for (let i = 0; i < a.length; i += 1) {
		diff |= a[i] ^ b[i];
	}
	return diff === 0;
}
