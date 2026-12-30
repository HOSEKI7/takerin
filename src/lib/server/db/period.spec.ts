import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { getDb } from './index';
import { user, userSettings, incomeSource, monthlyPeriod, category, expense } from './schema';
import {
	ensureActivePeriod,
	confirmPeriodIncome,
	confirmOrDelayPayDate,
	getPeriodIncomeSources,
	switchToNoIncomeMode,
	activateIncomeMode
} from './period';
import fs from 'node:fs';
import path from 'node:path';
import { eq, and } from 'drizzle-orm';

describe('Period Lifecycle D1 Database Operations (Seam 2)', () => {
	let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
	let db: ReturnType<typeof getDb>;
	const testUserId = 'user-period-lifecycle-test';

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
					.filter(Boolean);

				for (const stmt of individualStmts) {
					await proxy.env.DB.exec(stmt + ';');
				}
			}
		}

		// Insert base user
		await db.insert(user).values({
			id: testUserId,
			name: 'Period Tester',
			email: 'period-test@takerin.my.id',
			emailVerified: true,
			createdAt: new Date(),
			updatedAt: new Date(),
			role: 'user',
			twoFactorEnabled: false,
			onboardingCompleted: true
		});
	});

	afterAll(async () => {
		if (proxy) {
			await proxy.dispose();
		}
	});

	beforeEach(async () => {
		// Clear user-specific tables
		await db.delete(expense);
		await db.delete(category);
		await db.delete(incomeSource);
		await db.delete(monthlyPeriod);
		await db.delete(userSettings);
	});

	it('returns existing active period when current date is not expired', async () => {
		const now = new Date('2026-10-21');
		const periodId = 'p1-active';

		await db.insert(userSettings).values({
			id: 'settings-1',
			userId: testUserId,
			payDay: 25,
			language: 'id',
			theme: 'light',
			createdAt: now,
			updatedAt: now
		});

		await db.insert(monthlyPeriod).values({
			id: periodId,
			userId: testUserId,
			startDate: '2026-09-25',
			endDate: '2026-10-24',
			payDay: 25,
			totalIncome: 10000000,
			status: 'active',
			createdAt: new Date('2026-09-25')
		});

		const result = await ensureActivePeriod(proxy.env.DB, testUserId, now);

		expect(result.transitioned).toBe(false);
		expect(result.period?.id).toBe(periodId);
		expect(result.period?.status).toBe('active');
	});

	it('auto-transitions to new period when today is after endDate, snapshotting old period and copying active categories', async () => {
		const oldPeriodId = 'old-period-1';
		const oldDate = new Date('2026-09-25');
		const today = new Date('2026-10-25'); // exactly on pay day, after 2026-10-24

		await db.insert(userSettings).values({
			id: 'settings-1',
			userId: testUserId,
			payDay: 25,
			language: 'id',
			theme: 'light',
			createdAt: oldDate,
			updatedAt: oldDate
		});

		await db.insert(monthlyPeriod).values({
			id: oldPeriodId,
			userId: testUserId,
			startDate: '2026-09-25',
			endDate: '2026-10-24',
			payDay: 25,
			totalIncome: 10000000,
			status: 'active',
			createdAt: oldDate
		});

		await db.insert(incomeSource).values([
			{
				id: 'inc-1',
				userId: testUserId,
				periodId: oldPeriodId,
				name: 'Gaji Pokok',
				amount: 8000000,
				createdAt: oldDate,
				updatedAt: oldDate
			},
			{
				id: 'inc-2',
				userId: testUserId,
				periodId: oldPeriodId,
				name: 'Freelance',
				amount: 2000000,
				createdAt: oldDate,
				updatedAt: oldDate
			}
		]);

		// Categories in old period: 2 active, 1 frozen
		const activeCat1Id = 'cat-active-1';
		const activeCat2Id = 'cat-active-2';
		const frozenCatId = 'cat-frozen-1';

		await db.insert(category).values([
			{
				id: activeCat1Id,
				userId: testUserId,
				periodId: oldPeriodId,
				name: 'Kebutuhan',
				percentage: 60,
				isSavings: false,
				status: 'active',
				createdAt: oldDate,
				updatedAt: oldDate
			},
			{
				id: activeCat2Id,
				userId: testUserId,
				periodId: oldPeriodId,
				name: 'Tabungan Dana Darurat',
				percentage: 40,
				isSavings: true,
				status: 'active',
				createdAt: oldDate,
				updatedAt: oldDate
			},
			{
				id: frozenCatId,
				userId: testUserId,
				periodId: oldPeriodId,
				name: 'Langganan Gym (Dihapus)',
				percentage: 0,
				isSavings: false,
				status: 'frozen',
				createdAt: oldDate,
				updatedAt: oldDate
			}
		]);

		// Add an expense to old period to test fresh start
		await db.insert(expense).values({
			id: 'exp-old-1',
			userId: testUserId,
			periodId: oldPeriodId,
			categoryId: activeCat1Id,
			name: 'Belanja Bulanan',
			amount: 500000,
			date: '2026-10-01',
			createdAt: oldDate,
			updatedAt: oldDate
		});

		// Perform auto-transition
		const result = await ensureActivePeriod(proxy.env.DB, testUserId, today);

		expect(result.transitioned).toBe(true);
		expect(result.period).not.toBeNull();
		expect(result.period?.id).not.toBe(oldPeriodId);
		expect(result.period?.startDate).toBe('2026-10-25');
		expect(result.period?.endDate).toBe('2026-11-24');
		expect(result.period?.status).toBe('active');
		expect(result.period?.incomeConfirmedAt).toBeNull();
		expect(result.period?.totalIncome).toBe(10000000);

		// Verify old period is completed
		const oldPeriodRows = await db
			.select()
			.from(monthlyPeriod)
			.where(eq(monthlyPeriod.id, oldPeriodId));
		expect(oldPeriodRows[0].status).toBe('completed');

		// Verify new categories: only active categories copied, frozen is omitted
		const newCategories = await db
			.select()
			.from(category)
			.where(eq(category.periodId, result.period!.id));

		expect(newCategories).toHaveLength(2);
		const names = newCategories.map((c) => c.name);
		expect(names).toContain('Kebutuhan');
		expect(names).toContain('Tabungan Dana Darurat');
		expect(names).not.toContain('Langganan Gym (Dihapus)');

		// Verify fresh start: 0 expenses in new period
		const newExpenses = await db
			.select()
			.from(expense)
			.where(eq(expense.periodId, result.period!.id));
		expect(newExpenses).toHaveLength(0);

		// Verify income sources cloned to new period
		const newIncomeSources = await db
			.select()
			.from(incomeSource)
			.where(
				and(eq(incomeSource.userId, testUserId), eq(incomeSource.periodId, result.period!.id))
			);
		expect(newIncomeSources).toHaveLength(2);
		expect(newIncomeSources.map((s) => s.name)).toEqual(
			expect.arrayContaining(['Gaji Pokok', 'Freelance'])
		);
		expect(newIncomeSources.map((s) => s.amount)).toEqual(
			expect.arrayContaining([8000000, 2000000])
		);

		// Verify old income sources remained untouched (immutable history)
		const oldIncomeSources = await db
			.select()
			.from(incomeSource)
			.where(and(eq(incomeSource.userId, testUserId), eq(incomeSource.periodId, oldPeriodId)));
		expect(oldIncomeSources).toHaveLength(2);
	});

	it('handles pay day fallback (payDay = 31 in a 30-day month) during transition', async () => {
		const oldPeriodId = 'old-period-31';
		const oldDate = new Date('2026-03-31');
		// April has 30 days. On May 1st, April cycle is expired.
		const today = new Date('2026-05-01');

		await db.insert(userSettings).values({
			id: 'settings-31',
			userId: testUserId,
			payDay: 31,
			language: 'id',
			theme: 'light',
			createdAt: oldDate,
			updatedAt: oldDate
		});

		await db.insert(incomeSource).values({
			id: 'inc-31',
			userId: testUserId,
			name: 'Gaji',
			amount: 5000000,
			createdAt: oldDate,
			updatedAt: oldDate
		});

		// Previous period in March (ends 2026-04-29 because April payDay is 30)
		await db.insert(monthlyPeriod).values({
			id: oldPeriodId,
			userId: testUserId,
			startDate: '2026-03-31',
			endDate: '2026-04-29',
			payDay: 31,
			totalIncome: 5000000,
			status: 'active',
			createdAt: oldDate
		});

		await db.insert(category).values({
			id: 'cat-31-1',
			userId: testUserId,
			periodId: oldPeriodId,
			name: 'Umum',
			percentage: 100,
			isSavings: false,
			status: 'active',
			createdAt: oldDate,
			updatedAt: oldDate
		});

		const result = await ensureActivePeriod(proxy.env.DB, testUserId, today);

		expect(result.transitioned).toBe(true);
		// April has 30 days -> payDay 31 clamps to 2026-04-30
		// Next payDay in May is 31 -> ends 1 day before -> 2026-05-30
		expect(result.period?.startDate).toBe('2026-04-30');
		expect(result.period?.endDate).toBe('2026-05-30');
		expect(result.period?.status).toBe('active');
	});

	it('handles multiple period gaps (user absent > 1 month) by creating the relevant current active period', async () => {
		const oldPeriodId = 'old-period-jan';
		const oldDate = new Date('2026-01-25');
		// User was absent for 3 months, now opens app on May 10, 2026
		const today = new Date('2026-05-10');

		await db.insert(userSettings).values({
			id: 'settings-gap',
			userId: testUserId,
			payDay: 25,
			language: 'id',
			theme: 'light',
			createdAt: oldDate,
			updatedAt: oldDate
		});

		await db.insert(incomeSource).values({
			id: 'inc-gap',
			userId: testUserId,
			name: 'Gaji',
			amount: 15000000,
			createdAt: oldDate,
			updatedAt: oldDate
		});

		await db.insert(monthlyPeriod).values({
			id: oldPeriodId,
			userId: testUserId,
			startDate: '2026-01-25',
			endDate: '2026-02-24',
			payDay: 25,
			totalIncome: 15000000,
			status: 'active',
			createdAt: oldDate
		});

		await db.insert(category).values({
			id: 'cat-gap-1',
			userId: testUserId,
			periodId: oldPeriodId,
			name: 'Operational',
			percentage: 100,
			isSavings: false,
			status: 'active',
			createdAt: oldDate,
			updatedAt: oldDate
		});

		const result = await ensureActivePeriod(proxy.env.DB, testUserId, today);

		expect(result.transitioned).toBe(true);
		// On May 10, 2026 with payDay = 25:
		// May 10 < May 25 -> Started on April 25, 2026, ends on May 24, 2026
		expect(result.period?.startDate).toBe('2026-04-25');
		expect(result.period?.endDate).toBe('2026-05-24');
		expect(result.period?.status).toBe('active');
		expect(result.period?.incomeConfirmedAt).toBeNull();

		// Old Jan period is marked completed
		const oldRows = await db.select().from(monthlyPeriod).where(eq(monthlyPeriod.id, oldPeriodId));
		expect(oldRows[0].status).toBe('completed');

		// Categories are properly copied to the new period
		const newCats = await db
			.select()
			.from(category)
			.where(eq(category.periodId, result.period!.id));
		expect(newCats).toHaveLength(1);
		expect(newCats[0].name).toBe('Operational');
	});

	describe('confirmPeriodIncome Atomic D1 Mutation', () => {
		const periodId = 'p-confirm-test-1';
		const pastPeriodId = 'past-period-confirmed';
		const startDate = '2026-10-25';
		const endDate = '2026-11-24';
		const initialDate = new Date('2026-10-25T00:00:00Z');

		beforeEach(async () => {
			// Seed a monthly period with incomeConfirmedAt = null
			await db.insert(monthlyPeriod).values({
				id: periodId,
				userId: testUserId,
				startDate,
				endDate,
				payDay: 25,
				totalIncome: 7000000,
				status: 'active',
				incomeConfirmedAt: null,
				createdAt: initialDate
			});

			// Seed a past completed period with its own income source
			await db.insert(monthlyPeriod).values({
				id: pastPeriodId,
				userId: testUserId,
				startDate: '2026-08-25',
				endDate: '2026-09-24',
				payDay: 25,
				totalIncome: 6000000,
				status: 'completed',
				incomeConfirmedAt: initialDate,
				createdAt: initialDate
			});

			await db.insert(incomeSource).values({
				id: 'inc-past-1',
				userId: testUserId,
				periodId: pastPeriodId,
				name: 'Gaji Masa Lalu',
				amount: 6000000,
				createdAt: initialDate,
				updatedAt: initialDate
			});

			// Seed initial income source for active period
			await db.insert(incomeSource).values({
				id: 'inc-old-1',
				userId: testUserId,
				periodId: periodId,
				name: 'Gaji Lama',
				amount: 7000000,
				createdAt: initialDate,
				updatedAt: initialDate
			});
		});

		it('atomically replaces income sources, recalculates total_income, and stamps income_confirmed_at', async () => {
			const confirmDate = new Date('2026-10-25T08:30:00Z');
			const updatedSources = [
				{ name: 'Gaji Pokok Baru', amount: 9500000 },
				{ name: 'Pekerjaan Sampingan', amount: 2500000 }
			];

			const result = await confirmPeriodIncome(
				proxy.env.DB,
				testUserId,
				periodId,
				updatedSources,
				confirmDate
			);

			expect(result.success).toBe(true);
			expect(result.totalIncome).toBe(12000000);
			expect(result.incomeConfirmedAt).toEqual(confirmDate);

			// Verify in database: monthly_period updated
			const periodRows = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.id, periodId));
			expect(periodRows).toHaveLength(1);
			expect(periodRows[0].totalIncome).toBe(12000000);
			expect(periodRows[0].incomeConfirmedAt).not.toBeNull();
			expect(periodRows[0].incomeConfirmedAt?.getTime()).toBe(confirmDate.getTime());

			// Verify in database: active period income sources updated with periodId
			const activeSources = await getPeriodIncomeSources(proxy.env.DB, testUserId, periodId);
			expect(activeSources).toHaveLength(2);
			const names = activeSources.map((s) => s.name);
			expect(names).toContain('Gaji Pokok Baru');
			expect(names).toContain('Pekerjaan Sampingan');
			expect(names).not.toContain('Gaji Lama');
			const amounts = activeSources.map((s) => s.amount);
			expect(amounts).toContain(9500000);
			expect(amounts).toContain(2500000);
			for (const s of activeSources) {
				expect(s.periodId).toBe(periodId);
			}

			// Verify in database: past completed period income source was NOT touched
			const pastSources = await getPeriodIncomeSources(proxy.env.DB, testUserId, pastPeriodId);
			expect(pastSources).toHaveLength(1);
			expect(pastSources[0].name).toBe('Gaji Masa Lalu');
			expect(pastSources[0].amount).toBe(6000000);
			expect(pastSources[0].periodId).toBe(pastPeriodId);
		});

		it('throws an error if incomeSources array is empty', async () => {
			await expect(confirmPeriodIncome(proxy.env.DB, testUserId, periodId, [])).rejects.toThrow(
				'Minimal harus memiliki satu Sumber Pemasukan.'
			);
		});

		it('throws an error if an income source has an empty or whitespace name', async () => {
			await expect(
				confirmPeriodIncome(proxy.env.DB, testUserId, periodId, [{ name: '   ', amount: 5000000 }])
			).rejects.toThrow('Nama Sumber Pemasukan tidak boleh kosong.');
		});

		it('throws an error if an income source has amount <= 0', async () => {
			await expect(
				confirmPeriodIncome(proxy.env.DB, testUserId, periodId, [{ name: 'Bonus', amount: 0 }])
			).rejects.toThrow('Nominal Sumber Pemasukan harus lebih besar dari 0.');

			await expect(
				confirmPeriodIncome(proxy.env.DB, testUserId, periodId, [{ name: 'Minus', amount: -50000 }])
			).rejects.toThrow('Nominal Sumber Pemasukan harus lebih besar dari 0.');
		});

		it('throws an error if monthly period does not exist or belongs to another user', async () => {
			await expect(
				confirmPeriodIncome(proxy.env.DB, 'another-user-id', periodId, [
					{ name: 'Gaji', amount: 5000000 }
				])
			).rejects.toThrow('Periode Bulan tidak ditemukan atau tidak aktif.');
		});

		it('throws an error if monthly period is not in active status', async () => {
			const completedPeriodId = 'p-completed-period';
			await db.insert(monthlyPeriod).values({
				id: completedPeriodId,
				userId: testUserId,
				startDate: '2026-08-25',
				endDate: '2026-09-24',
				payDay: 25,
				totalIncome: 7000000,
				status: 'completed',
				incomeConfirmedAt: null,
				createdAt: initialDate
			});

			await expect(
				confirmPeriodIncome(proxy.env.DB, testUserId, completedPeriodId, [
					{ name: 'Gaji', amount: 5000000 }
				])
			).rejects.toThrow('Periode Bulan tidak ditemukan atau tidak aktif.');
		});
	});

	describe('Lazy Bridge Extension, Timezone & Concurrency Guard', () => {
		it('extends active period on Dec 28 when payDay changed 28 -> 1, then rolls over on Jan 1 WIB', async () => {
			const p2Id = 'period-bridge-dec';
			const oldDate = new Date('2026-12-18T03:58:00.000Z');

			await db.insert(userSettings).values({
				id: 'set-bridge',
				userId: testUserId,
				payDay: 1, // changed from 28 -> 1 on Dec 18
				language: 'id',
				theme: 'light',
				createdAt: oldDate,
				updatedAt: oldDate
			});

			await db.insert(monthlyPeriod).values({
				id: p2Id,
				userId: testUserId,
				startDate: '2026-11-28',
				endDate: '2026-12-27',
				payDay: 28,
				totalIncome: 3000000,
				status: 'active',
				incomeConfirmedAt: oldDate,
				createdAt: oldDate
			});

			await db.insert(incomeSource).values({
				id: 'inc-bridge-1',
				userId: testUserId,
				periodId: p2Id,
				name: 'Gaji Pokok',
				amount: 3000000,
				createdAt: oldDate,
				updatedAt: oldDate
			});

			await db.insert(category).values([
				{
					id: 'cat-bridge-active',
					userId: testUserId,
					periodId: p2Id,
					name: 'Kebutuhan',
					percentage: 100,
					isSavings: false,
					status: 'active',
					createdAt: oldDate,
					updatedAt: oldDate
				},
				{
					id: 'cat-bridge-frozen',
					userId: testUserId,
					periodId: p2Id,
					name: 'Lama',
					percentage: 10,
					isSavings: false,
					status: 'frozen',
					createdAt: oldDate,
					updatedAt: oldDate
				}
			]);

			// Dec 28 12:01 WIB -> extend in place to 2026-12-31 without closing or clearing incomeConfirmedAt
			const extRes = await ensureActivePeriod(
				proxy.env.DB,
				testUserId,
				new Date('2026-12-28T05:01:00.000Z'),
				'Asia/Jakarta'
			);
			expect(extRes.transitioned).toBe(false);
			expect(extRes.extended).toBe(true);
			expect(extRes.period?.id).toBe(p2Id);
			expect(extRes.period?.endDate).toBe('2026-12-31');
			expect(extRes.period?.incomeConfirmedAt).not.toBeNull();

			// Dec 29 -> keep same extended period
			const keepRes = await ensureActivePeriod(
				proxy.env.DB,
				testUserId,
				new Date('2026-12-29T12:46:00.000Z'),
				'Asia/Jakarta'
			);
			expect(keepRes.transitioned).toBe(false);
			expect(keepRes.period?.id).toBe(p2Id);
			expect(keepRes.period?.endDate).toBe('2026-12-31');

			// 2026-12-31T17:30:00Z = 2027-01-01 00:30 WIB -> rollover immediately in Asia/Jakarta
			const rollRes = await ensureActivePeriod(
				proxy.env.DB,
				testUserId,
				new Date('2026-12-31T17:30:00.000Z'),
				'Asia/Jakarta'
			);
			expect(rollRes.transitioned).toBe(true);
			expect(rollRes.period?.id).not.toBe(p2Id);
			expect(rollRes.period?.startDate).toBe('2027-01-01');
			expect(rollRes.period?.endDate).toBe('2027-01-31');
			expect(rollRes.period?.payDay).toBe(1);
			expect(rollRes.period?.incomeConfirmedAt).toBeNull();

			const newCats = await db
				.select()
				.from(category)
				.where(eq(category.periodId, rollRes.period!.id));
			expect(newCats).toHaveLength(1);
			expect(newCats[0].name).toBe('Kebutuhan');
		});

		it('enforces single active period under concurrent rollover calls', async () => {
			const oldDate = new Date('2026-09-25T00:00:00.000Z');
			const rolloverTime = new Date('2026-10-25T05:00:00.000Z');

			await db.insert(userSettings).values({
				id: 'set-race',
				userId: testUserId,
				payDay: 25,
				language: 'id',
				theme: 'light',
				createdAt: oldDate,
				updatedAt: oldDate
			});

			await db.insert(monthlyPeriod).values({
				id: 'p-race-old',
				userId: testUserId,
				startDate: '2026-09-25',
				endDate: '2026-10-24',
				payDay: 25,
				totalIncome: 5000000,
				status: 'active',
				incomeConfirmedAt: oldDate,
				createdAt: oldDate
			});

			const [resA, resB] = await Promise.all([
				ensureActivePeriod(proxy.env.DB, testUserId, rolloverTime, 'Asia/Jakarta'),
				ensureActivePeriod(proxy.env.DB, testUserId, rolloverTime, 'Asia/Jakarta')
			]);

			const activeRows = await db
				.select()
				.from(monthlyPeriod)
				.where(and(eq(monthlyPeriod.userId, testUserId), eq(monthlyPeriod.status, 'active')));

			expect(activeRows).toHaveLength(1);
			expect(resA.period?.id).toBe(activeRows[0].id);
			expect(resB.period?.id).toBe(activeRows[0].id);
			expect([resA.transitioned, resB.transitioned].filter(Boolean)).toHaveLength(1);
		});
	});

	describe('confirmOrDelayPayDate & One-Time Override Lifecycle (ADR-0017)', () => {
		it('confirms unchanged pay date once without changing endDate or userSettings.payDay', async () => {
			const now = new Date('2026-12-29T05:00:00.000Z');
			await db.insert(userSettings).values({
				id: 'set-confirm-keep',
				userId: testUserId,
				payDay: 1,
				language: 'id',
				theme: 'light',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(monthlyPeriod).values({
				id: 'p-confirm-keep',
				userId: testUserId,
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				totalIncome: 5000000,
				status: 'active',
				incomeConfirmedAt: now,
				createdAt: now
			});

			const res = await confirmOrDelayPayDate(proxy.env.DB, testUserId, 'p-confirm-keep', {
				mode: 'keep',
				targetPayDate: '2027-01-01'
			});

			expect(res).toMatchObject({
				success: true,
				mode: 'keep',
				endDate: '2026-12-31',
				payDateConfirmedFor: '2027-01-01',
				nextPayDateOverride: null
			});

			const [row] = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.id, 'p-confirm-keep'));
			expect(row.payDateConfirmedFor).toBe('2027-01-01');
			expect(row.nextPayDateOverride).toBeNull();
			expect(row.endDate).toBe('2026-12-31');
		});

		it('delays once to Jan 5 eagerly, preserves routine payDay=1 on rollover, and supports reverting', async () => {
			const now = new Date('2026-12-29T05:00:00.000Z');
			await db.insert(userSettings).values({
				id: 'set-delay-once',
				userId: testUserId,
				payDay: 1,
				language: 'id',
				theme: 'light',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(monthlyPeriod).values({
				id: 'p-delay-once',
				userId: testUserId,
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				totalIncome: 5000000,
				status: 'active',
				incomeConfirmedAt: now,
				createdAt: now
			});

			await confirmOrDelayPayDate(proxy.env.DB, testUserId, 'p-delay-once', {
				mode: 'delay_once',
				targetPayDate: '2027-01-05',
				newEndDate: '2027-01-04'
			});

			const [updated] = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.id, 'p-delay-once'));
			expect(updated.endDate).toBe('2027-01-04');
			expect(updated.nextPayDateOverride).toBe('2027-01-05');
			expect(updated.payDateConfirmedFor).toBe('2027-01-05');

			const [settingsRow] = await db
				.select()
				.from(userSettings)
				.where(eq(userSettings.userId, testUserId));
			expect(settingsRow.payDay).toBe(1);

			// On Jan 2, stays active (no premature rollover)
			const jan2 = await ensureActivePeriod(
				proxy.env.DB,
				testUserId,
				new Date('2027-01-02T05:00:00.000Z'),
				'Asia/Jakarta'
			);
			expect(jan2.transitioned).toBe(false);
			expect(jan2.period?.id).toBe('p-delay-once');

			// On Jan 5, rolls over cleanly to Jan 5..Jan 31 with routine payDay = 1 and cleared flags
			const jan5 = await ensureActivePeriod(
				proxy.env.DB,
				testUserId,
				new Date('2027-01-05T05:00:00.000Z'),
				'Asia/Jakarta'
			);
			expect(jan5.transitioned).toBe(true);
			expect(jan5.period?.startDate).toBe('2027-01-05');
			expect(jan5.period?.endDate).toBe('2027-01-31');
			expect(jan5.period?.payDay).toBe(1);
			expect(jan5.period?.nextPayDateOverride).toBeNull();
			expect(jan5.period?.payDateConfirmedFor).toBeNull();
			expect(jan5.period?.incomeConfirmedAt).toBeNull();
		});

		it('delays forever to payDay 5 atomically updating user_settings and clearing overrides', async () => {
			const now = new Date('2026-12-29T05:00:00.000Z');
			await db.insert(userSettings).values({
				id: 'set-delay-forever',
				userId: testUserId,
				payDay: 1,
				language: 'id',
				theme: 'light',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(monthlyPeriod).values({
				id: 'p-delay-forever',
				userId: testUserId,
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				totalIncome: 5000000,
				status: 'active',
				incomeConfirmedAt: now,
				nextPayDateOverride: '2027-01-03',
				createdAt: now
			});

			const res = await confirmOrDelayPayDate(proxy.env.DB, testUserId, 'p-delay-forever', {
				mode: 'delay_forever',
				payDay: 5,
				targetPayDate: '2027-01-05',
				newEndDate: '2027-01-04'
			});

			expect(res.payDay).toBe(5);
			const [settingsRow] = await db
				.select()
				.from(userSettings)
				.where(eq(userSettings.userId, testUserId));
			expect(settingsRow.payDay).toBe(5);

			const [periodRow] = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.id, 'p-delay-forever'));
			expect(periodRow.endDate).toBe('2027-01-04');
			expect(periodRow.nextPayDateOverride).toBeNull();
			expect(periodRow.payDateConfirmedFor).toBe('2027-01-05');

			const jan5 = await ensureActivePeriod(
				proxy.env.DB,
				testUserId,
				new Date('2027-01-05T05:00:00.000Z'),
				'Asia/Jakarta'
			);
			expect(jan5.transitioned).toBe(true);
			expect(jan5.period?.startDate).toBe('2027-01-05');
			expect(jan5.period?.endDate).toBe('2027-02-04');
			expect(jan5.period?.payDay).toBe(5);
		});
	});

	describe('No-Income Mode Lifecycle & Bidirectional Transitions (ADR-0018)', () => {
		it('silently rolls over no_income period on the 1st with incomeConfirmedAt stamped and no income_source cloned', async () => {
			const decStart = new Date('2026-12-01T00:00:00.000Z');
			await db.insert(userSettings).values({
				id: 'set-ni-roll',
				userId: testUserId,
				payDay: 1,
				incomeMode: 'no_income',
				language: 'id',
				theme: 'light',
				createdAt: decStart,
				updatedAt: decStart
			});
			await db.insert(monthlyPeriod).values({
				id: 'p-ni-dec',
				userId: testUserId,
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				totalIncome: 0,
				incomeMode: 'no_income',
				status: 'active',
				incomeConfirmedAt: decStart,
				createdAt: decStart
			});
			await db.insert(category).values({
				id: 'cat-ni-food',
				userId: testUserId,
				periodId: 'p-ni-dec',
				name: 'Makan & Minum',
				percentage: 0,
				isSavings: true,
				status: 'active',
				createdAt: decStart,
				updatedAt: decStart
			});

			const jan1 = await ensureActivePeriod(
				proxy.env.DB,
				testUserId,
				new Date('2027-01-01T02:00:00.000Z'),
				'Asia/Jakarta'
			);
			expect(jan1.transitioned).toBe(true);
			expect(jan1.period?.incomeMode).toBe('no_income');
			expect(jan1.period?.payDay).toBe(1);
			expect(jan1.period?.totalIncome).toBe(0);
			expect(jan1.period?.startDate).toBe('2027-01-01');
			expect(jan1.period?.endDate).toBe('2027-01-31');
			expect(jan1.period?.incomeConfirmedAt).not.toBeNull();

			const sources = await getPeriodIncomeSources(proxy.env.DB, testUserId, jan1.period!.id);
			expect(sources).toHaveLength(0);

			const clonedCats = await db
				.select()
				.from(category)
				.where(eq(category.periodId, jan1.period!.id));
			expect(clonedCats).toHaveLength(1);
			expect(clonedCats[0].name).toBe('Makan & Minum');
			expect(clonedCats[0].percentage).toBe(0);
			expect(clonedCats[0].isSavings).toBe(true);
		});

		it('switches with_income -> no_income in place when 0 expenses exist', async () => {
			const now = new Date('2026-12-15T05:00:00.000Z');
			await db.insert(userSettings).values({
				id: 'set-sw-inplace',
				userId: testUserId,
				payDay: 25,
				incomeMode: 'with_income',
				language: 'id',
				theme: 'light',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(monthlyPeriod).values({
				id: 'p-sw-inplace',
				userId: testUserId,
				startDate: '2026-12-01',
				endDate: '2026-12-24',
				payDay: 25,
				totalIncome: 5000000,
				incomeMode: 'with_income',
				status: 'active',
				incomeConfirmedAt: now,
				createdAt: now
			});
			await db.insert(incomeSource).values({
				id: 'src-sw-1',
				userId: testUserId,
				periodId: 'p-sw-inplace',
				name: 'Gaji',
				amount: 5000000,
				createdAt: now,
				updatedAt: now
			});
			await db.insert(category).values({
				id: 'cat-sw-1',
				userId: testUserId,
				periodId: 'p-sw-inplace',
				name: 'Tabungan',
				percentage: 100,
				isSavings: true,
				status: 'active',
				createdAt: now,
				updatedAt: now
			});

			const res = await switchToNoIncomeMode(proxy.env.DB, testUserId, 'p-sw-inplace', {
				now,
				timeZone: 'Asia/Jakarta'
			});

			expect(res.convertedInPlace).toBe(true);
			expect(res.newPeriodId).toBe('p-sw-inplace');
			expect(res.startDate).toBe('2026-12-15');
			expect(res.endDate).toBe('2026-12-31');

			const allPeriods = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.userId, testUserId));
			expect(allPeriods).toHaveLength(1);
			expect(allPeriods[0].incomeMode).toBe('no_income');
			expect(allPeriods[0].totalIncome).toBe(0);
			expect(allPeriods[0].payDay).toBe(1);

			const [catRow] = await db.select().from(category).where(eq(category.id, 'cat-sw-1'));
			expect(catRow.percentage).toBe(0);
			expect(catRow.isSavings).toBe(true);
		});

		it('closes old period without overlap when switching with_income -> no_income with >=1 expense', async () => {
			const now = new Date('2026-12-15T05:00:00.000Z');
			await db.insert(userSettings).values({
				id: 'set-sw-split',
				userId: testUserId,
				payDay: 25,
				incomeMode: 'with_income',
				language: 'id',
				theme: 'light',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(monthlyPeriod).values({
				id: 'p-sw-old',
				userId: testUserId,
				startDate: '2026-12-01',
				endDate: '2026-12-24',
				payDay: 25,
				totalIncome: 5000000,
				incomeMode: 'with_income',
				status: 'active',
				incomeConfirmedAt: now,
				createdAt: now
			});
			await db.insert(incomeSource).values({
				id: 'src-sw-old',
				userId: testUserId,
				periodId: 'p-sw-old',
				name: 'Gaji',
				amount: 5000000,
				createdAt: now,
				updatedAt: now
			});
			await db.insert(category).values({
				id: 'cat-sw-old',
				userId: testUserId,
				periodId: 'p-sw-old',
				name: 'Kebutuhan',
				percentage: 100,
				isSavings: false,
				status: 'active',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(expense).values({
				id: 'exp-sw-old',
				userId: testUserId,
				periodId: 'p-sw-old',
				categoryId: 'cat-sw-old',
				name: 'Makan Siang',
				amount: 50000,
				date: '2026-12-10',
				createdAt: now,
				updatedAt: now
			});

			const res = await switchToNoIncomeMode(proxy.env.DB, testUserId, 'p-sw-old', {
				now,
				timeZone: 'Asia/Jakarta'
			});

			expect(res.convertedInPlace).toBe(false);
			expect(res.newPeriodId).not.toBe('p-sw-old');

			const [oldPeriod] = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.id, 'p-sw-old'));
			expect(oldPeriod.status).toBe('completed');
			expect(oldPeriod.endDate).toBe('2026-12-14');
			expect(oldPeriod.totalIncome).toBe(5000000);
			expect(oldPeriod.incomeMode).toBe('with_income');

			const [newPeriod] = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.id, res.newPeriodId));
			expect(newPeriod.status).toBe('active');
			expect(newPeriod.incomeMode).toBe('no_income');
			expect(newPeriod.startDate).toBe('2026-12-15');
			expect(newPeriod.endDate).toBe('2026-12-31');
			expect(newPeriod.payDay).toBe(1);
			expect(newPeriod.totalIncome).toBe(0);
		});

		it('activates with_income from no_income closing old period with expenses cleanly and rejecting pay date confirmation on no_income', async () => {
			const now = new Date('2026-12-15T05:00:00.000Z');
			await db.insert(userSettings).values({
				id: 'set-act',
				userId: testUserId,
				payDay: 1,
				incomeMode: 'no_income',
				language: 'id',
				theme: 'light',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(monthlyPeriod).values({
				id: 'p-ni-act-old',
				userId: testUserId,
				startDate: '2026-12-01',
				endDate: '2026-12-31',
				payDay: 1,
				totalIncome: 0,
				incomeMode: 'no_income',
				status: 'active',
				incomeConfirmedAt: now,
				createdAt: now
			});
			await db.insert(category).values({
				id: 'cat-ni-act-old',
				userId: testUserId,
				periodId: 'p-ni-act-old',
				name: 'Makan',
				percentage: 0,
				isSavings: false,
				status: 'active',
				createdAt: now,
				updatedAt: now
			});
			await db.insert(expense).values({
				id: 'exp-ni-act-old',
				userId: testUserId,
				periodId: 'p-ni-act-old',
				categoryId: 'cat-ni-act-old',
				name: 'Sarapan',
				amount: 25000,
				date: '2026-12-05',
				createdAt: now,
				updatedAt: now
			});

			await expect(
				confirmOrDelayPayDate(proxy.env.DB, testUserId, 'p-ni-act-old', {
					mode: 'keep',
					targetPayDate: '2027-01-01'
				})
			).rejects.toThrow(/Mode Tanpa Pemasukan/i);

			const res = await activateIncomeMode(
				proxy.env.DB,
				testUserId,
				'p-ni-act-old',
				{
					payDay: 25,
					incomeSources: [{ name: 'Gaji Pertama', amount: 8000000 }],
					categories: [
						{ name: 'Kebutuhan', percentage: 60, isSavings: false },
						{ name: 'Tabungan', percentage: 40, isSavings: true }
					]
				},
				{ now, timeZone: 'Asia/Jakarta' }
			);

			expect(res.convertedInPlace).toBe(false);
			expect(res.totalIncome).toBe(8000000);
			expect(res.startDate).toBe('2026-12-15');
			expect(res.endDate).toBe('2026-12-24');

			const [oldRow] = await db
				.select()
				.from(monthlyPeriod)
				.where(eq(monthlyPeriod.id, 'p-ni-act-old'));
			expect(oldRow.status).toBe('completed');
			expect(oldRow.endDate).toBe('2026-12-14');
			expect(oldRow.incomeMode).toBe('no_income');

			const [settingsRow] = await db
				.select()
				.from(userSettings)
				.where(eq(userSettings.userId, testUserId));
			expect(settingsRow.incomeMode).toBe('with_income');
			expect(settingsRow.payDay).toBe(25);
		});
	});
});
