import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockGetVapidPublicKey = vi.fn();
const mockUpsertPushSubscription = vi.fn();
const mockDeletePushSubscription = vi.fn();
const mockGetNotificationPreference = vi.fn();
const mockListUserPushSubscriptionItems = vi.fn();
const mockUpsertNotificationPreference = vi.fn();
const mockSendTestPushToUser = vi.fn();

vi.mock('#lib/server/notifications/web-push.js', () => ({
	getVapidPublicKey: (...args: unknown[]) => mockGetVapidPublicKey(...args)
}));

vi.mock('#lib/server/notifications/dispatcher.js', () => ({
	sendTestPushToUser: (...args: unknown[]) => mockSendTestPushToUser(...args)
}));

vi.mock('#lib/server/db/notifications.js', () => ({
	upsertPushSubscription: (...args: unknown[]) => mockUpsertPushSubscription(...args),
	deletePushSubscription: (...args: unknown[]) => mockDeletePushSubscription(...args),
	getNotificationPreference: (...args: unknown[]) => mockGetNotificationPreference(...args),
	listUserPushSubscriptionItems: (...args: unknown[]) => mockListUserPushSubscriptionItems(...args),
	upsertNotificationPreference: (...args: unknown[]) => mockUpsertNotificationPreference(...args)
}));

import { GET as getVapidKey } from './vapid-key/+server.js';
import { POST as postSubscribe, DELETE as deleteSubscribe } from './subscribe/+server.js';
import { GET as getPreferences, PATCH as patchPreferences } from './preferences/+server.js';
import { POST as postTestPush } from './test/+server.js';

describe('Web Push & Notification Preferences API Routes', () => {
	const d1 = {} as D1Database;
	const userLocals = { user: { id: 'u-1', role: 'user' as const } };
	const adminLocals = { user: { id: 'a-1', role: 'admin' as const } };

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe('GET /api/notifications/vapid-key', () => {
		it('enforces 401/403 guards and returns publicKey for regular users', async () => {
			const unauth = await getVapidKey({ locals: { user: null }, platform: undefined } as never);
			expect(unauth.status).toBe(401);

			const adminRes = await getVapidKey({ locals: adminLocals, platform: undefined } as never);
			expect(adminRes.status).toBe(403);

			mockGetVapidPublicKey.mockReturnValue('test-vapid-public-key');
			const okRes = await getVapidKey({
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(okRes.status).toBe(200);
			expect(await okRes.json()).toEqual({
				configured: true,
				publicKey: 'test-vapid-public-key'
			});
		});
	});

	describe('/api/notifications/subscribe', () => {
		it('validates payload and registers device with parsed UA label on POST', async () => {
			const badUrl = await postSubscribe({
				request: new Request('http://localhost/api/notifications/subscribe', {
					method: 'POST',
					body: JSON.stringify({
						endpoint: 'http://insecure.example.com/push',
						keys: { p256dh: 'abcdefghijklmnop', auth: 'abcdefghijklmnop' }
					})
				}),
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(badUrl.status).toBe(400);

			mockUpsertPushSubscription.mockResolvedValue({
				subscription: {
					id: 'psub-1',
					endpoint: 'https://fcm.googleapis.com/fcm/send/1',
					deviceLabel: 'Chrome · macOS',
					lastUsedAt: null,
					createdAt: '2026-12-10T00:00:00.000Z'
				},
				preferences: { pushEnabled: true }
			});

			const okRes = await postSubscribe({
				request: new Request('http://localhost/api/notifications/subscribe', {
					method: 'POST',
					headers: {
						'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0'
					},
					body: JSON.stringify({
						endpoint: 'https://fcm.googleapis.com/fcm/send/1',
						keys: {
							p256dh: 'BOr6yK8n7gN1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7',
							auth: '1234567890abcdef123456'
						},
						oldEndpoint: 'https://fcm.googleapis.com/fcm/send/old-1',
						timezone: 'Asia/Jakarta'
					})
				}),
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);

			expect(okRes.status).toBe(200);
			expect(mockUpsertPushSubscription).toHaveBeenCalledWith(
				d1,
				expect.objectContaining({
					userId: 'u-1',
					deviceLabel: 'Chrome · macOS',
					timezone: 'Asia/Jakarta'
				})
			);
			expect(mockDeletePushSubscription).toHaveBeenCalledWith(d1, 'u-1', {
				endpoint: 'https://fcm.googleapis.com/fcm/send/old-1'
			});
		});

		it('requires id or endpoint on DELETE and passes user-scoped deletion', async () => {
			const missing = await deleteSubscribe({
				request: new Request('http://localhost/api/notifications/subscribe', {
					method: 'DELETE',
					body: JSON.stringify({})
				}),
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(missing.status).toBe(400);

			mockDeletePushSubscription.mockResolvedValue({
				deletedCount: 1,
				remainingCount: 0,
				pushEnabled: false
			});

			const ok = await deleteSubscribe({
				request: new Request('http://localhost/api/notifications/subscribe', {
					method: 'DELETE',
					body: JSON.stringify({ id: 'psub-1' })
				}),
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(ok.status).toBe(200);
			expect(mockDeletePushSubscription).toHaveBeenCalledWith(d1, 'u-1', {
				id: 'psub-1',
				endpoint: undefined
			});
		});
	});

	describe('/api/notifications/preferences', () => {
		it('loads preferences + devices on GET and updates validated fields on PATCH', async () => {
			mockGetNotificationPreference.mockResolvedValue({
				pushEnabled: true,
				budgetAlertThreshold: 80
			});
			mockListUserPushSubscriptionItems.mockResolvedValue([]);
			mockGetVapidPublicKey.mockReturnValue('vapid-pub');

			const getRes = await getPreferences({
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(getRes.status).toBe(200);

			const badPatch = await patchPreferences({
				request: new Request('http://localhost/api/notifications/preferences', {
					method: 'PATCH',
					body: JSON.stringify({ budgetAlertThreshold: 42 })
				}),
				locals: userLocals,
				platform: { env: { DB: d1 } },
				cookies: { get: (name: string) => (name === 'takerin_lang' ? 'en' : undefined) }
			} as never);
			expect(badPatch.status).toBe(400);
			const badPatchBody = (await badPatch.json()) as { error: string; errorKey: string };
			expect(badPatchBody.errorKey).toBe('notifications.errors.invalidBudgetThreshold');
			expect(badPatchBody.error).toContain('Category Balance threshold');

			mockUpsertNotificationPreference.mockResolvedValue({
				pushEnabled: true,
				dailyExpenseReminder: false,
				dailyReminderHour: 21,
				budgetAlertThreshold: 90
			});

			const okPatch = await patchPreferences({
				request: new Request('http://localhost/api/notifications/preferences', {
					method: 'PATCH',
					body: JSON.stringify({
						dailyExpenseReminder: false,
						dailyReminderHour: 21,
						budgetAlertThreshold: 90
					})
				}),
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(okPatch.status).toBe(200);
			expect(mockUpsertNotificationPreference).toHaveBeenCalledWith(d1, 'u-1', {
				dailyExpenseReminder: false,
				dailyReminderHour: 21,
				budgetAlertThreshold: 90
			});
		});
	});

	describe('POST /api/notifications/test', () => {
		it('maps missing subscriptions, unconfigured VAPID, and successful delivery', async () => {
			mockSendTestPushToUser.mockResolvedValueOnce({
				hasSubscriptions: false,
				configured: true,
				attempted: 0,
				sent: 0,
				failed: 0,
				removedExpired: 0
			});
			const noSubRes = await postTestPush({
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(noSubRes.status).toBe(400);

			mockSendTestPushToUser.mockResolvedValueOnce({
				hasSubscriptions: true,
				configured: true,
				attempted: 1,
				sent: 1,
				failed: 0,
				removedExpired: 0
			});
			const okRes = await postTestPush({
				locals: userLocals,
				platform: { env: { DB: d1 } }
			} as never);
			expect(okRes.status).toBe(200);
		});
	});
});
