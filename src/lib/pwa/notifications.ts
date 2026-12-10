import { isIOS, isStandalone } from './index.js';
import type {
	NotificationPreferenceDTO,
	PushSubscriptionItemDTO
} from '#lib/notifications/types.js';

export type PushClientErrorCode =
	| 'UNSUPPORTED'
	| 'IOS_INSTALL_REQUIRED'
	| 'PERMISSION_DENIED'
	| 'PERMISSION_DISMISSED'
	| 'SW_NOT_READY'
	| 'BRAVE_PUSH_DISABLED'
	| 'PUSH_SERVICE_UNAVAILABLE'
	| 'SERVER_ERROR';

export class PushClientError extends Error {
	readonly code: PushClientErrorCode;

	constructor(code: PushClientErrorCode, message?: string) {
		super(message ?? code);
		this.name = 'PushClientError';
		this.code = code;
	}
}

export interface PushCapabilities {
	supported: boolean;
	isIOS: boolean;
	isStandalone: boolean;
	requiresIOSInstall: boolean;
	isBrave: boolean;
	permission: NotificationPermission;
}

interface NavigatorWithBrave extends Navigator {
	brave?: {
		isBrave?: () => Promise<boolean>;
	};
}

/**
 * Converts a URL-safe base64 VAPID public key string into an ArrayBuffer-backed Uint8Array
 * compatible with `PushManager.subscribe({ applicationServerKey })`.
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
	const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
	const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
	const rawData = window.atob(base64);
	const buffer = new ArrayBuffer(rawData.length);
	const outputArray = new Uint8Array(buffer);

	for (let i = 0; i < rawData.length; i += 1) {
		outputArray[i] = rawData.charCodeAt(i);
	}

	return outputArray;
}

/**
 * Detects whether the current browser is Brave so specific push privacy guidance can be shown.
 */
export async function detectBraveBrowser(): Promise<boolean> {
	if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
	try {
		const nav = navigator as NavigatorWithBrave;
		if (typeof nav.brave?.isBrave === 'function') {
			return Boolean(await nav.brave.isBrave());
		}
	} catch {
		// Ignore Brave detection failures
	}
	return false;
}

/**
 * Resolves browser, PWA standalone, iOS, permission, and Web Push support capabilities.
 */
export async function detectPushCapabilities(): Promise<PushCapabilities> {
	if (typeof window === 'undefined' || typeof navigator === 'undefined') {
		return {
			supported: false,
			isIOS: false,
			isStandalone: false,
			requiresIOSInstall: false,
			isBrave: false,
			permission: 'default'
		};
	}

	const ios = isIOS();
	const standalone = isStandalone();
	const requiresIOSInstall = ios && !standalone;
	const supported =
		!requiresIOSInstall &&
		'serviceWorker' in navigator &&
		'PushManager' in window &&
		'Notification' in window;
	const permission = typeof Notification !== 'undefined' ? Notification.permission : 'default';
	const isBrave = await detectBraveBrowser();

	return {
		supported,
		isIOS: ios,
		isStandalone: standalone,
		requiresIOSInstall,
		isBrave,
		permission
	};
}

async function waitForServiceWorkerRegistration(
	timeoutMs = 5000
): Promise<ServiceWorkerRegistration | null> {
	if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;

	const existing = await navigator.serviceWorker.getRegistration();
	if (existing?.active && 'pushManager' in existing) {
		return existing;
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const ready = await Promise.race([
			navigator.serviceWorker.ready,
			new Promise<null>((resolve) => {
				timer = setTimeout(() => resolve(null), timeoutMs);
			})
		]);
		return ready && 'pushManager' in ready ? ready : (existing ?? null);
	} catch {
		return existing ?? null;
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/**
 * Reads the currently active PushSubscription endpoint in this browser context, if any.
 */
export async function getActiveBrowserSubscription(): Promise<PushSubscription | null> {
	const reg = await waitForServiceWorkerRegistration(1500);
	if (!reg) return null;

	try {
		return await reg.pushManager.getSubscription();
	} catch {
		return null;
	}
}

/**
 * Requests permission directly within a user-click gesture, creates or reuses a PushSubscription,
 * and persists it to the Takerin backend.
 */
export async function subscribeCurrentDevice(vapidPublicKey: string): Promise<{
	subscription: PushSubscriptionItemDTO;
	preferences: NotificationPreferenceDTO;
}> {
	if (typeof window === 'undefined' || typeof navigator === 'undefined') {
		throw new PushClientError('UNSUPPORTED');
	}

	const ios = isIOS();
	const standalone = isStandalone();
	if (ios && !standalone) {
		throw new PushClientError('IOS_INSTALL_REQUIRED');
	}

	if (
		!('serviceWorker' in navigator) ||
		!('PushManager' in window) ||
		!('Notification' in window)
	) {
		throw new PushClientError('UNSUPPORTED');
	}

	// Request permission synchronously before awaiting SW readiness to honor Safari user gesture rules
	let permission = Notification.permission;
	if (permission === 'default') {
		permission = await Notification.requestPermission();
	}

	if (permission === 'denied') {
		throw new PushClientError('PERMISSION_DENIED');
	}

	if (permission !== 'granted') {
		throw new PushClientError('PERMISSION_DISMISSED');
	}

	const [isBrave, registration] = await Promise.all([
		detectBraveBrowser(),
		waitForServiceWorkerRegistration(5000)
	]);

	if (!registration) {
		throw new PushClientError('SW_NOT_READY');
	}

	let pushSub: PushSubscription;
	try {
		const existing = await registration.pushManager.getSubscription();
		if (existing) {
			pushSub = existing;
		} else {
			pushSub = await registration.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
			});
		}
	} catch (err) {
		if (err instanceof DOMException) {
			if (err.name === 'NotAllowedError') {
				throw new PushClientError('PERMISSION_DENIED', err.message);
			}
			if (err.name === 'AbortError') {
				throw new PushClientError(
					isBrave ? 'BRAVE_PUSH_DISABLED' : 'PUSH_SERVICE_UNAVAILABLE',
					err.message
				);
			}
		}
		throw new PushClientError(
			'PUSH_SERVICE_UNAVAILABLE',
			err instanceof Error ? err.message : undefined
		);
	}

	const jsonSub = pushSub.toJSON();
	if (!jsonSub.endpoint || !jsonSub.keys?.p256dh || !jsonSub.keys?.auth) {
		throw new PushClientError('PUSH_SERVICE_UNAVAILABLE');
	}

	let detectedTimeZone: string | undefined;
	try {
		detectedTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	} catch {
		detectedTimeZone = undefined;
	}

	const response = await fetch('/api/notifications/subscribe', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			endpoint: jsonSub.endpoint,
			keys: {
				p256dh: jsonSub.keys.p256dh,
				auth: jsonSub.keys.auth
			},
			timezone: detectedTimeZone,
			isStandalone: standalone,
			isBrave
		})
	});

	if (!response.ok) {
		const errBody = (await response.json().catch(() => null)) as { error?: string } | null;
		throw new PushClientError('SERVER_ERROR', errBody?.error);
	}

	return (await response.json()) as {
		subscription: PushSubscriptionItemDTO;
		preferences: NotificationPreferenceDTO;
	};
}

/**
 * Deletes a connected device subscription by server record id or endpoint URL.
 */
export async function deleteRemotePushSubscription(target: {
	id?: string;
	endpoint?: string;
}): Promise<{
	deletedCount: number;
	remainingCount: number;
	pushEnabled: boolean;
}> {
	const res = await fetch('/api/notifications/subscribe', {
		method: 'DELETE',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(target)
	});

	if (!res.ok) {
		throw new PushClientError('SERVER_ERROR');
	}

	return (await res.json()) as {
		deletedCount: number;
		remainingCount: number;
		pushEnabled: boolean;
	};
}

/**
 * Unsubscribes the active browser endpoint and removes its subscription record from Takerin.
 */
export async function unsubscribeCurrentDevice(): Promise<
	| { unsubscribed: false; deletedCount: 0 }
	| { unsubscribed: true; deletedCount: number; remainingCount: number; pushEnabled: boolean }
> {
	const activeSub = await getActiveBrowserSubscription();
	if (!activeSub) {
		return { unsubscribed: false, deletedCount: 0 };
	}

	const payload = await deleteRemotePushSubscription({ endpoint: activeSub.endpoint });

	try {
		await activeSub.unsubscribe();
	} catch {
		// Server subscription is already cleaned up; ignore browser unsubscribe failure
	}

	return {
		unsubscribed: true,
		...payload
	};
}
