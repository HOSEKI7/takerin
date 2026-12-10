import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { getDb } from './index';
import { user, monthlyPeriod, category, expense } from './schema';
import {
	createInAppNotification,
	getInAppNotifications,
	markInAppNotificationRead,
	markAllInAppNotificationsRead,
	tryClaimNotificationDispatch,
	getNotificationPreference,
	upsertNotificationPreference,
	upsertPushSubscription,
	listUserPushSubscriptionItems,
	getUserPushSubscriptions,
	deletePushSubscription
} from './notifications';
import { evaluateExpenseNotifications } from '#lib/server/notifications/budget-evaluator.js';
import fs from 'node:fs';
import path from 'node:path';

describe('Notifications D1 Operations & Budget Evaluator', () => {
	let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
	let db: ReturnType<typeof getDb>;
	const userA = 'user-notif-a';
	const userB = 'user-notif-b';
	const periodId = 'period-notif-1';
	const foodCatId = 'cat-notif-food';
	const savingsCatId = 'cat-notif-savings';

	beforeAll(async () => {
		proxy = await getPlatformProxy<Env>();
		db = getDb(proxy.env.DB);

		await proxy.env.DB.exec('DROP TABLE IF EXISTS notification_preference;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS push_subscription;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS notification_dispatch_log;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS in_app_notification;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS app_feedback;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS admin_invitations;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS expense;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS category;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS income_source;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS monthly_period;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS category_template;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS user_settings;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS two_factor;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS verification;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS account;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS session;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS user;');
		await proxy.env.DB.exec('DROP TABLE IF EXISTS health_check;');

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
		await proxy.env.DB.exec('DELETE FROM notification_preference;');
		await proxy.env.DB.exec('DELETE FROM push_subscription;');
		await proxy.env.DB.exec('DELETE FROM notification_dispatch_log;');
		await proxy.env.DB.exec('DELETE FROM in_app_notification;');
		await proxy.env.DB.exec('DELETE FROM expense;');
		await proxy.env.DB.exec('DELETE FROM category;');
		await proxy.env.DB.exec('DELETE FROM monthly_period;');
		await proxy.env.DB.exec('DELETE FROM user;');

		const now = new Date();
		await db.insert(user).values([
			{
				id: userA,
				name: 'Andi',
				email: 'andi@example.com',
				emailVerified: true,
				role: 'user',
				twoFactorEnabled: false,
				onboardingCompleted: true,
				createdAt: now,
				updatedAt: now
			},
			{
				id: userB,
				name: 'Budi',
				email: 'budi@example.com',
				emailVerified: true,
				role: 'user',
				twoFactorEnabled: false,
				onboardingCompleted: true,
				createdAt: now,
				updatedAt: now
			}
		]);

		await db.insert(monthlyPeriod).values({
			id: periodId,
			userId: userA,
			startDate: '2026-12-01',
			endDate: '2026-12-31',
			payDay: 1,
			totalIncome: 1000000,
			status: 'active',
			createdAt: now
		});

		await db.insert(category).values([
			{
				id: foodCatId,
				userId: userA,
				periodId,
				name: 'Makan & Minum',
				percentage: 50, // allocation = 500.000
				isSavings: false,
				status: 'active',
				createdAt: now,
				updatedAt: now
			},
			{
				id: savingsCatId,
				userId: userA,
				periodId,
				name: 'Tabungan Darurat',
				percentage: 50, // allocation = 500.000
				isSavings: true,
				status: 'active',
				createdAt: now,
				updatedAt: now
			}
		]);
	});

	it('creates notifications, counts unread, and isolates read mutations per user', async () => {
		const n1 = await createInAppNotification(proxy.env.DB, {
			userId: userA,
			type: 'budget_warning',
			data: { categoryName: 'Makan & Minum', percentage: 82, remaining: 90000 },
			actionUrl: '/categories'
		});
		const n2 = await createInAppNotification(proxy.env.DB, {
			userId: userA,
			type: 'savings_goal',
			data: { categoryName: 'Tabungan Darurat', amount: 500000, allocation: 500000 },
			actionUrl: '/dashboard'
		});

		const feedBefore = await getInAppNotifications(proxy.env.DB, userA);
		expect(feedBefore.unreadCount).toBe(2);
		expect(feedBefore.items).toHaveLength(2);

		// Another user cannot mark userA's notification read
		const crossUserAttempt = await markInAppNotificationRead(proxy.env.DB, userB, n1.id);
		expect(crossUserAttempt.updated).toBe(false);

		const singleMark = await markInAppNotificationRead(proxy.env.DB, userA, n1.id);
		expect(singleMark.updated).toBe(true);

		const feedMid = await getInAppNotifications(proxy.env.DB, userA);
		expect(feedMid.unreadCount).toBe(1);

		const markAll = await markAllInAppNotificationsRead(proxy.env.DB, userA);
		expect(markAll.count).toBe(1);

		const feedAfter = await getInAppNotifications(proxy.env.DB, userA);
		expect(feedAfter.unreadCount).toBe(0);
		expect(feedAfter.items.find((i) => i.id === n2.id)?.readAt).not.toBeNull();
	});

	it('enforces idempotent event claims per user', async () => {
		expect(await tryClaimNotificationDispatch(proxy.env.DB, userA, 'budget_80:c1:p1')).toBe(true);
		expect(await tryClaimNotificationDispatch(proxy.env.DB, userA, 'budget_80:c1:p1')).toBe(false);
		expect(await tryClaimNotificationDispatch(proxy.env.DB, userB, 'budget_80:c1:p1')).toBe(true);
	});

	it('evaluates regular category thresholds (healthy & 79.5% -> 80% warning -> 100% exact -> over-budget) without duplicates', async () => {
		const now = new Date();

		// 1. Healthy & borderline 79.5% (397.500 / 500.000): must NOT trigger 80% warning prematurely
		await db.insert(expense).values({
			id: 'exp-1',
			userId: userA,
			periodId,
			categoryId: foodCatId,
			name: 'Sarapan',
			amount: 397500,
			date: '2026-12-05',
			createdAt: now,
			updatedAt: now
		});

		const borderlineRes = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: foodCatId,
			expenseName: 'Sarapan',
			amount: 397500
		});
		expect(borderlineRes.notificationCreated).toBe(false);
		expect(borderlineRes.flashToast.variant).toBe('success');
		expect(borderlineRes.flashToast.titleKey).toBe('notifications.toast.expenseSavedTitle');

		// 2. Warning (>=80%): +12.500 -> 410k / 500k = 82%
		await db.insert(expense).values({
			id: 'exp-2',
			userId: userA,
			periodId,
			categoryId: foodCatId,
			name: 'Makan Malam',
			amount: 12500,
			date: '2026-12-06',
			createdAt: now,
			updatedAt: now
		});

		const warningRes1 = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: foodCatId,
			expenseName: 'Makan Malam',
			amount: 12500
		});
		expect(warningRes1.notificationCreated).toBe(true);
		expect(warningRes1.flashToast.variant).toBe('warning');
		expect(warningRes1.flashToast.titleKey).toBe('notifications.toast.expenseSavedWarningTitle');

		// 3. Exact 100% (+90k -> 500k / 500k, balance === 0) stays warning without over-budget alert
		await db.insert(expense).values({
			id: 'exp-3',
			userId: userA,
			periodId,
			categoryId: foodCatId,
			name: 'Kopi',
			amount: 90000,
			date: '2026-12-07',
			createdAt: now,
			updatedAt: now
		});

		const exactRes = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: foodCatId,
			expenseName: 'Kopi',
			amount: 90000
		});
		expect(exactRes.notificationCreated).toBe(false);
		expect(exactRes.flashToast.variant).toBe('warning');
		expect(exactRes.flashToast.titleKey).toBe('notifications.toast.expenseSavedWarningTitle');

		// 4. Exceeds allocation (+40k -> 540k / 500k = 108%, balance < 0)
		await db.insert(expense).values({
			id: 'exp-4',
			userId: userA,
			periodId,
			categoryId: foodCatId,
			name: 'Traktiran',
			amount: 40000,
			date: '2026-12-08',
			createdAt: now,
			updatedAt: now
		});

		const overRes = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: foodCatId,
			expenseName: 'Traktiran',
			amount: 40000
		});
		expect(overRes.notificationCreated).toBe(true);
		expect(overRes.flashToast.titleKey).toBe('notifications.toast.expenseSavedOverBudgetTitle');

		const feed = await getInAppNotifications(proxy.env.DB, userA);
		expect(feed.items.map((i) => i.type)).toEqual(['budget_exceeded', 'budget_warning']);
	});

	it('evaluates savings appreciation, update copy, and one-time 100% savings milestone celebration', async () => {
		const now = new Date();

		// 1. Partial savings: 250k / 500k = 50%
		await db.insert(expense).values({
			id: 'exp-sav-1',
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			name: 'Setor Tabungan 1',
			amount: 250000,
			date: '2026-12-05',
			createdAt: now,
			updatedAt: now
		});

		const progressRes = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			expenseName: 'Setor Tabungan 1',
			amount: 250000
		});
		expect(progressRes.notificationCreated).toBe(false);
		expect(progressRes.flashToast.variant).toBe('milestone');
		expect(progressRes.flashToast.celebrate).toBe(false);
		expect(progressRes.flashToast.titleKey).toBe('notifications.toast.savingsAddedTitle');

		// 1b. Updating partial savings uses neutral update copy instead of "Tabungan bertambah!"
		const updatePartialRes = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			expenseName: 'Setor Tabungan 1',
			amount: 200000,
			isUpdate: true
		});
		expect(updatePartialRes.flashToast.titleKey).toBe('notifications.toast.expenseUpdatedTitle');
		expect(updatePartialRes.flashToast.descriptionKey).toBe(
			'notifications.toast.savingsUpdatedDesc'
		);

		// 2. Reaches 100%: +250k -> 500k / 500k
		await db.insert(expense).values({
			id: 'exp-sav-2',
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			name: 'Setor Tabungan 2',
			amount: 250000,
			date: '2026-12-06',
			createdAt: now,
			updatedAt: now
		});

		const goalRes = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			expenseName: 'Setor Tabungan 2',
			amount: 250000
		});
		expect(goalRes.notificationCreated).toBe(true);
		expect(goalRes.flashToast.variant).toBe('milestone');
		expect(goalRes.flashToast.celebrate).toBe(true);
		expect(goalRes.flashToast.titleKey).toBe('notifications.toast.savingsGoalReachedTitle');

		// 3. Subsequent savings contribution (>100%) appreciates without duplicating goal notification
		await db.insert(expense).values({
			id: 'exp-sav-3',
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			name: 'Bonus Tabungan',
			amount: 50000,
			date: '2026-12-07',
			createdAt: now,
			updatedAt: now
		});

		const extraRes = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			expenseName: 'Bonus Tabungan',
			amount: 50000
		});
		expect(extraRes.notificationCreated).toBe(false);
		expect(extraRes.flashToast.celebrate).toBe(false);
		expect(extraRes.flashToast.titleKey).toBe('notifications.toast.savingsAddedTitle');
	});

	it('manages push subscriptions, device ownership transfer, and notification preferences', async () => {
		const defaultPref = await getNotificationPreference(proxy.env.DB, userA);
		expect(defaultPref.pushEnabled).toBe(false);
		expect(defaultPref.budgetAlertThreshold).toBe(80);

		const subA = await upsertPushSubscription(proxy.env.DB, {
			userId: userA,
			endpoint: 'https://fcm.googleapis.com/fcm/send/shared-device',
			p256dh: 'p256dh-key-alpha-123456',
			auth: 'auth-key-alpha-1234',
			deviceLabel: 'Chrome · macOS',
			timezone: 'Asia/Makassar'
		});
		expect(subA.preferences.pushEnabled).toBe(true);
		expect(subA.preferences.timezone).toBe('Asia/Makassar');

		const itemsA = await listUserPushSubscriptionItems(proxy.env.DB, userA);
		expect(itemsA.length).toBe(1);
		expect((itemsA[0] as unknown as Record<string, unknown>).p256dh).toBeUndefined();

		// Same browser endpoint re-registered by userB transfers ownership cleanly
		await upsertPushSubscription(proxy.env.DB, {
			userId: userB,
			endpoint: 'https://fcm.googleapis.com/fcm/send/shared-device',
			p256dh: 'p256dh-key-beta-1234567',
			auth: 'auth-key-beta-1234',
			deviceLabel: 'Chrome · Windows'
		});
		expect((await getUserPushSubscriptions(proxy.env.DB, userA)).length).toBe(0);
		expect((await getUserPushSubscriptions(proxy.env.DB, userB)).length).toBe(1);

		const deletedB = await deletePushSubscription(proxy.env.DB, userB, {
			endpoint: 'https://fcm.googleapis.com/fcm/send/shared-device'
		});
		expect(deletedB.deletedCount).toBe(1);
		expect(deletedB.remainingCount).toBe(0);
		expect(deletedB.pushEnabled).toBe(false);

		const updatedPref = await upsertNotificationPreference(proxy.env.DB, userA, {
			budgetAlertThreshold: 75,
			dailyReminderHour: 21,
			savingsMilestoneEnabled: false
		});
		expect(updatedPref.budgetAlertThreshold).toBe(75);
		expect(updatedPref.dailyReminderHour).toBe(21);
		expect(updatedPref.savingsMilestoneEnabled).toBe(false);
	});

	it('respects custom budgetAlertThreshold (75% and 0=disabled) and savingsMilestoneEnabled=false in evaluator', async () => {
		const now = new Date();

		// Custom 75% threshold triggers at exactly 375k / 500k (75%)
		await upsertNotificationPreference(proxy.env.DB, userA, {
			budgetAlertThreshold: 75,
			savingsMilestoneEnabled: false
		});

		await db.insert(expense).values({
			id: 'exp-thresh-75',
			userId: userA,
			periodId,
			categoryId: foodCatId,
			name: 'Belanja 75%',
			amount: 375000,
			date: '2026-12-08',
			createdAt: now,
			updatedAt: now
		});

		const warn75 = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: foodCatId,
			expenseName: 'Belanja 75%',
			amount: 375000
		});
		expect(warn75.notificationCreated).toBe(true);
		expect(warn75.flashToast.variant).toBe('warning');

		// Turn budget alerts off (0) -> over-budget will not create notification
		await upsertNotificationPreference(proxy.env.DB, userA, { budgetAlertThreshold: 0 });
		await db.insert(expense).values({
			id: 'exp-thresh-off',
			userId: userA,
			periodId,
			categoryId: foodCatId,
			name: 'Belanja Over',
			amount: 200000,
			date: '2026-12-09',
			createdAt: now,
			updatedAt: now
		});

		const overOff = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: foodCatId,
			expenseName: 'Belanja Over',
			amount: 200000
		});
		expect(overOff.notificationCreated).toBe(false);
		expect(overOff.flashToast.variant).toBe('success');

		// Savings milestone disabled -> hitting 100% skips persistent milestone notification & confetti
		await db.insert(expense).values({
			id: 'exp-sav-disabled',
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			name: 'Tabungan Penuh',
			amount: 500000,
			date: '2026-12-09',
			createdAt: now,
			updatedAt: now
		});
		const savOff = await evaluateExpenseNotifications(proxy.env.DB, {
			userId: userA,
			periodId,
			categoryId: savingsCatId,
			expenseName: 'Tabungan Penuh',
			amount: 500000
		});
		expect(savOff.notificationCreated).toBe(false);
		expect(savOff.flashToast.celebrate).toBe(false);
	});
});
