import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from './index.js';
import * as schema from './schema.js';
import { invalidateActivePeriodCache } from './period.js';
import type {
	InAppNotificationDTO,
	InAppNotificationType,
	NotificationPreferenceDTO,
	PushSubscriptionItemDTO
} from '#lib/notifications/types.js';
import {
	DEFAULT_TIMEZONE,
	normalizeBudgetAlertThreshold,
	type NotificationPreferencePatchInput
} from '#lib/validation/notifications.js';

export interface CreateInAppNotificationParams {
	userId: string;
	type: InAppNotificationType;
	data: Record<string, string | number | boolean>;
	actionUrl?: string | null;
}

export interface InAppNotificationFeed {
	items: InAppNotificationDTO[];
	unreadCount: number;
}

function safeParseNotificationData(raw: string): Record<string, string | number | boolean> {
	try {
		const parsed = JSON.parse(raw);
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			return parsed as Record<string, string | number | boolean>;
		}
	} catch {
		// Ignore malformed JSON and fall back to empty payload
	}
	return {};
}

function toNotificationDTO(row: schema.InAppNotification): InAppNotificationDTO {
	return {
		id: row.id,
		type: row.type,
		data: safeParseNotificationData(row.dataJson),
		actionUrl: row.actionUrl ?? null,
		readAt: row.readAt ? row.readAt.toISOString() : null,
		createdAt: row.createdAt.toISOString()
	};
}

/**
 * Persists a new in-app notification for the given user.
 */
export async function createInAppNotification(
	d1: D1Database,
	params: CreateInAppNotificationParams
): Promise<InAppNotificationDTO> {
	const db = getDb(d1);
	const now = new Date();
	const record: schema.NewInAppNotification = {
		id: 'notif-' + crypto.randomUUID(),
		userId: params.userId,
		type: params.type,
		dataJson: JSON.stringify(params.data),
		actionUrl: params.actionUrl ?? null,
		readAt: null,
		createdAt: now
	};

	await db.insert(schema.inAppNotification).values(record);

	return {
		id: record.id,
		type: record.type,
		data: params.data,
		actionUrl: record.actionUrl ?? null,
		readAt: null,
		createdAt: now.toISOString()
	};
}

/**
 * Fetches recent in-app notifications and unread counter for a user.
 */
export async function getInAppNotifications(
	d1: D1Database,
	userId: string,
	options?: { limit?: number }
): Promise<InAppNotificationFeed> {
	const db = getDb(d1);
	const limit = Math.max(1, Math.min(50, options?.limit ?? 20));

	const [rows, unreadRows] = await Promise.all([
		db
			.select()
			.from(schema.inAppNotification)
			.where(eq(schema.inAppNotification.userId, userId))
			.orderBy(desc(schema.inAppNotification.createdAt))
			.limit(limit),
		db
			.select({ total: count() })
			.from(schema.inAppNotification)
			.where(
				and(eq(schema.inAppNotification.userId, userId), isNull(schema.inAppNotification.readAt))
			)
	]);

	return {
		items: rows.map(toNotificationDTO),
		unreadCount: unreadRows[0]?.total ?? 0
	};
}

/**
 * Marks a single unread notification as read for the authenticated owner.
 */
export async function markInAppNotificationRead(
	d1: D1Database,
	userId: string,
	notificationId: string
): Promise<{ updated: boolean }> {
	const db = getDb(d1);
	const updatedRows = await db
		.update(schema.inAppNotification)
		.set({ readAt: new Date() })
		.where(
			and(
				eq(schema.inAppNotification.id, notificationId),
				eq(schema.inAppNotification.userId, userId),
				isNull(schema.inAppNotification.readAt)
			)
		)
		.returning({ id: schema.inAppNotification.id });

	return { updated: updatedRows.length > 0 };
}

/**
 * Marks all unread notifications for the user as read.
 */
export async function markAllInAppNotificationsRead(
	d1: D1Database,
	userId: string
): Promise<{ count: number }> {
	const db = getDb(d1);
	const updatedRows = await db
		.update(schema.inAppNotification)
		.set({ readAt: new Date() })
		.where(
			and(eq(schema.inAppNotification.userId, userId), isNull(schema.inAppNotification.readAt))
		)
		.returning({ id: schema.inAppNotification.id });

	return { count: updatedRows.length };
}

/**
 * Atomically claims an idempotency key for a user notification event.
 * Returns true if this call claimed the key (safe to dispatch), false if already sent.
 */
export async function tryClaimNotificationDispatch(
	d1: D1Database,
	userId: string,
	eventKey: string
): Promise<boolean> {
	const db = getDb(d1);
	const inserted = await db
		.insert(schema.notificationDispatchLog)
		.values({
			id: 'nlog-' + crypto.randomUUID(),
			userId,
			eventKey,
			sentAt: new Date()
		})
		.onConflictDoNothing()
		.returning({ id: schema.notificationDispatchLog.id });

	return inserted.length > 0;
}

export function buildDefaultNotificationPreference(): NotificationPreferenceDTO {
	return {
		pushEnabled: false,
		dailyExpenseReminder: true,
		dailyReminderHour: 20,
		paydayReminder: true,
		hMinusLockReminder: true,
		budgetAlertThreshold: 80,
		savingsMilestoneEnabled: true,
		blogUpdatesEnabled: true,
		timezone: DEFAULT_TIMEZONE
	};
}

function toPreferenceDTO(row: schema.NotificationPreference): NotificationPreferenceDTO {
	return {
		pushEnabled: row.pushEnabled,
		dailyExpenseReminder: row.dailyExpenseReminder,
		dailyReminderHour: row.dailyReminderHour,
		paydayReminder: row.paydayReminder,
		hMinusLockReminder: row.hMinusLockReminder,
		budgetAlertThreshold: normalizeBudgetAlertThreshold(row.budgetAlertThreshold),
		savingsMilestoneEnabled: row.savingsMilestoneEnabled,
		blogUpdatesEnabled: row.blogUpdatesEnabled,
		timezone: row.timezone || DEFAULT_TIMEZONE
	};
}

function toSubscriptionItemDTO(row: schema.PushSubscriptionRecord): PushSubscriptionItemDTO {
	return {
		id: row.id,
		endpoint: row.endpoint,
		deviceLabel: row.deviceLabel,
		lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
		createdAt: row.createdAt.toISOString()
	};
}

/**
 * Fetches notification preferences for a user, returning sensible defaults when not yet configured.
 */
export async function getNotificationPreference(
	d1: D1Database,
	userId: string
): Promise<NotificationPreferenceDTO> {
	const db = getDb(d1);
	const rows = await db
		.select()
		.from(schema.notificationPreference)
		.where(eq(schema.notificationPreference.userId, userId))
		.limit(1);

	return rows[0] ? toPreferenceDTO(rows[0]) : buildDefaultNotificationPreference();
}

/**
 * Creates or updates notification preferences for a user.
 */
export async function upsertNotificationPreference(
	d1: D1Database,
	userId: string,
	patch: NotificationPreferencePatchInput
): Promise<NotificationPreferenceDTO> {
	const db = getDb(d1);
	const now = new Date();
	const defaults = buildDefaultNotificationPreference();

	const rows = await db
		.insert(schema.notificationPreference)
		.values({
			id: 'npref-' + crypto.randomUUID(),
			userId,
			pushEnabled: patch.pushEnabled ?? defaults.pushEnabled,
			dailyExpenseReminder: patch.dailyExpenseReminder ?? defaults.dailyExpenseReminder,
			dailyReminderHour: patch.dailyReminderHour ?? defaults.dailyReminderHour,
			paydayReminder: patch.paydayReminder ?? defaults.paydayReminder,
			hMinusLockReminder: patch.hMinusLockReminder ?? defaults.hMinusLockReminder,
			budgetAlertThreshold: patch.budgetAlertThreshold ?? defaults.budgetAlertThreshold,
			savingsMilestoneEnabled: patch.savingsMilestoneEnabled ?? defaults.savingsMilestoneEnabled,
			blogUpdatesEnabled: defaults.blogUpdatesEnabled,
			timezone: patch.timezone ?? defaults.timezone,
			createdAt: now,
			updatedAt: now
		})
		.onConflictDoUpdate({
			target: schema.notificationPreference.userId,
			set: {
				...(patch.pushEnabled !== undefined ? { pushEnabled: patch.pushEnabled } : {}),
				...(patch.dailyExpenseReminder !== undefined
					? { dailyExpenseReminder: patch.dailyExpenseReminder }
					: {}),
				...(patch.dailyReminderHour !== undefined
					? { dailyReminderHour: patch.dailyReminderHour }
					: {}),
				...(patch.paydayReminder !== undefined ? { paydayReminder: patch.paydayReminder } : {}),
				...(patch.hMinusLockReminder !== undefined
					? { hMinusLockReminder: patch.hMinusLockReminder }
					: {}),
				...(patch.budgetAlertThreshold !== undefined
					? { budgetAlertThreshold: patch.budgetAlertThreshold }
					: {}),
				...(patch.savingsMilestoneEnabled !== undefined
					? { savingsMilestoneEnabled: patch.savingsMilestoneEnabled }
					: {}),
				...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
				updatedAt: now
			}
		})
		.returning();

	if (patch.timezone !== undefined) {
		invalidateActivePeriodCache(userId);
	}

	return toPreferenceDTO(rows[0]);
}

/**
 * Returns full push subscription records (server-side dispatch only).
 */
export async function getUserPushSubscriptions(
	d1: D1Database,
	userId: string
): Promise<schema.PushSubscriptionRecord[]> {
	const db = getDb(d1);
	return db
		.select()
		.from(schema.pushSubscription)
		.where(eq(schema.pushSubscription.userId, userId))
		.orderBy(desc(schema.pushSubscription.createdAt));
}

/**
 * Lists sanitized push subscription items for display in /settings.
 */
export async function listUserPushSubscriptionItems(
	d1: D1Database,
	userId: string
): Promise<PushSubscriptionItemDTO[]> {
	const rows = await getUserPushSubscriptions(d1, userId);
	return rows.map(toSubscriptionItemDTO);
}

/**
 * Registers or updates a device's Web Push subscription and activates push preferences if needed.
 */
export async function upsertPushSubscription(
	d1: D1Database,
	params: {
		userId: string;
		endpoint: string;
		p256dh: string;
		auth: string;
		deviceLabel: string;
		userAgent?: string | null;
		timezone?: string;
	}
): Promise<{ subscription: PushSubscriptionItemDTO; preferences: NotificationPreferenceDTO }> {
	const db = getDb(d1);
	const now = new Date();

	const insertedRows = await db
		.insert(schema.pushSubscription)
		.values({
			id: 'psub-' + crypto.randomUUID(),
			userId: params.userId,
			endpoint: params.endpoint,
			p256dh: params.p256dh,
			auth: params.auth,
			deviceLabel: params.deviceLabel,
			userAgent: params.userAgent ?? null,
			lastUsedAt: null,
			createdAt: now,
			updatedAt: now
		})
		.onConflictDoUpdate({
			target: schema.pushSubscription.endpoint,
			set: {
				userId: params.userId,
				p256dh: params.p256dh,
				auth: params.auth,
				deviceLabel: params.deviceLabel,
				userAgent: params.userAgent ?? null,
				updatedAt: now
			}
		})
		.returning();

	const existingPrefRows = await db
		.select()
		.from(schema.notificationPreference)
		.where(eq(schema.notificationPreference.userId, params.userId))
		.limit(1);

	let preferences: NotificationPreferenceDTO;
	if (!existingPrefRows[0]) {
		preferences = await upsertNotificationPreference(d1, params.userId, {
			pushEnabled: true,
			timezone: params.timezone ?? DEFAULT_TIMEZONE
		});
	} else if (!existingPrefRows[0].pushEnabled) {
		preferences = await upsertNotificationPreference(d1, params.userId, {
			pushEnabled: true
		});
	} else {
		preferences = toPreferenceDTO(existingPrefRows[0]);
	}

	return {
		subscription: toSubscriptionItemDTO(insertedRows[0]),
		preferences
	};
}

async function reconcilePushEnabledAfterDeletion(
	d1: D1Database,
	userId: string
): Promise<{ remainingCount: number; pushEnabled: boolean }> {
	const db = getDb(d1);
	const countRows = await db
		.select({ total: count() })
		.from(schema.pushSubscription)
		.where(eq(schema.pushSubscription.userId, userId));

	const remainingCount = countRows[0]?.total ?? 0;

	if (remainingCount === 0) {
		const prefRows = await db
			.select({ id: schema.notificationPreference.id })
			.from(schema.notificationPreference)
			.where(eq(schema.notificationPreference.userId, userId))
			.limit(1);

		if (prefRows[0]) {
			const updatedPref = await upsertNotificationPreference(d1, userId, { pushEnabled: false });
			return { remainingCount, pushEnabled: updatedPref.pushEnabled };
		}
		return { remainingCount, pushEnabled: false };
	}

	const pref = await getNotificationPreference(d1, userId);
	return { remainingCount, pushEnabled: pref.pushEnabled };
}

/**
 * Deletes one device subscription owned by the given user, disabling push if no devices remain.
 */
export async function deletePushSubscription(
	d1: D1Database,
	userId: string,
	target: { id?: string; endpoint?: string }
): Promise<{ deletedCount: number; remainingCount: number; pushEnabled: boolean }> {
	const db = getDb(d1);
	const conditions = [eq(schema.pushSubscription.userId, userId)];
	if (target.id) {
		conditions.push(eq(schema.pushSubscription.id, target.id));
	}
	if (target.endpoint) {
		conditions.push(eq(schema.pushSubscription.endpoint, target.endpoint));
	}

	const deleted = await db
		.delete(schema.pushSubscription)
		.where(and(...conditions))
		.returning({ id: schema.pushSubscription.id });

	const state = await reconcilePushEnabledAfterDeletion(d1, userId);

	return {
		deletedCount: deleted.length,
		remainingCount: state.remainingCount,
		pushEnabled: state.pushEnabled
	};
}

/**
 * Updates `lastUsedAt` timestamps after successful Web Push deliveries.
 */
export async function markPushSubscriptionsUsed(d1: D1Database, ids: string[]): Promise<void> {
	if (ids.length === 0) return;
	const db = getDb(d1);
	await db
		.update(schema.pushSubscription)
		.set({ lastUsedAt: new Date(), updatedAt: new Date() })
		.where(inArray(schema.pushSubscription.id, ids));
}

/**
 * Deletes stale/revoked push subscriptions (e.g. HTTP 404 or 410 responses from push gateway)
 * and disables `pushEnabled` if the user has no remaining connected devices.
 */
export async function deletePushSubscriptionsByIds(
	d1: D1Database,
	ids: string[],
	userId?: string
): Promise<void> {
	if (ids.length === 0) return;
	const db = getDb(d1);
	await db.delete(schema.pushSubscription).where(inArray(schema.pushSubscription.id, ids));

	if (userId) {
		await reconcilePushEnabledAfterDeletion(d1, userId);
	}
}

/**
 * Resolves the user's preferred UI/notification language (`'id'` or `'en'`).
 */
export async function getUserNotificationLanguage(
	d1: D1Database,
	userId: string
): Promise<'id' | 'en'> {
	const db = getDb(d1);
	const rows = await db
		.select({ language: schema.userSettings.language })
		.from(schema.userSettings)
		.where(eq(schema.userSettings.userId, userId))
		.limit(1);

	return rows[0]?.language === 'en' ? 'en' : 'id';
}
