const BATCH_LIMIT = 25;
const MAX_PAGES = 100;

export interface CronEndpointResponse {
	processedUsers: number;
	matchedHourUsers: number;
	triggeredNotifications: number;
	pushScheduled: number;
	pushAttempted: number;
	nextCursor: string | null;
	hasMore: boolean;
	evaluatedAt: string;
}

export interface CronSweepSummary {
	pagesProcessed: number;
	totalProcessedUsers: number;
	totalMatchedHourUsers: number;
	totalTriggeredNotifications: number;
	totalPushScheduled: number;
	totalPushAttempted: number;
	truncatedByPageLimit: boolean;
}

export type CronRuntimeEnv = Env & {
	CRON_SECRET?: string;
};

async function readTruncatedErrorBody(response: Response, maxBytes = 512): Promise<string> {
	if (!response.body) return '';
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let collected = '';

	try {
		while (collected.length < maxBytes) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value) {
				collected += decoder.decode(value, { stream: true });
			}
		}
		await reader.cancel().catch(() => {});
	} catch {
		// Ignore partial stream error formatting failures
	}

	return collected.slice(0, maxBytes);
}

/**
 * Triggers Takerin's paginated internal notification scheduler endpoint page-by-page
 * using a fixed `scheduledAt` timestamp to avoid hour-boundary drift across pages.
 */
export async function runCronSweep(
	env: CronRuntimeEnv,
	scheduledTime: number,
	fetchFn: typeof fetch = fetch
): Promise<CronSweepSummary> {
	const appUrl = (env.TAKERIN_APP_URL || '').trim().replace(/\/+$/, '');
	const cronSecret = (env.CRON_SECRET || '').trim();

	if (!appUrl) {
		throw new Error('TAKERIN_APP_URL is not configured.');
	}
	if (!cronSecret) {
		throw new Error('CRON_SECRET secret is not configured.');
	}

	let cursor: string | null = null;
	let pagesProcessed = 0;
	let totalProcessedUsers = 0;
	let totalMatchedHourUsers = 0;
	let totalTriggeredNotifications = 0;
	let totalPushScheduled = 0;
	let totalPushAttempted = 0;
	let truncatedByPageLimit = false;

	while (pagesProcessed < MAX_PAGES) {
		const endpoint = new URL('/api/internal/cron/notifications', appUrl);
		endpoint.searchParams.set('limit', String(BATCH_LIMIT));
		if (scheduledTime > 0) {
			endpoint.searchParams.set('scheduledAt', String(scheduledTime));
		}
		if (cursor) {
			endpoint.searchParams.set('cursor', cursor);
		}

		// Content-Type: application/json is required so SvelteKit's cross-site form CSRF guard does not block Worker POSTs
		const response = await fetchFn(endpoint.toString(), {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${cronSecret}`,
				'Content-Type': 'application/json',
				Accept: 'application/json'
			},
			body: '{}'
		});

		if (!response.ok) {
			const errorText = await readTruncatedErrorBody(response);
			console.error(
				JSON.stringify({
					component: 'takerin-cron-worker',
					event: 'cron_page_failed',
					page: pagesProcessed + 1,
					status: response.status,
					body: errorText,
					scheduledTime
				})
			);
			throw new Error(`Cron endpoint returned HTTP ${response.status}`);
		}

		const pageResult = (await response.json()) as CronEndpointResponse;
		pagesProcessed += 1;
		totalProcessedUsers += pageResult.processedUsers;
		totalMatchedHourUsers += pageResult.matchedHourUsers;
		totalTriggeredNotifications += pageResult.triggeredNotifications;
		totalPushScheduled += pageResult.pushScheduled;
		totalPushAttempted += pageResult.pushAttempted ?? 0;

		if (!pageResult.hasMore || !pageResult.nextCursor) {
			break;
		}

		if (pageResult.nextCursor === cursor) {
			console.error(
				JSON.stringify({
					component: 'takerin-cron-worker',
					event: 'cron_stuck_cursor',
					page: pagesProcessed,
					cursor,
					scheduledTime
				})
			);
			throw new Error(`Pagination cursor did not advance past "${cursor}"`);
		}

		cursor = pageResult.nextCursor;
		if (pagesProcessed >= MAX_PAGES) {
			truncatedByPageLimit = true;
		}
	}

	const summary: CronSweepSummary = {
		pagesProcessed,
		totalProcessedUsers,
		totalMatchedHourUsers,
		totalTriggeredNotifications,
		totalPushScheduled,
		totalPushAttempted,
		truncatedByPageLimit
	};

	console.log(
		JSON.stringify({
			component: 'takerin-cron-worker',
			event: 'cron_sweep_completed',
			scheduledTime,
			...summary
		})
	);

	return summary;
}

export default {
	async scheduled(controller: ScheduledController, env: Env): Promise<void> {
		await runCronSweep(env as CronRuntimeEnv, controller.scheduledTime);
	}
} satisfies ExportedHandler<Env>;
