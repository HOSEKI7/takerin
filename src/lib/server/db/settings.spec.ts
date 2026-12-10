import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { getDb } from './index';
import {
	user,
	userSettings,
	monthlyPeriod,
	category,
	expense,
	session,
	account,
	appFeedback,
	adminInvitations,
	verification,
	twoFactor,
	incomeSource,
	inAppNotification,
	notificationDispatchLog,
	pushSubscription,
	notificationPreference
} from './schema';
import {
	getUserSettingsWithProfile,
	updateUserProfile,
	updateUserSettings,
	getAllUserExpensesForExport,
	deleteUserData,
	ANONYMOUS_USER_ID
} from './settings';
import fs from 'node:fs';
import path from 'node:path';

describe('Settings D1 Database Operations (Seam 2)', () => {
	let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
	let db: ReturnType<typeof getDb>;
	const testUserId = 'user-settings-test';

	beforeAll(async () => {
		proxy = await getPlatformProxy<Env>();
		db = getDb(proxy.env.DB);

		// Clean up tables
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

		// Apply all generated Drizzle migrations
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
		await proxy.env.DB.exec('DELETE FROM expense;');
		await proxy.env.DB.exec('DELETE FROM category;');
		await proxy.env.DB.exec('DELETE FROM monthly_period;');
		await proxy.env.DB.exec('DELETE FROM income_source;');
		await proxy.env.DB.exec('DELETE FROM user_settings;');
		await proxy.env.DB.exec('DELETE FROM two_factor;');
		await proxy.env.DB.exec('DELETE FROM session;');
		await proxy.env.DB.exec('DELETE FROM account;');
		await proxy.env.DB.exec('DELETE FROM user;');

		// Seed test user
		await db.insert(user).values({
			id: testUserId,
			name: 'Budi Santoso',
			email: 'budi@example.com',
			emailVerified: true,
			role: 'user',
			twoFactorEnabled: false,
			onboardingCompleted: true,
			createdAt: new Date(),
			updatedAt: new Date()
		});

		// Seed user settings
		await db.insert(userSettings).values({
			id: 'settings-' + testUserId,
			userId: testUserId,
			payDay: 25,
			language: 'id',
			theme: 'light',
			createdAt: new Date(),
			updatedAt: new Date()
		});

		// Seed active monthly period
		await db.insert(monthlyPeriod).values({
			id: 'period-active-1',
			userId: testUserId,
			startDate: '2026-09-25',
			endDate: '2026-10-24',
			payDay: 25,
			totalIncome: 10000000,
			status: 'active',
			createdAt: new Date()
		});

		// Seed category
		await db.insert(category).values({
			id: 'cat-makan-1',
			userId: testUserId,
			periodId: 'period-active-1',
			name: 'Makanan & Minuman',
			percentage: 30,
			isSavings: false,
			status: 'active',
			createdAt: new Date(),
			updatedAt: new Date()
		});

		// Seed expense
		await db.insert(expense).values({
			id: 'exp-1',
			userId: testUserId,
			periodId: 'period-active-1',
			categoryId: 'cat-makan-1',
			name: 'Sate Padang',
			amount: 35000,
			date: '2026-10-10',
			time: '19:30',
			notes: 'Makan malam',
			createdAt: new Date(),
			updatedAt: new Date()
		});
	});

	it('fetches user settings with profile and active period', async () => {
		const res = await getUserSettingsWithProfile(proxy.env.DB, testUserId);
		expect(res).not.toBeNull();
		expect(res?.user.id).toBe(testUserId);
		expect(res?.user.name).toBe('Budi Santoso');
		expect(res?.user.email).toBe('budi@example.com');
		expect(res?.settings.payDay).toBe(25);
		expect(res?.settings.language).toBe('id');
		expect(res?.settings.theme).toBe('light');
		expect(res?.activePeriod?.startDate).toBe('2026-09-25');
		expect(res?.activePeriod?.endDate).toBe('2026-10-24');
	});

	it('updates user profile display name', async () => {
		await updateUserProfile(proxy.env.DB, testUserId, { name: 'Budi Hartono' });
		const res = await getUserSettingsWithProfile(proxy.env.DB, testUserId);
		expect(res?.user.name).toBe('Budi Hartono');
	});

	it('updates user settings (payDay, language, theme)', async () => {
		await updateUserSettings(proxy.env.DB, testUserId, {
			payDay: 1,
			language: 'en',
			theme: 'dark'
		});

		const res = await getUserSettingsWithProfile(proxy.env.DB, testUserId);
		expect(res?.settings.payDay).toBe(1);
		expect(res?.settings.language).toBe('en');
		expect(res?.settings.theme).toBe('dark');
	});

	it('fetches all user expenses for CSV export with category and period range', async () => {
		const exportItems = await getAllUserExpensesForExport(proxy.env.DB, testUserId);
		expect(exportItems.length).toBe(1);
		expect(exportItems[0]).toEqual({
			date: '2026-10-10',
			time: '19:30',
			name: 'Sate Padang',
			categoryName: 'Makanan & Minuman',
			amount: 35000,
			notes: 'Makan malam',
			periodRange: '2026-09-25 s/d 2026-10-24'
		});
	});

	it('deletes all user data from D1 and anonymizes feedback on account deletion', async () => {
		// Enable foreign key enforcement to ensure strict cascade and constraint checking
		await proxy.env.DB.exec('PRAGMA foreign_keys = ON;');

		// Add session, account, 2fa, income source, admin invitation, verification, and feedback
		await db.insert(session).values({
			id: 'sess-1',
			userId: testUserId,
			token: 'token-1',
			expiresAt: new Date(Date.now() + 100000),
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await db.insert(account).values({
			id: 'acc-1',
			userId: testUserId,
			providerId: 'credential',
			accountId: testUserId,
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await db.insert(twoFactor).values({
			id: '2fa-1',
			userId: testUserId,
			secret: 'secret-test',
			backupCodes: JSON.stringify(['code1', 'code2']),
			verified: true,
			failedVerificationCount: 0
		});

		await db.insert(incomeSource).values({
			id: 'inc-1',
			userId: testUserId,
			name: 'Gaji Pokok',
			amount: 5000000,
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await db.insert(adminInvitations).values({
			id: 'inv-1',
			email: 'newadmin@example.com',
			token: 'invitation-token-123',
			invitedBy: testUserId,
			status: 'pending',
			expiresAt: new Date(Date.now() + 86400000),
			createdAt: new Date()
		});

		await db.insert(verification).values({
			id: 'verif-1',
			identifier: 'budi@example.com',
			value: '123456',
			expiresAt: new Date(Date.now() + 300000),
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await db.insert(appFeedback).values({
			id: 'fb-1',
			userId: testUserId,
			type: 'review',
			rating: 5,
			content: 'Bagus sekali',
			status: 'pending',
			isFeatured: false,
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await db.insert(inAppNotification).values({
			id: 'notif-1',
			userId: testUserId,
			type: 'budget_warning',
			dataJson: JSON.stringify({ categoryName: 'Makan', percentage: 85 }),
			actionUrl: '/categories',
			createdAt: new Date()
		});

		await db.insert(notificationDispatchLog).values({
			id: 'nlog-1',
			userId: testUserId,
			eventKey: 'budget_80:cat-makan-1:period-active-1',
			sentAt: new Date()
		});

		await db.insert(pushSubscription).values({
			id: 'psub-1',
			userId: testUserId,
			endpoint: 'https://fcm.googleapis.com/fcm/send/delete-test-1',
			p256dh: 'p256dh-test-key',
			auth: 'auth-test-key',
			deviceLabel: 'Chrome · macOS',
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await db.insert(notificationPreference).values({
			id: 'npref-1',
			userId: testUserId,
			pushEnabled: true,
			dailyExpenseReminder: true,
			dailyReminderHour: 20,
			paydayReminder: true,
			hMinusLockReminder: true,
			budgetAlertThreshold: 80,
			savingsMilestoneEnabled: true,
			blogUpdatesEnabled: true,
			timezone: 'Asia/Jakarta',
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await deleteUserData(proxy.env.DB, testUserId, 'budi@example.com');

		// Verify user row is gone
		const profile = await getUserSettingsWithProfile(proxy.env.DB, testUserId);
		expect(profile).toBeNull();

		// Verify expenses are gone
		const expenses = await getAllUserExpensesForExport(proxy.env.DB, testUserId);
		expect(expenses.length).toBe(0);

		// Verify feedback is ANONYMIZED, not deleted
		const feedbackItems = await db.select().from(appFeedback);
		expect(feedbackItems.length).toBe(1);
		expect(feedbackItems[0].userId).toBe(ANONYMOUS_USER_ID);

		// Verify admin invitation created by this user is gone
		const invitations = await db.select().from(adminInvitations);
		expect(invitations.length).toBe(0);

		// Verify verification OTP code is gone
		const verifications = await db.select().from(verification);
		expect(verifications.length).toBe(0);

		// Verify notification tables are cleaned up
		const notifs = await db.select().from(inAppNotification);
		expect(notifs.length).toBe(0);
		const dispatchLogs = await db.select().from(notificationDispatchLog);
		expect(dispatchLogs.length).toBe(0);
		const pushSubs = await db.select().from(pushSubscription);
		expect(pushSubs.length).toBe(0);
		const pushPrefs = await db.select().from(notificationPreference);
		expect(pushPrefs.length).toBe(0);
	});

	it('succeeds gracefully even if optional tables like app_feedback do not exist', async () => {
		await proxy.env.DB.exec('DROP TABLE IF EXISTS app_feedback;');

		// Seed a fresh test user
		const tempUserId = 'user-no-feedback-table';
		await db.insert(user).values({
			id: tempUserId,
			name: 'User Without Feedback',
			email: 'nofb@example.com',
			emailVerified: true,
			role: 'user',
			twoFactorEnabled: false,
			onboardingCompleted: true,
			createdAt: new Date(),
			updatedAt: new Date()
		});

		await expect(
			deleteUserData(proxy.env.DB, tempUserId, 'nofb@example.com')
		).resolves.not.toThrow();

		const profile = await getUserSettingsWithProfile(proxy.env.DB, tempUserId);
		expect(profile).toBeNull();
	});
});
