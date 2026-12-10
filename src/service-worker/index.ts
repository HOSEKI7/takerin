/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { self } from '$app/service-worker';
import { version } from '$app/env';
import { immutable, assets, prerendered } from '$app/manifest';
import { resolve } from '$app/paths';

const CACHE_NAME = `takerin-${version}`;

const resolveUrl = resolve as (pathname: string) => string;

// Resolve static and build asset paths
const PRECACHE_URLS = [
	...immutable.map((asset) => resolveUrl(asset.path)),
	...assets.map((asset) => resolveUrl(asset.path)),
	...prerendered.map((asset) => resolveUrl(asset.path)),
	resolveUrl('/offline')
];

const PRECACHE_SET = new Set(PRECACHE_URLS);

self.addEventListener('install', (event) => {
	async function initCache() {
		const cache = await caches.open(CACHE_NAME);
		// Precache all immutable assets, static assets, and the offline fallback page
		await cache.addAll(Array.from(PRECACHE_SET));
		await self.skipWaiting();
	}

	event.waitUntil(initCache());
});

self.addEventListener('activate', (event) => {
	async function cleanupOldCaches() {
		const keys = await caches.keys();
		for (const key of keys) {
			if (key !== CACHE_NAME) {
				await caches.delete(key);
			}
		}
		await self.clients.claim();
	}

	event.waitUntil(cleanupOldCaches());
});

async function fetchAndCache(request: Request, cache: Cache): Promise<Response> {
	const networkResponse = await fetch(request);
	if (networkResponse.status === 200) {
		void cache.put(request, networkResponse.clone());
	}
	return networkResponse;
}

self.addEventListener('fetch', (event) => {
	// Only handle GET requests
	if (event.request.method !== 'GET') return;

	const url = new URL(event.request.url);

	// Only handle same-origin requests
	if (url.origin !== self.location.origin) return;

	// Do not intercept authentication or notification API endpoints
	if (url.pathname.startsWith('/api/auth') || url.pathname.startsWith('/api/notifications')) {
		return;
	}

	async function respond(): Promise<Response> {
		const cache = await caches.open(CACHE_NAME);

		// 1. Static and immutable build assets: Cache-First
		if (PRECACHE_SET.has(url.pathname)) {
			const cachedResponse = await cache.match(url.pathname);
			if (cachedResponse) {
				return cachedResponse;
			}
		}

		// 2. Navigation requests (HTML document views e.g. /dashboard)
		if (event.request.mode === 'navigate') {
			try {
				return await fetchAndCache(event.request, cache);
			} catch (err) {
				// Fall back to previously cached page if available (or cached dashboard shell)
				const cachedPage =
					(await cache.match(event.request)) ||
					(url.pathname === '/dashboard' ? await cache.match(resolveUrl('/dashboard')) : undefined);

				if (cachedPage) {
					return cachedPage;
				}

				// Otherwise return the pre-cached offline fallback page
				const offlineFallback = await cache.match(resolveUrl('/offline'));
				if (offlineFallback) {
					return offlineFallback;
				}

				throw err;
			}
		}

		// 3. For SvelteKit data endpoints (__data.json) & other assets: Network-First with cache fallback
		try {
			return await fetchAndCache(event.request, cache);
		} catch (err) {
			const cachedResponse = await cache.match(event.request);
			if (cachedResponse) {
				return cachedResponse;
			}
			throw err;
		}
	}

	event.respondWith(respond());
});

interface PushPayloadData {
	title: string;
	body: string;
	icon: string;
	badge: string;
	tag: string;
	url: string;
}

interface PushSubscriptionChangeLikeEvent extends ExtendableEvent {
	oldSubscription?: PushSubscription | null;
	newSubscription?: PushSubscription | null;
}

function safeSwTargetPath(raw: unknown): string {
	if (typeof raw !== 'string') return resolveUrl('/dashboard');
	const trimmed = raw.trim();
	if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
		return resolveUrl('/dashboard');
	}
	return resolveUrl(trimmed);
}

function parsePushPayload(event: PushEvent): PushPayloadData {
	const fallback: PushPayloadData = {
		title: 'Takerin',
		body: '',
		icon: resolveUrl('/icons/icon-192.png'),
		badge: resolveUrl('/icons/badge-96.png'),
		tag: 'takerin-notification',
		url: resolveUrl('/dashboard')
	};

	if (!event.data) return fallback;

	try {
		const raw = event.data.json() as Record<string, unknown>;
		if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
			return {
				title:
					typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : fallback.title,
				body: typeof raw.body === 'string' ? raw.body : '',
				icon:
					typeof raw.icon === 'string' && raw.icon.startsWith('/')
						? resolveUrl(raw.icon)
						: fallback.icon,
				badge:
					typeof raw.badge === 'string' && raw.badge.startsWith('/')
						? resolveUrl(raw.badge)
						: fallback.badge,
				tag: typeof raw.tag === 'string' && raw.tag.trim() ? raw.tag.trim() : fallback.tag,
				url: safeSwTargetPath(raw.url)
			};
		}
	} catch {
		try {
			const textBody = event.data.text();
			if (textBody) {
				return { ...fallback, body: textBody };
			}
		} catch {
			// Fall back to default payload
		}
	}

	return fallback;
}

self.addEventListener('push', (event) => {
	const payload = parsePushPayload(event);

	const options: NotificationOptions & { renotify?: boolean } = {
		body: payload.body,
		icon: payload.icon,
		badge: payload.badge,
		tag: payload.tag,
		renotify: Boolean(payload.tag),
		data: { url: payload.url }
	};

	event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();

	const targetPath = safeSwTargetPath(
		(event.notification.data as { url?: unknown } | undefined)?.url
	);
	const targetUrl = new URL(targetPath, self.location.origin).href;

	async function openOrFocusClient() {
		const windowClients = await self.clients.matchAll({
			type: 'window',
			includeUncontrolled: true
		});

		const exactClient = windowClients.find((client) => client.url === targetUrl);
		const sameOriginClient =
			exactClient ??
			windowClients.find((client) => {
				try {
					return new URL(client.url).origin === self.location.origin;
				} catch {
					return false;
				}
			});

		if (sameOriginClient) {
			if (sameOriginClient.url !== targetUrl && 'navigate' in sameOriginClient) {
				try {
					await sameOriginClient.navigate(targetUrl);
				} catch {
					// Fallback to focusing the existing window if navigate fails
				}
			}
			if ('focus' in sameOriginClient) {
				return sameOriginClient.focus();
			}
		}

		return self.clients.openWindow(targetUrl);
	}

	event.waitUntil(openOrFocusClient());
});

function swBase64UrlToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
	const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
	const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
	const rawData = atob(base64);
	const buffer = new ArrayBuffer(rawData.length);
	const bytes = new Uint8Array(buffer);
	for (let i = 0; i < rawData.length; i += 1) {
		bytes[i] = rawData.charCodeAt(i);
	}
	return bytes;
}

self.addEventListener('pushsubscriptionchange', (rawEvent) => {
	const event = rawEvent as PushSubscriptionChangeLikeEvent;

	async function syncSubscription() {
		try {
			let nextSubscription = event.newSubscription ?? null;

			if (!nextSubscription) {
				let appServerKey = event.oldSubscription?.options?.applicationServerKey ?? null;
				if (!appServerKey) {
					const keyRes = await fetch(resolveUrl('/api/notifications/vapid-key'), {
						credentials: 'same-origin'
					});
					if (keyRes.ok) {
						const keyData = (await keyRes.json()) as {
							configured?: boolean;
							publicKey?: string | null;
						};
						if (keyData.configured && keyData.publicKey) {
							appServerKey = swBase64UrlToUint8Array(keyData.publicKey);
						}
					}
				}

				if (appServerKey) {
					nextSubscription = await self.registration.pushManager.subscribe({
						userVisibleOnly: true,
						applicationServerKey: appServerKey
					});
				}
			}

			if (!nextSubscription) return;

			const json = nextSubscription.toJSON();
			if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;

			await fetch(resolveUrl('/api/notifications/subscribe'), {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				credentials: 'same-origin',
				body: JSON.stringify({
					endpoint: json.endpoint,
					keys: {
						p256dh: json.keys.p256dh,
						auth: json.keys.auth
					},
					oldEndpoint: event.oldSubscription?.endpoint,
					timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
				})
			});
		} catch {
			// Silently skip background sync failure (e.g. unauthenticated session)
		}
	}

	event.waitUntil(syncSubscription());
});
