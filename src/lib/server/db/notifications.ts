import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from './index.js';
import * as schema from './schema.js';
import type { InAppNotificationDTO, InAppNotificationType } from '#lib/notifications/types.js';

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
