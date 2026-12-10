import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { getDb } from '#lib/server/db/index.js';
import { pushSubscription, user, userSettings } from '#lib/server/db/schema.js';
import {
	getInAppNotifications,
	getNotificationPreference,
	upsertPushSubscription
} from '#lib/server/db/notifications.js';
import { sendPushToUser } from './web-push.js';
import {
	dispatchNotificationPush,
	dispatchUnifiedNotification,
	sendTestPushToUser
} from './dispatcher.js';
import { renderNotificationPushMessage, renderTestPushMessage } from './push-messages.js';
import { eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';

function toBase64Url(buf: ArrayBuffer | Uint8Array): string {
	return Buffer.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf))
		.toString('base64')
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
}

async function generateTestVapidKeys() {
	const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
		'sign',
		'verify'
	]);
	const pubJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
	const privJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
	const fromB64Url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

	const uncompressed = Buffer.concat([
		Buffer.from([0x04]),
		fromB64Url(pubJwk.x!),
		fromB64Url(pubJwk.y!)
	]);

	return {
		VAPID_PUBLIC_KEY: toBase64Url(uncompressed),
		VAPID_PRIVATE_KEY: privJwk.d!,
		VAPID_SUBJECT: 'mailto:test@takerin.my.id'
	};
}

async function generateTestClientSubscriptionKeys() {
	const keyPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
		'deriveBits'
	]);
	const pubJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
	const fromB64Url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
	const uncompressed = Buffer.concat([
		Buffer.from([0x04]),
		fromB64Url(pubJwk.x!),
		fromB64Url(pubJwk.y!)
	]);
	const auth = crypto.getRandomValues(new Uint8Array(16));

	return {
		p256dh: toBase64Url(uncompressed),
		auth: toBase64Url(auth)
	};
}

describe('Web Push Engine, Localized Renderer & Dispatcher', () => {
	let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
	let db: ReturnType<typeof getDb>;
	let vapidEnv: Record<string, string>;
	const userId = 'user-webpush-1';

	beforeAll(async () => {
		proxy = await getPlatformProxy<Env>();
		db = getDb(proxy.env.DB);
		vapidEnv = await generateTestVapidKeys();

		const tablesToDrop = [
			'notification_preference',
			'push_subscription',
			'notification_dispatch_log',
			'in_app_notification',
			'app_feedback',
			'admin_invitations',
			'expense',
			'category',
			'income_source',
			'monthly_period',
			'category_template',
			'user_settings',
			'two_factor',
			'verification',
			'account',
			'session',
			'user',
			'health_check'
		];
		for (const table of tablesToDrop) {
			await proxy.env.DB.exec(`DROP TABLE IF EXISTS ${table};`);
		}

		const drizzleDir = path.resolve('drizzle');
		const migrationFiles = fs
			.readdirSync(drizzleDir)
			.filter((file) => file.endsWith('.sql'))
			.sort();

		for (const file of migrationFiles) {
			const migrationSql = fs.readFileSync(path.join(drizzleDir, file), 'utf-8');
			const statements = migrationSql
				.split('--> statement-breakpoint')
				.map((chunk) => chunk.trim())
				.filter(Boolean);

			for (const chunk of statements) {
				const individualStmts = chunk
					.split(';')
					.map((s) => s.trim().replace(/\s+/g, ' '))
					.filter((s) => s.length > 0 && !s.startsWith('--'));
				for (const stmt of individualStmts) {
					await proxy.env.DB.exec(`${stmt};`);
				}
			}
		}
	});

	afterAll(async () => {
		if (proxy) {
			await proxy.dispose();
		}
	});

	beforeEach(async () => {
		await proxy.env.DB.exec('DELETE FROM push_subscription;');
		await proxy.env.DB.exec('DELETE FROM notification_preference;');
		await proxy.env.DB.exec('DELETE FROM user_settings;');
		await proxy.env.DB.exec('DELETE FROM user;');

		const now = new Date();
		await db.insert(user).values({
			id: userId,
			name: 'Sari',
			email: 'sari@example.com',
			emailVerified: true,
			role: 'user',
			twoFactorEnabled: false,
			onboardingCompleted: true,
			createdAt: now,
			updatedAt: now
		});

		await db.insert(userSettings).values({
			id: 'set-wp-1',
			userId,
			payDay: 1,
			language: 'en',
			theme: 'light',
			createdAt: now,
			updatedAt: now
		});
	});

	it('renders bilingual push payloads concurrently without mutating global locale', () => {
		const idMsg = renderNotificationPushMessage('id', {
			type: 'budget_warning',
			data: { categoryName: 'Makan', percentage: 85, remaining: 150000 },
			actionUrl: '/categories'
		});
		const enMsg = renderNotificationPushMessage('en', {
			type: 'budget_warning',
			data: { categoryName: 'Makan', percentage: 85, remaining: 150000 },
			actionUrl: '/categories'
		});

		expect(idMsg.title).toContain('Saldo Kategori Makan');
		expect(idMsg.body).toContain('85%');
		expect(enMsg.title).toContain('Category Balance');
		expect(enMsg.body).toContain('85%');
		expect(renderTestPushMessage('id').title).toBe('Halo dari Takerin!');
		expect(renderTestPushMessage('en').title).toBe('Hello from Takerin!');
	});

	it('encrypts payloads, updates lastUsedAt for 201 deliveries, and prunes 404/410 subscriptions', async () => {
		const keys1 = await generateTestClientSubscriptionKeys();
		const keys2 = await generateTestClientSubscriptionKeys();

		const sub1 = await upsertPushSubscription(proxy.env.DB, {
			userId,
			endpoint: 'https://fcm.googleapis.com/fcm/send/active-device',
			p256dh: keys1.p256dh,
			auth: keys1.auth,
			deviceLabel: 'Chrome · macOS'
		});

		const sub2 = await upsertPushSubscription(proxy.env.DB, {
			userId,
			endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/gone-device',
			p256dh: keys2.p256dh,
			auth: keys2.auth,
			deviceLabel: 'Firefox · Linux'
		});

		const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			const headers = new Headers(init?.headers);
			expect(headers.get('content-encoding')).toBe('aes128gcm');
			expect(headers.get('authorization')).toMatch(/^vapid t=.+, k=.+$/);
			expect(init?.body).toBeInstanceOf(Uint8Array);

			if (url.includes('gone-device')) {
				return new Response('Gone', { status: 410 });
			}
			return new Response(null, { status: 201 });
		}) as unknown as typeof fetch;

		const result = await sendPushToUser(
			proxy.env.DB,
			vapidEnv,
			userId,
			{
				title: 'Test Title',
				body: 'Test Body',
				url: '/dashboard',
				tag: 'test_tag_1'
			},
			mockFetch
		);

		expect(result).toEqual({
			configured: true,
			attempted: 2,
			sent: 1,
			failed: 0,
			removedExpired: 1
		});

		const remainingRows = await db
			.select()
			.from(pushSubscription)
			.where(eq(pushSubscription.userId, userId));
		expect(remainingRows.length).toBe(1);
		expect(remainingRows[0].id).toBe(sub1.subscription.id);
		expect(remainingRows[0].lastUsedAt).not.toBeNull();
		expect(remainingRows.find((r) => r.id === sub2.subscription.id)).toBeUndefined();

		// Now expire the last remaining device (404) -> pushEnabled should flip to false
		const mockAllGoneFetch = vi.fn(
			async () => new Response('Not Found', { status: 404 })
		) as unknown as typeof fetch;
		const cleanupRes = await sendPushToUser(
			proxy.env.DB,
			vapidEnv,
			userId,
			{ title: 'Bye', body: 'Gone' },
			mockAllGoneFetch
		);
		expect(cleanupRes.removedExpired).toBe(1);
		const prefAfterGone = await getNotificationPreference(proxy.env.DB, userId);
		expect(prefAfterGone.pushEnabled).toBe(false);
	});

	it('respects user notification preferences and sends unified in-app + localized English push via dispatcher', async () => {
		const keys = await generateTestClientSubscriptionKeys();
		await upsertPushSubscription(proxy.env.DB, {
			userId,
			endpoint: 'https://fcm.googleapis.com/fcm/send/en-device',
			p256dh: keys.p256dh,
			auth: keys.auth,
			deviceLabel: 'Chrome · Android'
		});

		const mockFetch = vi.fn(
			async () => new Response(null, { status: 201 })
		) as unknown as typeof fetch;

		const skipped = await dispatchNotificationPush(
			proxy.env.DB,
			vapidEnv,
			{
				userId,
				type: 'savings_goal',
				data: { categoryName: 'Tabungan', amount: 500000, allocation: 500000 },
				preferences: {
					pushEnabled: true,
					dailyExpenseReminder: true,
					dailyReminderHour: 20,
					paydayReminder: true,
					hMinusLockReminder: true,
					budgetAlertThreshold: 80,
					savingsMilestoneEnabled: false,
					blogUpdatesEnabled: true,
					timezone: 'Asia/Jakarta'
				}
			},
			mockFetch
		);

		expect(skipped.skippedReason).toBe('preference_disabled');
		expect(mockFetch).not.toHaveBeenCalled();

		const waitUntilPromises: Promise<unknown>[] = [];
		const unified = await dispatchUnifiedNotification(
			proxy.env.DB,
			{
				userId,
				eventKey: 'test_unified_1',
				type: 'budget_warning',
				data: { categoryName: 'Makan', percentage: 85, remaining: 75000 },
				actionUrl: '/categories'
			},
			{
				platformEnv: vapidEnv,
				executionCtx: { waitUntil: (p) => waitUntilPromises.push(p) },
				fetchFn: mockFetch
			}
		);
		await Promise.all(waitUntilPromises);

		expect(unified).toEqual({ created: true, pushScheduled: true, pushAttempted: 0 });
		expect(mockFetch).toHaveBeenCalledTimes(1);
		const feed = await getInAppNotifications(proxy.env.DB, userId);
		expect(feed.items.length).toBe(1);
		expect(feed.items[0].type).toBe('budget_warning');

		const testRes = await sendTestPushToUser(proxy.env.DB, vapidEnv, userId, mockFetch);
		expect(testRes.hasSubscriptions).toBe(true);
		expect(testRes.sent).toBe(1);
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});
});
