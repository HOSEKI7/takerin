import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
	detectPushCapabilities,
	PushClientError,
	subscribeCurrentDevice,
	unsubscribeCurrentDevice,
	urlBase64ToUint8Array
} from './notifications.js';

describe('Client Web Push Helpers', () => {
	beforeEach(() => {
		vi.unstubAllGlobals();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('decodes base64url VAPID public keys into Uint8Array', () => {
		vi.stubGlobal('window', {
			atob: (str: string) => Buffer.from(str, 'base64').toString('binary')
		});

		const bytes = urlBase64ToUint8Array('AQIDBAUG');
		expect(Array.from(bytes)).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it('flags requiresIOSInstall when on iOS Safari browser tab (non-standalone)', async () => {
		vi.stubGlobal('window', {
			PushManager: function () {},
			Notification: { permission: 'default' },
			matchMedia: () => ({ matches: false })
		});
		vi.stubGlobal('Notification', { permission: 'default' });
		vi.stubGlobal('navigator', {
			userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
			maxTouchPoints: 5,
			serviceWorker: {}
		});

		const caps = await detectPushCapabilities();
		expect(caps.isIOS).toBe(true);
		expect(caps.isStandalone).toBe(false);
		expect(caps.requiresIOSInstall).toBe(true);
		expect(caps.supported).toBe(false);
	});

	it('enables support for iOS standalone PWA and detects Brave', async () => {
		vi.stubGlobal('window', {
			PushManager: function () {},
			Notification: { permission: 'granted' },
			matchMedia: (q: string) => ({ matches: q.includes('standalone') })
		});
		vi.stubGlobal('Notification', { permission: 'granted' });
		vi.stubGlobal('navigator', {
			userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
			standalone: true,
			maxTouchPoints: 5,
			serviceWorker: {},
			brave: { isBrave: async () => true }
		});

		const caps = await detectPushCapabilities();
		expect(caps.isIOS).toBe(true);
		expect(caps.isStandalone).toBe(true);
		expect(caps.requiresIOSInstall).toBe(false);
		expect(caps.supported).toBe(true);
		expect(caps.isBrave).toBe(true);
		expect(caps.permission).toBe('granted');
	});

	it('maps Brave AbortError to BRAVE_PUSH_DISABLED during subscription', async () => {
		const abortErr = new DOMException('Registration failed - push service error', 'AbortError');
		const mockReg = {
			active: true,
			pushManager: {
				getSubscription: vi.fn().mockResolvedValue(null),
				subscribe: vi.fn().mockRejectedValue(abortErr)
			}
		};

		vi.stubGlobal('window', {
			PushManager: function () {},
			Notification: { permission: 'default', requestPermission: vi.fn() },
			matchMedia: () => ({ matches: false }),
			atob: (str: string) => Buffer.from(str, 'base64').toString('binary')
		});
		vi.stubGlobal('Notification', {
			permission: 'default',
			requestPermission: vi.fn().mockResolvedValue('granted')
		});
		vi.stubGlobal('navigator', {
			userAgent: 'Chrome/130.0.0.0',
			maxTouchPoints: 0,
			brave: { isBrave: async () => true },
			serviceWorker: {
				getRegistration: vi.fn().mockResolvedValue(mockReg)
			}
		});

		await expect(subscribeCurrentDevice('AQIDBA')).rejects.toMatchObject({
			name: 'PushClientError',
			code: 'BRAVE_PUSH_DISABLED'
		});
	});

	it('subscribes current device, posts subscription payload, and unsubscribes cleanly', async () => {
		const mockSub = {
			endpoint: 'https://fcm.googleapis.com/fcm/send/device-1',
			toJSON: () => ({
				endpoint: 'https://fcm.googleapis.com/fcm/send/device-1',
				keys: {
					p256dh: 'p256dh-test-key-value-123456',
					auth: 'auth-test-key-value-1234'
				}
			}),
			unsubscribe: vi.fn().mockResolvedValue(true)
		};
		const mockReg = {
			active: true,
			pushManager: {
				getSubscription: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(mockSub),
				subscribe: vi.fn().mockResolvedValue(mockSub)
			}
		};

		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						subscription: {
							id: 'psub-1',
							endpoint: 'https://fcm.googleapis.com/fcm/send/device-1',
							deviceLabel: 'Chrome · macOS',
							lastUsedAt: null,
							createdAt: '2026-12-10T00:00:00.000Z'
						},
						preferences: {
							pushEnabled: true,
							dailyExpenseReminder: true,
							dailyReminderHour: 20,
							paydayReminder: true,
							hMinusLockReminder: true,
							budgetAlertThreshold: 80,
							savingsMilestoneEnabled: true,
							blogUpdatesEnabled: true,
							timezone: 'Asia/Jakarta'
						}
					}),
					{ status: 200 }
				)
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						deletedCount: 1,
						remainingCount: 0,
						pushEnabled: false
					}),
					{ status: 200 }
				)
			);

		vi.stubGlobal('fetch', fetchMock);
		vi.stubGlobal('window', {
			PushManager: function () {},
			Notification: { permission: 'granted' },
			matchMedia: () => ({ matches: false }),
			atob: (str: string) => Buffer.from(str, 'base64').toString('binary')
		});
		vi.stubGlobal('Notification', {
			permission: 'granted',
			requestPermission: vi.fn().mockResolvedValue('granted')
		});
		vi.stubGlobal('navigator', {
			userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0',
			maxTouchPoints: 0,
			serviceWorker: {
				getRegistration: vi.fn().mockResolvedValue(mockReg)
			}
		});

		const subResult = await subscribeCurrentDevice('AQIDBA');
		expect(subResult.subscription.id).toBe('psub-1');
		expect(subResult.preferences.pushEnabled).toBe(true);
		expect(fetchMock).toHaveBeenCalledWith(
			'/api/notifications/subscribe',
			expect.objectContaining({ method: 'POST' })
		);

		const unsubResult = await unsubscribeCurrentDevice();
		expect(unsubResult).toEqual({
			unsubscribed: true,
			deletedCount: 1,
			remainingCount: 0,
			pushEnabled: false
		});
		expect(mockSub.unsubscribe).toHaveBeenCalledTimes(1);

		mockReg.pushManager.getSubscription.mockResolvedValueOnce(null);
		const emptyUnsub = await unsubscribeCurrentDevice();
		expect(emptyUnsub).toEqual({ unsubscribed: false, deletedCount: 0 });
	});

	it('throws PERMISSION_DENIED when Notification permission is denied', async () => {
		vi.stubGlobal('window', {
			PushManager: function () {},
			Notification: { permission: 'denied' },
			matchMedia: () => ({ matches: false })
		});
		vi.stubGlobal('Notification', {
			permission: 'denied',
			requestPermission: vi.fn()
		});
		vi.stubGlobal('navigator', {
			userAgent: 'Chrome/130',
			maxTouchPoints: 0,
			serviceWorker: {}
		});

		try {
			await subscribeCurrentDevice('AQIDBA');
			expect.fail('Expected subscribeCurrentDevice to throw');
		} catch (err) {
			expect(err).toBeInstanceOf(PushClientError);
			expect((err as PushClientError).code).toBe('PERMISSION_DENIED');
		}
	});
});
