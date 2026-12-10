import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockProcessScheduledNotifications = vi.fn();

vi.mock('#lib/server/notifications/scheduler.js', async () => {
	const actual = await vi.importActual<typeof import('#lib/server/notifications/scheduler.js')>(
		'#lib/server/notifications/scheduler.js'
	);
	return {
		...actual,
		processScheduledNotifications: (...args: unknown[]) =>
			mockProcessScheduledNotifications(...args)
	};
});

import { POST } from './+server.js';
import { verifyCronBearerToken } from '#lib/server/notifications/api-guard.js';

describe('Internal Cron Notification Endpoint', () => {
	const d1 = {} as D1Database;
	const validSecret = 'a'.repeat(64);

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('verifies bearer tokens in constant time and enforces minimum secret length', async () => {
		expect(await verifyCronBearerToken(`Bearer ${validSecret}`, validSecret)).toBe(true);
		expect(await verifyCronBearerToken(`bearer ${validSecret}`, validSecret)).toBe(true);
		expect(await verifyCronBearerToken(`Bearer ${'b'.repeat(64)}`, validSecret)).toBe(false);
		expect(await verifyCronBearerToken(`Basic ${validSecret}`, validSecret)).toBe(false);
		expect(await verifyCronBearerToken(null, validSecret)).toBe(false);
		const shortSecret = 'short-secret-123';
		expect(await verifyCronBearerToken(`Bearer ${shortSecret}`, shortSecret)).toBe(false);
	});

	it('returns 503 when CRON_SECRET is missing or too short, and 401 when unauthorized', async () => {
		const missingSecretRes = await POST({
			request: new Request('http://localhost/api/internal/cron/notifications', { method: 'POST' }),
			platform: { env: { DB: d1, CRON_SECRET: '' } },
			url: new URL('http://localhost/api/internal/cron/notifications')
		} as never);
		expect(missingSecretRes.status).toBe(503);
		expect(await missingSecretRes.json()).toMatchObject({
			errorKey: 'notifications.errors.cronNotConfigured'
		});

		const shortSecretRes = await POST({
			request: new Request('http://localhost/api/internal/cron/notifications', { method: 'POST' }),
			platform: { env: { DB: d1, CRON_SECRET: 'too-short' } },
			url: new URL('http://localhost/api/internal/cron/notifications')
		} as never);
		expect(shortSecretRes.status).toBe(503);
		expect(await shortSecretRes.json()).toMatchObject({
			errorKey: 'notifications.errors.cronNotConfigured'
		});

		const unauthRes = await POST({
			request: new Request('http://localhost/api/internal/cron/notifications', {
				method: 'POST',
				headers: { authorization: 'Bearer wrong-token' }
			}),
			platform: { env: { DB: d1, CRON_SECRET: validSecret } },
			url: new URL('http://localhost/api/internal/cron/notifications')
		} as never);
		expect(unauthRes.status).toBe(401);
		expect(await unauthRes.json()).toMatchObject({
			errorKey: 'notifications.errors.unauthorized'
		});
		expect(mockProcessScheduledNotifications).not.toHaveBeenCalled();
	});

	it('processes scheduled notifications batch with cursor, bounded limit, and fixed scheduledAt', async () => {
		const scheduledAtMs = Date.UTC(2026, 11, 10, 2, 0, 0);
		const fakeSummary = {
			processedUsers: 10,
			matchedHourUsers: 4,
			triggeredNotifications: 3,
			pushScheduled: 2,
			pushAttempted: 2,
			nextCursor: 'user-10',
			hasMore: true,
			evaluatedAt: new Date(scheduledAtMs).toISOString()
		};
		mockProcessScheduledNotifications.mockResolvedValue(fakeSummary);

		const okRes = await POST({
			request: new Request(
				`http://localhost/api/internal/cron/notifications?cursor=user-5&limit=200&scheduledAt=${scheduledAtMs}`,
				{
					method: 'POST',
					headers: { authorization: `Bearer ${validSecret}` }
				}
			),
			platform: { env: { DB: d1, CRON_SECRET: validSecret } },
			url: new URL(
				`http://localhost/api/internal/cron/notifications?cursor=user-5&limit=200&scheduledAt=${scheduledAtMs}`
			)
		} as never);

		expect(okRes.status).toBe(200);
		expect(await okRes.json()).toEqual(fakeSummary);
		expect(mockProcessScheduledNotifications).toHaveBeenCalledWith(
			d1,
			expect.objectContaining({ CRON_SECRET: validSecret }),
			{
				cursor: 'user-5',
				limit: 50,
				now: new Date(scheduledAtMs)
			}
		);

		const defaultLimitRes = await POST({
			request: new Request('http://localhost/api/internal/cron/notifications?limit=', {
				method: 'POST',
				headers: { authorization: `Bearer ${validSecret}` }
			}),
			platform: { env: { DB: d1, CRON_SECRET: validSecret } },
			url: new URL('http://localhost/api/internal/cron/notifications?limit=')
		} as never);

		expect(defaultLimitRes.status).toBe(200);
		expect(mockProcessScheduledNotifications).toHaveBeenLastCalledWith(
			d1,
			expect.objectContaining({ CRON_SECRET: validSecret }),
			{
				cursor: null,
				limit: 25,
				now: expect.any(Date)
			}
		);
	});
});
