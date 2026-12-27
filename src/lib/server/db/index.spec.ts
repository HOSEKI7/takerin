import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { getDb } from './index';
import { healthCheck, user, session, categoryTemplate } from './schema';
import { sql } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';

describe('D1 Database & Drizzle ORM (Miniflare)', () => {
	let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
	let db: ReturnType<typeof getDb>;

	beforeAll(async () => {
		proxy = await getPlatformProxy<Env>();
		db = getDb(proxy.env.DB);

		// Ensure clean test state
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

		// Apply all generated Drizzle migrations directly to D1 test database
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
	});

	afterAll(async () => {
		if (proxy) {
			await proxy.dispose();
		}
	});

	it('executes raw SQL on D1 through Drizzle', async () => {
		const result = await db.run(sql`SELECT 1 as is_alive`);
		expect(result.results[0]).toEqual({ is_alive: 1 });
	});

	it('can insert and db.select() from schema table without error', async () => {
		const testId = 'test-' + Date.now();
		await db.insert(healthCheck).values({
			id: testId,
			service: 'd1-database',
			status: 'healthy',
			createdAt: Date.now()
		});

		const rows = await db.select().from(healthCheck);
		expect(rows.length).toBeGreaterThan(0);
		const found = rows.find((r) => r.id === testId);
		expect(found).toBeDefined();
		expect(found?.status).toBe('healthy');
	});

	it('supports auth tables (user, session, account, verification) with role', async () => {
		const userId = 'user-test-' + Date.now();
		const now = new Date();

		await db.insert(user).values({
			id: userId,
			name: 'Test User',
			email: `test-${Date.now()}@example.com`,
			emailVerified: false,
			role: 'user',
			createdAt: now,
			updatedAt: now
		});

		const users = await db.select().from(user);
		const foundUser = users.find((u) => u.id === userId);
		expect(foundUser).toBeDefined();
		expect(foundUser?.name).toBe('Test User');
		expect(foundUser?.role).toBe('user');

		const sessionId = 'session-' + Date.now();
		await db.insert(session).values({
			id: sessionId,
			token: 'token-' + Date.now(),
			userId: userId,
			expiresAt: new Date(Date.now() + 1000 * 60 * 60),
			createdAt: now,
			updatedAt: now
		});

		const sessions = await db.select().from(session);
		expect(sessions.find((s) => s.id === sessionId)).toBeDefined();
	});

	it('seeds category_template table with 2 presets (50/30/20 and 6 Toples)', async () => {
		const templates = await db.select().from(categoryTemplate);
		expect(templates).toHaveLength(2);

		const names = templates.map((t) => t.name);
		expect(names).toContain('50/30/20');
		expect(names).toContain('6 Toples');

		const preset503020 = templates.find((t) => t.name === '50/30/20');
		expect(preset503020).toBeDefined();
		const parsed503020 = JSON.parse(preset503020!.categories);
		expect(parsed503020).toHaveLength(3);
		expect(
			parsed503020.reduce((acc: number, c: { percentage: number }) => acc + c.percentage, 0)
		).toBe(100);

		const preset6Toples = templates.find((t) => t.name === '6 Toples');
		expect(preset6Toples).toBeDefined();
		const parsed6Toples = JSON.parse(preset6Toples!.categories);
		expect(parsed6Toples).toHaveLength(6);
		expect(
			parsed6Toples.reduce((acc: number, c: { percentage: number }) => acc + c.percentage, 0)
		).toBe(100);
	});

	it('creates composite and column indexes on expense, category, monthly_period, and auth tables', async () => {
		const rawExpenseIndexes = await db.run(sql`PRAGMA index_list('expense');`);
		const expenseIndexNames = (rawExpenseIndexes.results as Array<{ name: string }>).map(
			(r) => r.name
		);
		expect(expenseIndexNames).toContain('expense_user_period_date_idx');
		expect(expenseIndexNames).toContain('expense_user_period_amount_idx');
		expect(expenseIndexNames).toContain('expense_user_period_category_amount_idx');
		expect(expenseIndexNames).toContain('expense_category_id_idx');
		expect(expenseIndexNames).toContain('expense_date_idx');
		expect(expenseIndexNames).not.toContain('expense_user_id_period_id_idx');

		const rawCategoryIndexes = await db.run(sql`PRAGMA index_list('category');`);
		const categoryIndexNames = (rawCategoryIndexes.results as Array<{ name: string }>).map(
			(r) => r.name
		);
		expect(categoryIndexNames).toContain('category_user_id_period_id_idx');

		const rawPeriodIndexes = await db.run(sql`PRAGMA index_list('monthly_period');`);
		const periodIndexNames = (rawPeriodIndexes.results as Array<{ name: string }>).map(
			(r) => r.name
		);
		expect(periodIndexNames).toContain('monthly_period_user_status_start_idx');
		expect(periodIndexNames).not.toContain('monthly_period_user_id_status_idx');

		for (const [table, expectedIdx] of [
			['session', 'session_user_id_idx'],
			['account', 'account_user_id_idx'],
			['two_factor', 'two_factor_user_id_idx'],
			['verification', 'verification_identifier_idx']
		] as const) {
			const raw = await db.run(sql.raw(`PRAGMA index_list('${table}');`));
			const names = (raw.results as Array<{ name: string }>).map((r) => r.name);
			expect(names).toContain(expectedIdx);
		}
	});

	it('eliminates table scans and temp B-trees using composite covering indexes', async () => {
		// Active & completed period lookups ordered by start_date/created_at
		const periodPlan = await db.run(
			sql`EXPLAIN QUERY PLAN SELECT * FROM monthly_period WHERE user_id = 'test-u1' AND status = 'completed' ORDER BY start_date DESC, created_at DESC`
		);
		const periodDetails = (periodPlan.results as Array<{ detail: string }>)
			.map((r) => r.detail)
			.join(' ');
		expect(periodDetails).toContain('USING INDEX monthly_period_user_status_start_idx');
		expect(periodDetails).not.toContain('TEMP B-TREE');

		// Expense lookup sorted by date DESC, created_at DESC (newest) without TEMP B-TREE
		const expenseDatePlan = await db.run(
			sql`EXPLAIN QUERY PLAN SELECT * FROM expense WHERE user_id = 'test-u1' AND period_id = 'test-p1' ORDER BY date DESC, created_at DESC LIMIT 15`
		);
		const expenseDateDetails = (expenseDatePlan.results as Array<{ detail: string }>)
			.map((r) => r.detail)
			.join(' ');
		expect(expenseDateDetails).toContain('USING INDEX expense_user_period_date_idx');
		expect(expenseDateDetails).not.toContain('TEMP B-TREE');

		// Expense lookup sorted by amount DESC, date DESC, created_at DESC (highest) without TEMP B-TREE
		const expenseAmountPlan = await db.run(
			sql`EXPLAIN QUERY PLAN SELECT * FROM expense WHERE user_id = 'test-u1' AND period_id = 'test-p1' ORDER BY amount DESC, date DESC, created_at DESC LIMIT 15`
		);
		const expenseAmountDetails = (expenseAmountPlan.results as Array<{ detail: string }>)
			.map((r) => r.detail)
			.join(' ');
		expect(expenseAmountDetails).toContain('USING INDEX expense_user_period_amount_idx');
		expect(expenseAmountDetails).not.toContain('TEMP B-TREE');

		// Category spending aggregation uses covering index with zero TEMP B-TREE for GROUP BY
		const aggPlan = await db.run(
			sql`EXPLAIN QUERY PLAN SELECT category_id, cast(coalesce(sum(amount), 0) as int) FROM expense WHERE user_id = 'test-u1' AND period_id = 'test-p1' GROUP BY category_id`
		);
		const aggDetails = (aggPlan.results as Array<{ detail: string }>)
			.map((r) => r.detail)
			.join(' ');
		expect(aggDetails).toContain('USING COVERING INDEX expense_user_period_category_amount_idx');
		expect(aggDetails).not.toContain('TEMP B-TREE');

		// Session, account, two_factor, and verification lookups avoid full table scans
		for (const [query, expectedIdx] of [
			["SELECT * FROM session WHERE user_id = 'u1'", 'session_user_id_idx'],
			["SELECT * FROM account WHERE user_id = 'u1'", 'account_user_id_idx'],
			["SELECT * FROM two_factor WHERE user_id = 'u1'", 'two_factor_user_id_idx'],
			["SELECT * FROM verification WHERE identifier = 'a@b.com'", 'verification_identifier_idx']
		] as const) {
			const plan = await db.run(sql.raw(`EXPLAIN QUERY PLAN ${query}`));
			const details = (plan.results as Array<{ detail: string }>).map((r) => r.detail).join(' ');
			expect(details).toContain(`USING INDEX ${expectedIdx}`);
		}
	});
});
