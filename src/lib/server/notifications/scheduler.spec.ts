import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { getDb } from '#lib/server/db/index.js';
import {
	category,
	expense,
	monthlyPeriod,
	notificationPreference,
	pushSubscription,
	user,
	userSettings
} from '#lib/server/db/schema.js';
import { getInAppNotifications } from '#lib/server/db/notifications.js';
import {
	addDaysISO,
	clampCronBatchLimit,
	diffDaysISO,
	evaluateScheduledRulesForUser,
	getLocalTimeParts,
	processScheduledNotifications,
	shouldEvaluateUserAtHour
} from './scheduler.js';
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
		VAPID_SUBJECT: 'mailto:cron-test@takerin.my.id'
	};
}

async function generateClientKeys() {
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
	return {
		p256dh: toBase64Url(uncompressed),
		auth: toBase64Url(crypto.getRandomValues(new Uint8Array(16)))
	};
}

describe('Scheduled Notification Timezone & Rule Engine', () => {
	describe('Pure Calendar & Timezone Calculations', () => {
		it('resolves accurate local calendar date and hour across Indonesian and international timezones', () => {
			// 2026-12-03 17:00 UTC -> 00:00 next day in WIB (Asia/Jakarta), 01:00 WITA, 02:00 WIT
			const midnightWibInstant = new Date('2026-12-03T17:00:00.000Z');
			expect(getLocalTimeParts(midnightWibInstant, 'Asia/Jakarta')).toEqual({
				localDateISO: '2026-12-04',
				localHour: 0
			});
			expect(getLocalTimeParts(midnightWibInstant, 'Asia/Makassar')).toEqual({
				localDateISO: '2026-12-04',
				localHour: 1
			});
			expect(getLocalTimeParts(midnightWibInstant, 'Asia/Jayapura')).toEqual({
				localDateISO: '2026-12-04',
				localHour: 2
			});

			// Fallback gracefully on invalid timezone string
			expect(getLocalTimeParts(midnightWibInstant, 'Invalid/Timezone')).toEqual({
				localDateISO: '2026-12-04',
				localHour: 0
			});
		});

		it('handles DST-safe calendar arithmetic and February / day-31 Pay Date clamping', () => {
			expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
			expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
			expect(diffDaysISO('2026-12-07', '2026-12-01')).toBe(6);

			const prefs = {
				pushEnabled: true,
				dailyExpenseReminder: true,
				dailyReminderHour: 20,
				paydayReminder: true,
				hMinusLockReminder: true,
				budgetAlertThreshold: 80 as const,
				savingsMilestoneEnabled: true,
				blogUpdatesEnabled: true,
				timezone: 'Asia/Jakarta'
			};

			// PayDay 31 in non-leap February 2027: clamped cycle starts 2027-02-28
			const febPaydayEvents = evaluateScheduledRulesForUser(
				{
					userId: 'u-feb',
					payDay: 31,
					preferences: prefs,
					localDateISO: '2027-02-28',
					localHour: 9
				},
				{
					startDate: '2027-01-31',
					endDate: '2027-02-27',
					payDay: 31,
					incomeConfirmedAt: new Date('2027-01-31T02:00:00Z')
				},
				false
			);
			expect(febPaydayEvents.map((e) => [e.type, e.eventKey])).toEqual([
				['payday_confirm', 'payday:2027-02-28:day1']
			]);

			// H-2 afternoon (2027-02-26 18:00) and H-1 morning (2027-02-27 09:00) for that Jan->Feb cycle
			const h2Events = evaluateScheduledRulesForUser(
				{
					userId: 'u-feb',
					payDay: 31,
					preferences: prefs,
					localDateISO: '2027-02-26',
					localHour: 18
				},
				{
					startDate: '2027-01-31',
					endDate: '2027-02-27',
					payDay: 31,
					incomeConfirmedAt: new Date('2027-01-31T02:00:00Z')
				},
				false
			);
			expect(h2Events.map((e) => [e.type, e.eventKey])).toEqual([
				['h_minus_two_lock', 'lock_h2:2027-01-31:2027-02-27']
			]);

			const h1Events = evaluateScheduledRulesForUser(
				{
					userId: 'u-feb',
					payDay: 31,
					preferences: prefs,
					localDateISO: '2027-02-27',
					localHour: 9
				},
				{
					startDate: '2027-01-31',
					endDate: '2027-02-27',
					payDay: 31,
					incomeConfirmedAt: new Date('2027-01-31T02:00:00Z')
				},
				false
			);
			expect(h1Events.map((e) => [e.type, e.eventKey])).toEqual([
				['h_minus_one_lock', 'lock_h1:2027-01-31:2027-02-27']
			]);

			// PayDay 29 & 30 in non-leap February 2027 clamp similarly to Feb 28
			for (const payDay of [29, 30]) {
				const nonLeapPayday = evaluateScheduledRulesForUser(
					{
						userId: `u-feb-${payDay}`,
						payDay,
						preferences: prefs,
						localDateISO: '2027-02-28',
						localHour: 9
					},
					null,
					false
				);
				expect(nonLeapPayday.map((e) => [e.type, e.eventKey])).toEqual([
					['payday_confirm', 'payday:2027-02-28:day1']
				]);

				const nonLeapH1 = evaluateScheduledRulesForUser(
					{
						userId: `u-feb-${payDay}`,
						payDay,
						preferences: prefs,
						localDateISO: '2027-02-27',
						localHour: 9
					},
					{
						startDate: `2027-01-${payDay}`,
						endDate: '2027-02-27',
						payDay,
						incomeConfirmedAt: new Date('2027-01-29T02:00:00Z')
					},
					false
				);
				expect(nonLeapH1.map((e) => [e.type, e.eventKey])).toEqual([
					['h_minus_one_lock', `lock_h1:2027-01-${payDay}:2027-02-27`]
				]);
			}

			// Leap-year February 2028: payDay 30/31 clamp to 2028-02-29, lock warnings on Feb 27 (H-2) & Feb 28 (H-1)
			const leapDayPayday = evaluateScheduledRulesForUser(
				{
					userId: 'u-leap',
					payDay: 30,
					preferences: prefs,
					localDateISO: '2028-02-29',
					localHour: 9
				},
				null,
				false
			);
			expect(leapDayPayday.map((e) => [e.type, e.eventKey])).toEqual([
				['payday_confirm', 'payday:2028-02-29:day1']
			]);

			const leapH2 = evaluateScheduledRulesForUser(
				{
					userId: 'u-leap',
					payDay: 30,
					preferences: prefs,
					localDateISO: '2028-02-27',
					localHour: 18
				},
				{
					startDate: '2028-01-30',
					endDate: '2028-02-28',
					payDay: 30,
					incomeConfirmedAt: new Date('2028-01-30T02:00:00Z')
				},
				false
			);
			expect(leapH2.map((e) => [e.type, e.eventKey])).toEqual([
				['h_minus_two_lock', 'lock_h2:2028-01-30:2028-02-28']
			]);

			const leapH1 = evaluateScheduledRulesForUser(
				{
					userId: 'u-leap',
					payDay: 30,
					preferences: prefs,
					localDateISO: '2028-02-28',
					localHour: 9
				},
				{
					startDate: '2028-01-30',
					endDate: '2028-02-28',
					payDay: 30,
					incomeConfirmedAt: new Date('2028-01-30T02:00:00Z')
				},
				false
			);
			expect(leapH1.map((e) => [e.type, e.eventKey])).toEqual([
				['h_minus_one_lock', 'lock_h1:2028-01-30:2028-02-28']
			]);

			// One-time delay shifts H-2/H-1 lock alerts and produces distinct eventKeys (ADR-0017)
			const delayedH2 = evaluateScheduledRulesForUser(
				{
					userId: 'u-delay',
					payDay: 1,
					preferences: prefs,
					localDateISO: '2027-01-03',
					localHour: 18
				},
				{
					startDate: '2026-12-01',
					endDate: '2027-01-04',
					payDay: 1,
					incomeConfirmedAt: new Date('2026-12-01T02:00:00Z'),
					nextPayDateOverride: '2027-01-05',
					payDateConfirmedFor: '2027-01-05'
				},
				false
			);
			expect(delayedH2.map((e) => [e.type, e.eventKey])).toEqual([
				['h_minus_two_lock', 'lock_h2:2026-12-01:2027-01-04']
			]);

			const delayedH1 = evaluateScheduledRulesForUser(
				{
					userId: 'u-delay',
					payDay: 1,
					preferences: prefs,
					localDateISO: '2027-01-04',
					localHour: 9
				},
				{
					startDate: '2026-12-01',
					endDate: '2027-01-04',
					payDay: 1,
					incomeConfirmedAt: new Date('2026-12-01T02:00:00Z'),
					nextPayDateOverride: '2027-01-05',
					payDateConfirmedFor: '2027-01-05'
				},
				false
			);
			expect(delayedH1.map((e) => [e.type, e.eventKey])).toEqual([
				['h_minus_one_lock', 'lock_h1:2026-12-01:2027-01-04']
			]);

			// Cycle day 7 triggers payday reminder, cycle day 8 stops cleanly
			const day7Events = evaluateScheduledRulesForUser(
				{
					userId: 'u-day7',
					payDay: 1,
					preferences: prefs,
					localDateISO: '2026-12-07',
					localHour: 9
				},
				null,
				false
			);
			expect(day7Events.map((e) => [e.type, e.eventKey])).toEqual([
				['payday_confirm', 'payday:2026-12-01:day7']
			]);

			const day8Events = evaluateScheduledRulesForUser(
				{
					userId: 'u-day7',
					payDay: 1,
					preferences: prefs,
					localDateISO: '2026-12-08',
					localHour: 9
				},
				null,
				false
			);
			expect(day8Events).toEqual([]);

			// Shared batch limit clamping checks
			expect(clampCronBatchLimit(null)).toBe(25);
			expect(clampCronBatchLimit('')).toBe(25);
			expect(clampCronBatchLimit('invalid')).toBe(25);
			expect(clampCronBatchLimit('0')).toBe(1);
			expect(clampCronBatchLimit('200')).toBe(50);
			expect(clampCronBatchLimit(30)).toBe(30);
		});

		it('does not trigger false payday reminder when a new user onboarded mid-cycle with confirmed income', () => {
			const prefs = {
				pushEnabled: false,
				dailyExpenseReminder: false,
				dailyReminderHour: 20,
				paydayReminder: true,
				hMinusLockReminder: true,
				budgetAlertThreshold: 80 as const,
				savingsMilestoneEnabled: true,
				blogUpdatesEnabled: true,
				timezone: 'Asia/Jakarta'
			};

			// PayDay is 1, user completed onboarding on Dec 3 with confirmed income -> startDate = 2026-12-03 >= 2026-12-01
			const events = evaluateScheduledRulesForUser(
				{
					userId: 'u-mid',
					payDay: 1,
					preferences: prefs,
					localDateISO: '2026-12-04',
					localHour: 9
				},
				{
					startDate: '2026-12-03',
					endDate: '2026-12-31',
					payDay: 1,
					incomeConfirmedAt: new Date('2026-12-03T05:00:00Z')
				},
				false
			);
			expect(events).toEqual([]);

			expect(shouldEvaluateUserAtHour(14, prefs)).toBe(false);
			expect(shouldEvaluateUserAtHour(9, prefs)).toBe(true);
		});
	});

	describe('D1 Batch Processing Integration (Miniflare)', () => {
		let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
		let db: ReturnType<typeof getDb>;
		let vapidEnv: Record<string, string>;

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
			for (const table of [
				'notification_dispatch_log',
				'in_app_notification',
				'notification_preference',
				'push_subscription',
				'expense',
				'category',
				'monthly_period',
				'user_settings',
				'user'
			]) {
				await proxy.env.DB.exec(`DELETE FROM ${table};`);
			}
		});

		it('dispatches lazy payday day-3 + daily reminders idempotently, excludes admin/non-onboarded, and paginates cursors', async () => {
			const now = new Date();
			const subKeys = await generateClientKeys();

			await db.insert(user).values([
				{
					id: 'u-1-unconfirmed',
					name: 'Andi Lazy Cycle',
					email: 'andi@example.com',
					emailVerified: true,
					role: 'user',
					twoFactorEnabled: false,
					onboardingCompleted: true,
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'u-2-confirmed',
					name: 'Budi Confirmed',
					email: 'budi@example.com',
					emailVerified: true,
					role: 'user',
					twoFactorEnabled: false,
					onboardingCompleted: true,
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'u-3-admin',
					name: 'Admin User',
					email: 'admin@example.com',
					emailVerified: true,
					role: 'admin',
					twoFactorEnabled: false,
					onboardingCompleted: true,
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'u-4-draft',
					name: 'Not Onboarded',
					email: 'draft@example.com',
					emailVerified: true,
					role: 'user',
					twoFactorEnabled: false,
					onboardingCompleted: false,
					createdAt: now,
					updatedAt: now
				}
			]);

			await db.insert(userSettings).values([
				{
					id: 'set-u1',
					userId: 'u-1-unconfirmed',
					payDay: 1,
					language: 'id',
					theme: 'light',
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'set-u2',
					userId: 'u-2-confirmed',
					payDay: 1,
					language: 'en',
					theme: 'light',
					createdAt: now,
					updatedAt: now
				}
			]);

			await db.insert(notificationPreference).values([
				{
					id: 'np-u1',
					userId: 'u-1-unconfirmed',
					pushEnabled: true,
					dailyExpenseReminder: true,
					dailyReminderHour: 20,
					paydayReminder: true,
					hMinusLockReminder: true,
					budgetAlertThreshold: 80,
					savingsMilestoneEnabled: true,
					blogUpdatesEnabled: true,
					timezone: 'Asia/Jakarta',
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'np-u2',
					userId: 'u-2-confirmed',
					pushEnabled: false,
					dailyExpenseReminder: true,
					dailyReminderHour: 20,
					paydayReminder: true,
					hMinusLockReminder: true,
					budgetAlertThreshold: 80,
					savingsMilestoneEnabled: true,
					blogUpdatesEnabled: true,
					timezone: 'Asia/Jakarta',
					createdAt: now,
					updatedAt: now
				}
			]);

			await db.insert(pushSubscription).values({
				id: 'psub-u1',
				userId: 'u-1-unconfirmed',
				endpoint: 'https://fcm.googleapis.com/fcm/send/u1-device',
				p256dh: subKeys.p256dh,
				auth: subKeys.auth,
				deviceLabel: 'Chrome · Android',
				createdAt: now,
				updatedAt: now
			});

			// u-1 still has November active period (lazy transition hasn't run yet for Dec!)
			// u-2 already has confirmed December active period with an expense on Dec 3
			await db.insert(monthlyPeriod).values([
				{
					id: 'per-u1-nov',
					userId: 'u-1-unconfirmed',
					startDate: '2026-11-01',
					endDate: '2026-11-30',
					payDay: 1,
					totalIncome: 5000000,
					status: 'active',
					incomeConfirmedAt: new Date('2026-11-01T02:00:00Z'),
					createdAt: now
				},
				{
					id: 'per-u2-dec',
					userId: 'u-2-confirmed',
					startDate: '2026-12-01',
					endDate: '2026-12-31',
					payDay: 1,
					totalIncome: 5000000,
					status: 'active',
					incomeConfirmedAt: new Date('2026-12-01T03:00:00Z'),
					createdAt: now
				}
			]);

			await db.insert(category).values({
				id: 'cat-u2-food',
				userId: 'u-2-confirmed',
				periodId: 'per-u2-dec',
				name: 'Food',
				percentage: 100,
				isSavings: false,
				status: 'active',
				createdAt: now,
				updatedAt: now
			});

			await db.insert(expense).values({
				id: 'exp-u2-dec3',
				userId: 'u-2-confirmed',
				periodId: 'per-u2-dec',
				categoryId: 'cat-u2-food',
				name: 'Lunch',
				amount: 35000,
				date: '2026-12-03',
				createdAt: now,
				updatedAt: now
			});

			const mockFetch = vi.fn(
				async () => new Response(null, { status: 201 })
			) as unknown as typeof fetch;

			// 1. Morning 09:00 WIB on 2026-12-03 (day 3 of Dec cycle), test cursor pagination with limit=1
			const morningInstant = new Date('2026-12-03T02:00:00.000Z');
			const page1 = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				limit: 1,
				now: morningInstant,
				fetchFn: mockFetch
			});
			expect(page1.processedUsers).toBe(1);
			expect(page1.triggeredNotifications).toBe(1);
			expect(page1.pushScheduled).toBe(1);
			expect(page1.hasMore).toBe(true);
			expect(page1.nextCursor).toBe('u-1-unconfirmed');

			const page2 = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				cursor: page1.nextCursor,
				limit: 1,
				now: morningInstant,
				fetchFn: mockFetch
			});
			expect(page2.processedUsers).toBe(1);
			expect(page2.triggeredNotifications).toBe(0); // u-2 is already confirmed
			expect(page2.hasMore).toBe(false);
			expect(page2.nextCursor).toBeNull();

			// Re-running morning instant is idempotent
			const replay = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				limit: 25,
				now: morningInstant,
				fetchFn: mockFetch
			});
			expect(replay.processedUsers).toBe(2); // admin & draft excluded
			expect(replay.triggeredNotifications).toBe(0);

			// 2. Evening 20:00 WIB on 2026-12-03: u-1 has 0 expenses -> triggered; u-2 has expense -> skipped
			const eveningInstant = new Date('2026-12-03T13:00:00.000Z');
			const eveningRes = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				limit: 25,
				now: eveningInstant,
				fetchFn: mockFetch
			});
			expect(eveningRes.triggeredNotifications).toBe(1);
			expect(eveningRes.pushScheduled).toBe(1);

			const u1Feed = await getInAppNotifications(proxy.env.DB, 'u-1-unconfirmed');
			expect(u1Feed.items.map((i) => i.type)).toEqual(['daily_reminder', 'payday_confirm']);
			expect(u1Feed.items[1].data.dayCount).toBe(3);

			const u2Feed = await getInAppNotifications(proxy.env.DB, 'u-2-confirmed');
			expect(u2Feed.items.length).toBe(0);
			expect(mockFetch).toHaveBeenCalledTimes(2);
		});

		it('dispatches H-2 and H-1 lock warnings from D1 period snapshots at exact local hours', async () => {
			const now = new Date();
			const subKeys = await generateClientKeys();

			await db.insert(user).values({
				id: 'u-lock-test',
				name: 'Dina Lock Warning',
				email: 'dina@example.com',
				emailVerified: true,
				role: 'user',
				twoFactorEnabled: false,
				onboardingCompleted: true,
				createdAt: now,
				updatedAt: now
			});

			await db.insert(userSettings).values({
				id: 'set-lock',
				userId: 'u-lock-test',
				payDay: 1,
				language: 'id',
				theme: 'light',
				createdAt: now,
				updatedAt: now
			});

			await db.insert(notificationPreference).values({
				id: 'np-lock',
				userId: 'u-lock-test',
				pushEnabled: true,
				dailyExpenseReminder: false,
				dailyReminderHour: 20,
				paydayReminder: false,
				hMinusLockReminder: true,
				budgetAlertThreshold: 80,
				savingsMilestoneEnabled: false,
				blogUpdatesEnabled: false,
				timezone: 'Asia/Jakarta',
				createdAt: now,
				updatedAt: now
			});

			await db.insert(pushSubscription).values({
				id: 'psub-lock',
				userId: 'u-lock-test',
				endpoint: 'https://fcm.googleapis.com/fcm/send/lock-device',
				p256dh: subKeys.p256dh,
				auth: subKeys.auth,
				deviceLabel: 'Chrome · Desktop',
				createdAt: now,
				updatedAt: now
			});

			await db.insert(monthlyPeriod).values({
				id: 'per-lock-dec',
				userId: 'u-lock-test',
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				totalIncome: 6000000,
				status: 'active',
				incomeConfirmedAt: new Date('2026-12-01T02:00:00Z'),
				createdAt: now
			});

			const mockFetch = vi.fn(
				async () => new Response(null, { status: 201 })
			) as unknown as typeof fetch;

			// 2026-12-30 18:00 WIB -> 2026-12-30T11:00:00Z triggers H-2 warning
			const h2Res = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				limit: 25,
				now: new Date('2026-12-30T11:00:00.000Z'),
				fetchFn: mockFetch
			});
			expect(h2Res.triggeredNotifications).toBe(1);
			expect(h2Res.pushScheduled).toBe(1);
			expect(h2Res.pushAttempted).toBe(1);

			// 2026-12-31 09:00 WIB -> 2026-12-31T02:00:00Z triggers H-1 warning
			const h1Res = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				limit: 25,
				now: new Date('2026-12-31T02:00:00.000Z'),
				fetchFn: mockFetch
			});
			expect(h1Res.triggeredNotifications).toBe(1);
			expect(h1Res.pushScheduled).toBe(1);
			expect(h1Res.pushAttempted).toBe(1);

			const feed = await getInAppNotifications(proxy.env.DB, 'u-lock-test');
			const pairs = feed.items.map((i) => [i.type, i.actionUrl]);
			expect(pairs).toHaveLength(2);
			expect(pairs).toContainEqual(['h_minus_two_lock', '/incomes']);
			expect(pairs).toContainEqual(['h_minus_one_lock', '/dashboard']);
			expect(mockFetch).toHaveBeenCalledTimes(2);
		});

		it('stops a batch cleanly at maxPushFetches and resumes remaining users on the next cursor page', async () => {
			const now = new Date();
			const subKeys = await generateClientKeys();

			await db.insert(user).values([
				{
					id: 'u-cap-1',
					name: 'Cap User 1',
					email: 'cap1@example.com',
					emailVerified: true,
					role: 'user',
					twoFactorEnabled: false,
					onboardingCompleted: true,
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'u-cap-2',
					name: 'Cap User 2',
					email: 'cap2@example.com',
					emailVerified: true,
					role: 'user',
					twoFactorEnabled: false,
					onboardingCompleted: true,
					createdAt: now,
					updatedAt: now
				}
			]);

			await db.insert(userSettings).values([
				{
					id: 'set-cap-1',
					userId: 'u-cap-1',
					payDay: 1,
					language: 'id',
					theme: 'light',
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'set-cap-2',
					userId: 'u-cap-2',
					payDay: 1,
					language: 'id',
					theme: 'light',
					createdAt: now,
					updatedAt: now
				}
			]);

			await db.insert(notificationPreference).values([
				{
					id: 'np-cap-1',
					userId: 'u-cap-1',
					pushEnabled: true,
					dailyExpenseReminder: false,
					dailyReminderHour: 20,
					paydayReminder: true,
					hMinusLockReminder: false,
					budgetAlertThreshold: 80,
					savingsMilestoneEnabled: false,
					blogUpdatesEnabled: false,
					timezone: 'Asia/Jakarta',
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'np-cap-2',
					userId: 'u-cap-2',
					pushEnabled: true,
					dailyExpenseReminder: false,
					dailyReminderHour: 20,
					paydayReminder: true,
					hMinusLockReminder: false,
					budgetAlertThreshold: 80,
					savingsMilestoneEnabled: false,
					blogUpdatesEnabled: false,
					timezone: 'Asia/Jakarta',
					createdAt: now,
					updatedAt: now
				}
			]);

			await db.insert(pushSubscription).values([
				{
					id: 'psub-cap-1',
					userId: 'u-cap-1',
					endpoint: 'https://fcm.googleapis.com/fcm/send/cap-1',
					p256dh: subKeys.p256dh,
					auth: subKeys.auth,
					deviceLabel: 'Chrome · Android',
					createdAt: now,
					updatedAt: now
				},
				{
					id: 'psub-cap-2',
					userId: 'u-cap-2',
					endpoint: 'https://fcm.googleapis.com/fcm/send/cap-2',
					p256dh: subKeys.p256dh,
					auth: subKeys.auth,
					deviceLabel: 'Chrome · Android',
					createdAt: now,
					updatedAt: now
				}
			]);

			const mockFetch = vi.fn(
				async () => new Response(null, { status: 201 })
			) as unknown as typeof fetch;

			// 2026-12-01 09:00 WIB -> both users eligible for payday day 1, limit=25, cap=1
			const morningInstant = new Date('2026-12-01T02:00:00.000Z');
			const page1 = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				limit: 25,
				maxPushFetches: 1,
				now: morningInstant,
				fetchFn: mockFetch
			});

			expect(page1.processedUsers).toBe(2);
			expect(page1.matchedHourUsers).toBe(1);
			expect(page1.triggeredNotifications).toBe(1);
			expect(page1.pushAttempted).toBe(1);
			expect(page1.hasMore).toBe(true);
			expect(page1.nextCursor).toBe('u-cap-1');

			const page2 = await processScheduledNotifications(proxy.env.DB, vapidEnv, {
				cursor: page1.nextCursor,
				limit: 25,
				maxPushFetches: 1,
				now: morningInstant,
				fetchFn: mockFetch
			});

			expect(page2.processedUsers).toBe(1);
			expect(page2.matchedHourUsers).toBe(1);
			expect(page2.triggeredNotifications).toBe(1);
			expect(page2.pushAttempted).toBe(1);
			expect(page2.hasMore).toBe(false);
			expect(page2.nextCursor).toBeNull();
			expect(mockFetch).toHaveBeenCalledTimes(2);
		});

		it('shifts H-2/H-1 warnings to Dec 30/31 and fires payday_confirm day 1 on Jan 1 for 28 -> 1 transition', async () => {
			const basePrefs = {
				pushEnabled: false,
				dailyExpenseReminder: false,
				dailyReminderHour: 20,
				paydayReminder: true,
				hMinusLockReminder: true,
				budgetAlertThreshold: 80 as const,
				savingsMilestoneEnabled: false,
				blogUpdatesEnabled: false,
				timezone: 'Asia/Jakarta'
			};
			const activePeriod = {
				startDate: '2026-11-28',
				endDate: '2026-12-27',
				payDay: 28,
				incomeConfirmedAt: new Date('2026-12-18T03:58:20.000Z')
			};

			// Dec 26 18:00 & Dec 27 09:00 must NOT fire premature lock warnings because target payDay is 1 (extends to Dec 31)
			expect(
				evaluateScheduledRulesForUser(
					{
						userId: 'u-tr',
						payDay: 1,
						preferences: basePrefs,
						localDateISO: '2026-12-26',
						localHour: 18
					},
					activePeriod,
					false
				)
			).toEqual([]);
			expect(
				evaluateScheduledRulesForUser(
					{
						userId: 'u-tr',
						payDay: 1,
						preferences: basePrefs,
						localDateISO: '2026-12-27',
						localHour: 9
					},
					activePeriod,
					false
				)
			).toEqual([]);

			// Dec 30 18:00 fires H-2 lock pointing to Dec 31
			const dec30Events = evaluateScheduledRulesForUser(
				{
					userId: 'u-tr',
					payDay: 1,
					preferences: basePrefs,
					localDateISO: '2026-12-30',
					localHour: 18
				},
				activePeriod,
				false
			);
			expect(dec30Events.map((e) => [e.type, e.data.lockDate])).toEqual([
				['h_minus_two_lock', '2026-12-31']
			]);

			// Dec 31 09:00 fires H-1 lock pointing to Dec 31
			const dec31Events = evaluateScheduledRulesForUser(
				{
					userId: 'u-tr',
					payDay: 1,
					preferences: basePrefs,
					localDateISO: '2026-12-31',
					localHour: 9
				},
				activePeriod,
				false
			);
			expect(dec31Events.map((e) => [e.type, e.data.endDate])).toEqual([
				['h_minus_one_lock', '2026-12-31']
			]);

			// Jan 1, 2027 09:00 fires payday_confirm day 1 even before user opens the app
			const jan1Events = evaluateScheduledRulesForUser(
				{
					userId: 'u-tr',
					payDay: 1,
					preferences: basePrefs,
					localDateISO: '2027-01-01',
					localHour: 9
				},
				activePeriod,
				false
			);
			expect(jan1Events.map((e) => [e.type, e.eventKey, e.data.dayCount])).toEqual([
				['payday_confirm', 'payday:2027-01-01:day1', 1]
			]);
		});

		it('keeps only daily_reminder and suppresses payday_confirm and H-2/H-1 lock alerts in no_income mode', () => {
			const basePrefs = {
				pushEnabled: true,
				dailyExpenseReminder: true,
				dailyReminderHour: 20,
				paydayReminder: true,
				hMinusLockReminder: true,
				budgetAlertThreshold: 80 as const,
				savingsMilestoneEnabled: true,
				blogUpdatesEnabled: true,
				timezone: 'Asia/Jakarta'
			};

			const noIncomePeriod = {
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				incomeMode: 'no_income' as const,
				incomeConfirmedAt: null
			};

			// H-2 at 18:00 -> suppressed
			expect(
				evaluateScheduledRulesForUser(
					{
						userId: 'u-ni',
						payDay: 1,
						incomeMode: 'no_income',
						preferences: basePrefs,
						localDateISO: '2026-12-30',
						localHour: 18
					},
					noIncomePeriod,
					false
				)
			).toEqual([]);

			// H-1 / payday 09:00 -> suppressed
			expect(
				evaluateScheduledRulesForUser(
					{
						userId: 'u-ni',
						payDay: 1,
						incomeMode: 'no_income',
						preferences: basePrefs,
						localDateISO: '2026-12-31',
						localHour: 9
					},
					noIncomePeriod,
					false
				)
			).toEqual([]);
			expect(
				evaluateScheduledRulesForUser(
					{
						userId: 'u-ni',
						payDay: 1,
						incomeMode: 'no_income',
						preferences: basePrefs,
						localDateISO: '2027-01-01',
						localHour: 9
					},
					noIncomePeriod,
					false
				)
			).toEqual([]);

			// Daily reminder at 20:00 -> still active
			const dailyEvents = evaluateScheduledRulesForUser(
				{
					userId: 'u-ni',
					payDay: 1,
					incomeMode: 'no_income',
					preferences: basePrefs,
					localDateISO: '2026-12-30',
					localHour: 20
				},
				noIncomePeriod,
				false
			);
			expect(dailyEvents.map((e) => e.type)).toEqual(['daily_reminder']);
		});
	});
});
