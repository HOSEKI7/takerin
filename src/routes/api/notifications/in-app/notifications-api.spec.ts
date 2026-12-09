import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetInAppNotifications = vi.fn();
const mockMarkInAppNotificationRead = vi.fn();
const mockMarkAllInAppNotificationsRead = vi.fn();

vi.mock('#lib/server/db/notifications.js', () => ({
	getInAppNotifications: (...args: unknown[]) => mockGetInAppNotifications(...args),
	markInAppNotificationRead: (...args: unknown[]) => mockMarkInAppNotificationRead(...args),
	markAllInAppNotificationsRead: (...args: unknown[]) => mockMarkAllInAppNotificationsRead(...args)
}));

import { GET } from './+server.js';
import { POST as markReadPost } from './read/+server.js';

describe('In-App Notification API Routes', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('GET /api/notifications/in-app rejects unauthenticated and admin requests', async () => {
		const res = await GET({
			locals: { user: null },
			platform: undefined,
			url: new URL('http://localhost/api/notifications/in-app')
		} as unknown as Parameters<typeof GET>[0]);
		expect(res.status).toBe(401);

		const adminRes = await GET({
			locals: { user: { id: 'admin-1', role: 'admin' } },
			platform: undefined,
			url: new URL('http://localhost/api/notifications/in-app')
		} as unknown as Parameters<typeof GET>[0]);
		expect(adminRes.status).toBe(403);
	});

	it('GET /api/notifications/in-app returns user feed and unread count', async () => {
		mockGetInAppNotifications.mockResolvedValue({
			items: [
				{
					id: 'n-1',
					type: 'budget_warning',
					data: { categoryName: 'Makan', percentage: 85, remaining: 75000 },
					actionUrl: '/categories',
					readAt: null,
					createdAt: '2026-12-10T00:00:00.000Z'
				}
			],
			unreadCount: 1
		});

		const res = await GET({
			locals: { user: { id: 'u-1', role: 'user' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			url: new URL('http://localhost/api/notifications/in-app?limit=10')
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body).toEqual({
			items: expect.arrayContaining([expect.objectContaining({ id: 'n-1' })]),
			unreadCount: 1
		});
		expect(mockGetInAppNotifications).toHaveBeenCalledWith(expect.anything(), 'u-1', { limit: 10 });
	});

	it('POST /api/notifications/in-app/read validates auth, role, & payload including JSON null and marks read', async () => {
		const unauthRes = await markReadPost({
			locals: { user: null },
			platform: undefined,
			request: new Request('http://localhost/api/notifications/in-app/read', { method: 'POST' })
		} as unknown as Parameters<typeof markReadPost>[0]);
		expect(unauthRes.status).toBe(401);

		const adminRes = await markReadPost({
			locals: { user: { id: 'admin-1', role: 'admin' } },
			platform: undefined,
			request: new Request('http://localhost/api/notifications/in-app/read', { method: 'POST' })
		} as unknown as Parameters<typeof markReadPost>[0]);
		expect(adminRes.status).toBe(403);

		const nullBodyRes = await markReadPost({
			locals: { user: { id: 'u-1', role: 'user' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			request: new Request('http://localhost/api/notifications/in-app/read', {
				method: 'POST',
				body: 'null'
			})
		} as unknown as Parameters<typeof markReadPost>[0]);
		expect(nullBodyRes.status).toBe(400);

		const invalidRes = await markReadPost({
			locals: { user: { id: 'u-1', role: 'user' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			request: new Request('http://localhost/api/notifications/in-app/read', {
				method: 'POST',
				body: JSON.stringify({})
			})
		} as unknown as Parameters<typeof markReadPost>[0]);
		expect(invalidRes.status).toBe(400);

		mockGetInAppNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		const markSingleRes = await markReadPost({
			locals: { user: { id: 'u-1', role: 'user' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			request: new Request('http://localhost/api/notifications/in-app/read', {
				method: 'POST',
				body: JSON.stringify({ id: 'n-1' })
			})
		} as unknown as Parameters<typeof markReadPost>[0]);
		expect(markSingleRes.status).toBe(200);
		expect(mockMarkInAppNotificationRead).toHaveBeenCalledWith(expect.anything(), 'u-1', 'n-1');

		const markAllRes = await markReadPost({
			locals: { user: { id: 'u-1', role: 'user' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			request: new Request('http://localhost/api/notifications/in-app/read', {
				method: 'POST',
				body: JSON.stringify({ all: true })
			})
		} as unknown as Parameters<typeof markReadPost>[0]);
		expect(markAllRes.status).toBe(200);
		expect(mockMarkAllInAppNotificationsRead).toHaveBeenCalledWith(expect.anything(), 'u-1');
	});
});
