import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const healthCheck = sqliteTable('health_check', {
	id: text('id').primaryKey(),
	service: text('service').notNull(),
	status: text('status').notNull(),
	createdAt: integer('created_at').notNull()
});

export const user = sqliteTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
	image: text('image'),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
	role: text('role').notNull().default('user'),
	twoFactorEnabled: integer('two_factor_enabled', { mode: 'boolean' }).notNull().default(false),
	onboardingCompleted: integer('onboarding_completed', { mode: 'boolean' }).notNull().default(false)
});

export const session = sqliteTable(
	'session',
	{
		id: text('id').primaryKey(),
		expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
		token: text('token').notNull().unique(),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' })
	},
	(table) => [index('session_user_id_idx').on(table.userId)]
);

export const account = sqliteTable(
	'account',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp' }),
		refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp' }),
		scope: text('scope'),
		password: text('password'),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [index('account_user_id_idx').on(table.userId)]
);

export const verification = sqliteTable(
	'verification',
	{
		id: text('id').primaryKey(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [index('verification_identifier_idx').on(table.identifier)]
);

export const twoFactor = sqliteTable(
	'two_factor',
	{
		id: text('id').primaryKey(),
		secret: text('secret').notNull(),
		backupCodes: text('backup_codes').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		verified: integer('verified', { mode: 'boolean' }).notNull().default(true),
		failedVerificationCount: integer('failed_verification_count').notNull().default(0),
		lockedUntil: integer('locked_until', { mode: 'timestamp' })
	},
	(table) => [index('two_factor_user_id_idx').on(table.userId)]
);

export const INCOME_MODES = ['with_income', 'no_income'] as const;
export type IncomeMode = (typeof INCOME_MODES)[number];

export const userSettings = sqliteTable('user_settings', {
	id: text('id').primaryKey(),
	userId: text('user_id')
		.notNull()
		.unique()
		.references(() => user.id, { onDelete: 'cascade' }),
	payDay: integer('pay_day').notNull(),
	incomeMode: text('income_mode', { enum: INCOME_MODES }).notNull().default('with_income'),
	language: text('language').notNull().default('id'),
	theme: text('theme').notNull().default('light'),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const incomeSource = sqliteTable(
	'income_source',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		periodId: text('period_id').references(() => monthlyPeriod.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		amount: integer('amount').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [index('income_source_user_id_period_id_idx').on(table.userId, table.periodId)]
);

export const categoryTemplate = sqliteTable('category_template', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	description: text('description'),
	categories: text('categories').notNull(),
	isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
	createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const monthlyPeriod = sqliteTable(
	'monthly_period',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		startDate: text('start_date').notNull(),
		endDate: text('end_date').notNull(),
		payDay: integer('pay_day').notNull(),
		totalIncome: integer('total_income').notNull(),
		incomeMode: text('income_mode', { enum: INCOME_MODES }).notNull().default('with_income'),
		status: text('status').notNull().default('active'),
		aiSummary: text('ai_summary'),
		incomeConfirmedAt: integer('income_confirmed_at', { mode: 'timestamp' }),
		payDateConfirmedFor: text('pay_date_confirmed_for'),
		nextPayDateOverride: text('next_pay_date_override'),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [
		index('monthly_period_user_status_start_idx').on(
			table.userId,
			table.status,
			table.startDate,
			table.createdAt
		),
		uniqueIndex('monthly_period_single_active_uidx')
			.on(table.userId)
			.where(sql`${table.status} = 'active'`)
	]
);

export type MonthlyPeriod = typeof monthlyPeriod.$inferSelect;

export const category = sqliteTable(
	'category',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		periodId: text('period_id')
			.notNull()
			.references(() => monthlyPeriod.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		percentage: real('percentage').notNull(),
		isSavings: integer('is_savings', { mode: 'boolean' }).notNull().default(false),
		status: text('status').notNull().default('active'),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [index('category_user_id_period_id_idx').on(table.userId, table.periodId)]
);

export const expense = sqliteTable(
	'expense',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		periodId: text('period_id')
			.notNull()
			.references(() => monthlyPeriod.id, { onDelete: 'cascade' }),
		categoryId: text('category_id')
			.notNull()
			.references(() => category.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		amount: integer('amount').notNull(),
		date: text('date').notNull(),
		time: text('time'),
		notes: text('notes'),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [
		index('expense_user_period_date_idx').on(
			table.userId,
			table.periodId,
			table.date,
			table.createdAt
		),
		index('expense_user_period_amount_idx').on(
			table.userId,
			table.periodId,
			table.amount,
			table.date,
			table.createdAt
		),
		index('expense_user_period_category_amount_idx').on(
			table.userId,
			table.periodId,
			table.categoryId,
			table.amount
		),
		index('expense_category_id_idx').on(table.categoryId),
		index('expense_date_idx').on(table.date)
	]
);

export const adminInvitations = sqliteTable('admin_invitations', {
	id: text('id').primaryKey(),
	email: text('email').notNull(),
	token: text('token').notNull().unique(),
	invitedBy: text('invited_by')
		.notNull()
		.references(() => user.id),
	status: text('status', { enum: ['pending', 'accepted', 'revoked'] })
		.notNull()
		.default('pending'),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
	acceptedAt: integer('accepted_at', { mode: 'timestamp_ms' }),
	revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

export const appFeedback = sqliteTable(
	'app_feedback',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		type: text('type', { enum: ['review', 'feedback'] }).notNull(),
		rating: integer('rating'),
		category: text('category', { enum: ['bug', 'feature', 'general'] }),
		content: text('content').notNull(),
		currentRoute: text('current_route'),
		deviceInfo: text('device_info'),
		status: text('status', { enum: ['pending', 'reviewed', 'resolved'] })
			.notNull()
			.default('pending'),
		isFeatured: integer('is_featured', { mode: 'boolean' }).notNull().default(false),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [
		index('app_feedback_user_id_idx').on(table.userId),
		index('app_feedback_type_idx').on(table.type),
		index('app_feedback_status_idx').on(table.status),
		index('app_feedback_created_at_idx').on(table.createdAt)
	]
);

export type AppFeedback = typeof appFeedback.$inferSelect;
export type NewAppFeedback = typeof appFeedback.$inferInsert;

export const IN_APP_NOTIFICATION_TYPES = [
	'budget_warning',
	'budget_exceeded',
	'savings_progress',
	'savings_goal',
	'payday_confirm',
	'h_minus_two_lock',
	'h_minus_one_lock',
	'daily_reminder',
	'blog_published',
	'system'
] as const;

export type InAppNotificationType = (typeof IN_APP_NOTIFICATION_TYPES)[number];

export const inAppNotification = sqliteTable(
	'in_app_notification',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		type: text('type', { enum: IN_APP_NOTIFICATION_TYPES }).notNull(),
		dataJson: text('data_json').notNull(),
		actionUrl: text('action_url'),
		readAt: integer('read_at', { mode: 'timestamp' }),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [
		index('in_app_notification_user_created_idx').on(table.userId, table.createdAt),
		index('in_app_notification_user_read_idx').on(table.userId, table.readAt)
	]
);

export type InAppNotification = typeof inAppNotification.$inferSelect;
export type NewInAppNotification = typeof inAppNotification.$inferInsert;

export const notificationDispatchLog = sqliteTable(
	'notification_dispatch_log',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		eventKey: text('event_key').notNull(),
		sentAt: integer('sent_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [
		uniqueIndex('notification_dispatch_log_user_event_uidx').on(table.userId, table.eventKey)
	]
);

export type NotificationDispatchLog = typeof notificationDispatchLog.$inferSelect;

export const pushSubscription = sqliteTable(
	'push_subscription',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		endpoint: text('endpoint').notNull(),
		p256dh: text('p256dh').notNull(),
		auth: text('auth').notNull(),
		deviceLabel: text('device_label').notNull(),
		userAgent: text('user_agent'),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp' }),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [
		uniqueIndex('push_subscription_endpoint_uidx').on(table.endpoint),
		index('push_subscription_user_id_idx').on(table.userId)
	]
);

export type PushSubscriptionRecord = typeof pushSubscription.$inferSelect;
export type NewPushSubscriptionRecord = typeof pushSubscription.$inferInsert;

export const notificationPreference = sqliteTable(
	'notification_preference',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		pushEnabled: integer('push_enabled', { mode: 'boolean' }).notNull().default(false),
		dailyExpenseReminder: integer('daily_expense_reminder', { mode: 'boolean' })
			.notNull()
			.default(true),
		dailyReminderHour: integer('daily_reminder_hour').notNull().default(20),
		paydayReminder: integer('payday_reminder', { mode: 'boolean' }).notNull().default(true),
		hMinusLockReminder: integer('h_minus_lock_reminder', { mode: 'boolean' })
			.notNull()
			.default(true),
		budgetAlertThreshold: integer('budget_alert_threshold').notNull().default(80),
		savingsMilestoneEnabled: integer('savings_milestone_enabled', { mode: 'boolean' })
			.notNull()
			.default(true),
		blogUpdatesEnabled: integer('blog_updates_enabled', { mode: 'boolean' })
			.notNull()
			.default(true),
		timezone: text('timezone').notNull().default('Asia/Jakarta'),
		createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
	},
	(table) => [uniqueIndex('notification_preference_user_id_uidx').on(table.userId)]
);

export type NotificationPreference = typeof notificationPreference.$inferSelect;
export type NewNotificationPreference = typeof notificationPreference.$inferInsert;
