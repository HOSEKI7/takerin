import { buildPushPayload, type PushMessage, type VapidKeys } from '@block65/webcrypto-web-push';
import { getRuntimeEnv } from '#lib/server/env.js';
import {
	deletePushSubscriptionsByIds,
	getUserPushSubscriptions,
	markPushSubscriptionsUsed
} from '#lib/server/db/notifications.js';

export interface WebPushPayload {
	title: string;
	body: string;
	url?: string;
	tag?: string;
	icon?: string;
	badge?: string;
	urgency?: 'low' | 'normal' | 'high';
	ttl?: number;
}

export interface WebPushDispatchResult {
	configured: boolean;
	attempted: number;
	sent: number;
	failed: number;
	removedExpired: number;
}

const DEFAULT_VAPID_SUBJECT = 'mailto:admin@takerin.my.id';
const TOPIC_SAFE_REGEX = /^[A-Za-z0-9_-]{1,32}$/;

/**
 * Resolves trimmed VAPID configuration from Cloudflare runtime or Node environment.
 * Returns null when public or private keys are missing.
 */
export function getVapidKeys(platformEnv?: unknown): VapidKeys | null {
	const publicKey = getRuntimeEnv('VAPID_PUBLIC_KEY', platformEnv)?.trim();
	const privateKey = getRuntimeEnv('VAPID_PRIVATE_KEY', platformEnv)?.trim();
	const subject = getRuntimeEnv('VAPID_SUBJECT', platformEnv)?.trim() || DEFAULT_VAPID_SUBJECT;

	if (!publicKey || !privateKey) {
		return null;
	}

	return {
		publicKey,
		privateKey,
		subject
	};
}

/**
 * Returns the VAPID public key safe for client subscription calls, or null if server push is unconfigured.
 */
export function getVapidPublicKey(platformEnv?: unknown): string | null {
	return getVapidKeys(platformEnv)?.publicKey ?? null;
}

function sanitizePushTopic(tag?: string): string | undefined {
	if (!tag) return undefined;
	return TOPIC_SAFE_REGEX.test(tag) ? tag : undefined;
}

/**
 * Sends a Web Push payload concurrently to all subscribed devices belonging to a user.
 * Automatically updates `lastUsedAt` for delivered endpoints and prunes 404/410 expired subscriptions.
 */
export async function sendPushToUser(
	d1: D1Database,
	platformEnv: unknown,
	userId: string,
	payload: WebPushPayload,
	fetchFn: typeof fetch = fetch
): Promise<WebPushDispatchResult> {
	const vapid = getVapidKeys(platformEnv);
	if (!vapid) {
		return { configured: false, attempted: 0, sent: 0, failed: 0, removedExpired: 0 };
	}

	const subscriptions = await getUserPushSubscriptions(d1, userId);
	if (subscriptions.length === 0) {
		return { configured: true, attempted: 0, sent: 0, failed: 0, removedExpired: 0 };
	}

	const topic = sanitizePushTopic(payload.tag);
	const pushMessage: PushMessage = {
		data: {
			title: payload.title,
			body: payload.body,
			icon: payload.icon ?? '/icons/icon-192.png',
			badge: payload.badge ?? '/icons/badge-96.png',
			tag: payload.tag ?? 'takerin-notification',
			url: payload.url ?? '/dashboard'
		},
		options: {
			ttl: payload.ttl ?? 86400,
			urgency: payload.urgency ?? 'normal',
			...(topic ? { topic } : {})
		}
	};

	const outcomes = await Promise.allSettled(
		subscriptions.map(async (sub) => {
			const requestInit = await buildPushPayload(
				pushMessage,
				{
					endpoint: sub.endpoint,
					expirationTime: null,
					keys: {
						p256dh: sub.p256dh,
						auth: sub.auth
					}
				},
				vapid
			);

			const response = await fetchFn(sub.endpoint, {
				method: requestInit.method,
				headers: requestInit.headers,
				body: requestInit.body
			});

			return { id: sub.id, status: response.status, ok: response.ok };
		})
	);

	const succeededIds: string[] = [];
	const expiredIds: string[] = [];
	let failed = 0;

	for (let i = 0; i < outcomes.length; i++) {
		const outcome = outcomes[i];
		const subId = subscriptions[i].id;

		if (outcome.status === 'fulfilled') {
			if (outcome.value.ok) {
				succeededIds.push(outcome.value.id);
			} else if (outcome.value.status === 404 || outcome.value.status === 410) {
				expiredIds.push(outcome.value.id);
			} else {
				failed += 1;
				console.error(
					JSON.stringify({
						component: 'web-push',
						event: 'delivery_rejected',
						subscriptionId: subId,
						status: outcome.value.status
					})
				);
			}
		} else {
			failed += 1;
			console.error(
				JSON.stringify({
					component: 'web-push',
					event: 'delivery_error',
					subscriptionId: subId,
					error: outcome.reason instanceof Error ? outcome.reason.message : 'Unknown error'
				})
			);
		}
	}

	await Promise.all([
		markPushSubscriptionsUsed(d1, succeededIds),
		deletePushSubscriptionsByIds(d1, expiredIds, userId)
	]);

	return {
		configured: true,
		attempted: subscriptions.length,
		sent: succeededIds.length,
		failed,
		removedExpired: expiredIds.length
	};
}
