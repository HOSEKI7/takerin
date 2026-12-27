import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetExpenses = vi.fn();
const mockCountExpenses = vi.fn();

vi.mock('#lib/server/db/expense.js', () => ({
	getExpenses: (...args: unknown[]) => mockGetExpenses(...args),
	countExpenses: (...args: unknown[]) => mockCountExpenses(...args)
}));

import { GET } from './+server.js';

describe('GET /api/expenses Route Handler (Issue #41)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('returns 401 when user is not authenticated', async () => {
		const url = new URL('http://localhost/api/expenses');
		const res = await GET({
			locals: { user: null },
			platform: { env: { DB: {} as unknown as D1Database } },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(401);
		const json = await res.json();
		expect(json).toEqual({ error: 'Tidak terotentikasi' });
	});

	it('returns 500 when database is unavailable', async () => {
		const url = new URL('http://localhost/api/expenses');
		const res = await GET({
			locals: { user: { id: 'u-1' } },
			platform: { env: {} },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(500);
		const json = await res.json();
		expect(json).toEqual({ error: 'Database tidak tersedia' });
	});

	it('returns 400 when periodId is missing and no activePeriod exists', async () => {
		const url = new URL('http://localhost/api/expenses');
		const res = await GET({
			locals: { user: { id: 'u-1' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(400);
		const json = await res.json();
		expect(json).toEqual({ error: 'Periode aktif tidak ditemukan' });
	});

	it('returns paginated expenses with hasMore flag', async () => {
		const mockExpenses = Array.from({ length: 20 }, (_, i) => ({
			id: `exp-${i + 1}`,
			name: `Expense ${i + 1}`,
			amount: 10000 * (i + 1)
		}));

		mockGetExpenses.mockResolvedValue(mockExpenses);
		mockCountExpenses.mockResolvedValue(45);

		const url = new URL('http://localhost/api/expenses?periodId=p-1&limit=20&offset=0');
		const res = await GET({
			locals: { user: { id: 'u-1' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(200);
		const json = (await res.json()) as {
			expenses: unknown[];
			totalCount: number;
			hasMore: boolean;
			limit: number;
			offset: number;
		};
		expect(json.expenses).toHaveLength(20);
		expect(json.totalCount).toBe(45);
		expect(json.hasMore).toBe(true);
		expect(json.limit).toBe(20);
		expect(json.offset).toBe(0);

		expect(mockGetExpenses).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				userId: 'u-1',
				periodId: 'p-1',
				limit: 20,
				offset: 0
			})
		);
		expect(mockCountExpenses).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				userId: 'u-1',
				periodId: 'p-1'
			})
		);
	});

	it('correctly reports hasMore as false on last page', async () => {
		const mockExpenses = Array.from({ length: 5 }, (_, i) => ({
			id: `exp-${i + 41}`,
			name: `Expense ${i + 41}`,
			amount: 50000
		}));

		mockGetExpenses.mockResolvedValue(mockExpenses);
		mockCountExpenses.mockResolvedValue(45);

		const url = new URL('http://localhost/api/expenses?periodId=p-1&limit=20&offset=40');
		const res = await GET({
			locals: { user: { id: 'u-1' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(200);
		const json = (await res.json()) as {
			expenses: unknown[];
			totalCount: number;
			hasMore: boolean;
		};
		expect(json.expenses).toHaveLength(5);
		expect(json.totalCount).toBe(45);
		expect(json.hasMore).toBe(false);
	});

	it('supports ?page=X query parameter with default limit 15, calculates totalPages and offset', async () => {
		const mockExpenses = Array.from({ length: 15 }, (_, i) => ({
			id: `exp-${i + 16}`,
			name: `Expense ${i + 16}`,
			amount: 15000
		}));

		mockGetExpenses.mockResolvedValue(mockExpenses);
		mockCountExpenses.mockResolvedValue(45);

		const url = new URL('http://localhost/api/expenses?periodId=p-1&page=2');
		const res = await GET({
			locals: { user: { id: 'u-1' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(200);
		const json = (await res.json()) as {
			expenses: unknown[];
			totalCount: number;
			totalPages: number;
			page: number;
			limit: number;
			offset: number;
			hasMore: boolean;
		};

		expect(json.expenses).toHaveLength(15);
		expect(json.totalCount).toBe(45);
		expect(json.totalPages).toBe(3);
		expect(json.page).toBe(2);
		expect(json.limit).toBe(15);
		expect(json.offset).toBe(15);
		expect(json.hasMore).toBe(true);

		expect(mockGetExpenses).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				userId: 'u-1',
				periodId: 'p-1',
				limit: 15,
				offset: 15
			})
		);
	});

	it('clamps page to totalPages when ?page exceeds totalPages in /api/expenses', async () => {
		mockGetExpenses.mockResolvedValue([]);
		mockCountExpenses.mockResolvedValue(30);

		const url = new URL('http://localhost/api/expenses?periodId=p-1&page=99');
		const res = await GET({
			locals: { user: { id: 'u-1' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(200);
		const json = (await res.json()) as {
			page: number;
			totalPages: number;
			offset: number;
			limit: number;
		};

		expect(json.page).toBe(2);
		expect(json.totalPages).toBe(2);
		expect(json.offset).toBe(15);
		expect(json.limit).toBe(15);
	});

	it('forwards search (q), sort, and multi-category query params to DB layer', async () => {
		mockGetExpenses.mockResolvedValue([]);
		mockCountExpenses.mockResolvedValue(0);

		const url = new URL(
			'http://localhost/api/expenses?periodId=p-1&category=c-1,c-2&q=kopi&sort=highest&limit=10&offset=0'
		);
		const res = await GET({
			locals: { user: { id: 'u-1' } },
			platform: { env: { DB: {} as unknown as D1Database } },
			url
		} as unknown as Parameters<typeof GET>[0]);

		expect(res.status).toBe(200);
		expect(mockGetExpenses).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				userId: 'u-1',
				periodId: 'p-1',
				categoryIds: ['c-1', 'c-2'],
				search: 'kopi',
				sort: 'highest',
				limit: 10,
				offset: 0
			})
		);
		expect(mockCountExpenses).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				userId: 'u-1',
				periodId: 'p-1',
				categoryIds: ['c-1', 'c-2'],
				search: 'kopi'
			})
		);
	});
});
