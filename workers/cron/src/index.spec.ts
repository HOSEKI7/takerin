import { afterEach, describe, it, expect, vi } from 'vitest';
import cronWorker, { runCronSweep, type CronRuntimeEnv } from './index.js';

describe('Companion Cron Worker Sweep', () => {
	const baseEnv: CronRuntimeEnv = {
		TAKERIN_APP_URL: 'https://takerin.my.id',
		CRON_SECRET: 'cron-secret-value-1234567890abcdef'
	};

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('paginates cursor batches with fixed scheduledAt until hasMore is false and aggregates telemetry', async () => {
		const scheduledTime = Date.UTC(2026, 11, 10, 2, 0, 0);
		const mockFetch = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json({
					processedUsers: 25,
					matchedHourUsers: 12,
					triggeredNotifications: 4,
					pushScheduled: 3,
					pushAttempted: 3,
					nextCursor: 'user-25',
					hasMore: true,
					evaluatedAt: '2026-12-10T02:00:00.000Z'
				})
			)
			.mockResolvedValueOnce(
				Response.json({
					processedUsers: 5,
					matchedHourUsers: 2,
					triggeredNotifications: 1,
					pushScheduled: 1,
					pushAttempted: 1,
					nextCursor: null,
					hasMore: false,
					evaluatedAt: '2026-12-10T02:00:01.000Z'
				})
			) as unknown as typeof fetch;

		const summary = await runCronSweep(baseEnv, scheduledTime, mockFetch);

		expect(mockFetch).toHaveBeenCalledTimes(2);
		expect(mockFetch).toHaveBeenNthCalledWith(
			1,
			`https://takerin.my.id/api/internal/cron/notifications?limit=25&scheduledAt=${scheduledTime}`,
			{
				method: 'POST',
				headers: {
					Authorization: `Bearer ${baseEnv.CRON_SECRET}`,
					'Content-Type': 'application/json',
					Accept: 'application/json'
				},
				body: '{}'
			}
		);
		expect(mockFetch).toHaveBeenNthCalledWith(
			2,
			`https://takerin.my.id/api/internal/cron/notifications?limit=25&scheduledAt=${scheduledTime}&cursor=user-25`,
			{
				method: 'POST',
				headers: {
					Authorization: `Bearer ${baseEnv.CRON_SECRET}`,
					'Content-Type': 'application/json',
					Accept: 'application/json'
				},
				body: '{}'
			}
		);
		expect(summary).toEqual({
			pagesProcessed: 2,
			totalProcessedUsers: 30,
			totalMatchedHourUsers: 14,
			totalTriggeredNotifications: 5,
			totalPushScheduled: 4,
			totalPushAttempted: 4,
			truncatedByPageLimit: false
		});
	});

	it('throws when configuration is incomplete or endpoint responds with non-ok status', async () => {
		await expect(
			runCronSweep({ TAKERIN_APP_URL: '', CRON_SECRET: baseEnv.CRON_SECRET }, 0)
		).rejects.toThrow('TAKERIN_APP_URL');

		await expect(
			runCronSweep({ TAKERIN_APP_URL: 'https://takerin.my.id', CRON_SECRET: '' }, 0)
		).rejects.toThrow('CRON_SECRET');

		const failingFetch = vi.fn(
			async () => new Response('Unauthorized', { status: 401 })
		) as unknown as typeof fetch;

		await expect(runCronSweep(baseEnv, 0, failingFetch)).rejects.toThrow('HTTP 401');
	});

	it('throws an explicit error if the endpoint returns an unchanging pagination cursor', async () => {
		const stuckFetch = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json({
					processedUsers: 1,
					matchedHourUsers: 1,
					triggeredNotifications: 0,
					pushScheduled: 0,
					pushAttempted: 0,
					nextCursor: 'stuck-cursor',
					hasMore: true,
					evaluatedAt: '2026-12-10T02:00:00.000Z'
				})
			)
			.mockResolvedValueOnce(
				Response.json({
					processedUsers: 1,
					matchedHourUsers: 1,
					triggeredNotifications: 0,
					pushScheduled: 0,
					pushAttempted: 0,
					nextCursor: 'stuck-cursor',
					hasMore: true,
					evaluatedAt: '2026-12-10T02:00:00.000Z'
				})
			) as unknown as typeof fetch;

		await expect(
			runCronSweep(baseEnv, Date.UTC(2026, 11, 10, 2, 0, 0), stuckFetch)
		).rejects.toThrow('Pagination cursor did not advance past "stuck-cursor"');
	});

	it('executes runCronSweep cleanly from default scheduled handler', async () => {
		const scheduledTime = Date.UTC(2026, 11, 10, 13, 0, 0);
		const globalFetchMock = vi.fn(async () =>
			Response.json({
				processedUsers: 2,
				matchedHourUsers: 1,
				triggeredNotifications: 1,
				pushScheduled: 1,
				pushAttempted: 1,
				nextCursor: null,
				hasMore: false,
				evaluatedAt: '2026-12-10T13:00:00.000Z'
			})
		);
		vi.stubGlobal('fetch', globalFetchMock);

		const controller = {
			scheduledTime,
			cron: '0 * * * *',
			noRetry: vi.fn()
		} as unknown as ScheduledController;

		await cronWorker.scheduled(controller, baseEnv as unknown as Env);

		expect(globalFetchMock).toHaveBeenCalledTimes(1);
		expect(globalFetchMock).toHaveBeenCalledWith(
			`https://takerin.my.id/api/internal/cron/notifications?limit=25&scheduledAt=${scheduledTime}`,
			expect.objectContaining({ method: 'POST' })
		);
	});
});
