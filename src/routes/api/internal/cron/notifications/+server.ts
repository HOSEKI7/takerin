import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getRuntimeEnv } from '#lib/server/env.js';
import {
	localizedErrorJson,
	MIN_CRON_SECRET_LENGTH,
	resolveNotificationRequestLocale,
	verifyCronBearerToken
} from '#lib/server/notifications/api-guard.js';
import {
	clampCronBatchLimit,
	processScheduledNotifications
} from '#lib/server/notifications/scheduler.js';

function resolveScheduledTimestamp(rawParam: string | null): Date {
	if (!rawParam || !rawParam.trim()) return new Date();
	const epochMs = Number(rawParam.trim());
	if (!Number.isFinite(epochMs) || epochMs <= 0) return new Date();
	const parsed = new Date(epochMs);
	return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export const POST: RequestHandler = async ({ request, platform, url, cookies }) => {
	const locale = resolveNotificationRequestLocale(cookies);
	const cronSecret = getRuntimeEnv('CRON_SECRET', platform?.env)?.trim();

	if (!cronSecret || cronSecret.length < MIN_CRON_SECRET_LENGTH) {
		console.error(
			JSON.stringify({
				component: 'cron-notifications',
				event: 'cron_secret_invalid_or_missing'
			})
		);
		return localizedErrorJson(locale, 'notifications.errors.cronNotConfigured', 503);
	}

	const authorized = await verifyCronBearerToken(request.headers.get('authorization'), cronSecret);
	if (!authorized) {
		return localizedErrorJson(locale, 'notifications.errors.unauthorized', 401);
	}

	const d1 = platform?.env?.DB;
	if (!d1) {
		return localizedErrorJson(locale, 'notifications.errors.databaseUnavailable', 503);
	}

	const cursor = url.searchParams.get('cursor')?.trim() || null;
	const limit = clampCronBatchLimit(url.searchParams.get('limit'));
	const now = resolveScheduledTimestamp(url.searchParams.get('scheduledAt'));

	try {
		const summary = await processScheduledNotifications(d1, platform?.env, {
			cursor,
			limit,
			now
		});

		return json(summary);
	} catch (err) {
		console.error(
			JSON.stringify({
				component: 'cron-notifications',
				event: 'cron_batch_failed',
				error: err instanceof Error ? err.message : 'Unknown error'
			})
		);
		return localizedErrorJson(locale, 'notifications.errors.cronBatchFailed', 500);
	}
};
