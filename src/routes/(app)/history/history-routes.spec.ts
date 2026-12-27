import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from 'svelte/server';
import HistoryDetailPage from './[periodId]/+page.svelte';
import type { PageProps } from './[periodId]/$types.js';

const mockGetCompletedPeriods = vi.fn();
const mockGetCompletedPeriodDetail = vi.fn();
const mockSavePeriodAiSummary = vi.fn();
const mockGenerateAiSummary = vi.fn();
const mockGetExpenses = vi.fn();
const mockCountExpenses = vi.fn();

vi.mock('#lib/server/db/history.js', () => ({
	getCompletedPeriods: (...args: unknown[]) => mockGetCompletedPeriods(...args),
	getCompletedPeriodDetail: (...args: unknown[]) => mockGetCompletedPeriodDetail(...args),
	savePeriodAiSummary: (...args: unknown[]) => mockSavePeriodAiSummary(...args)
}));

vi.mock('#lib/server/db/expense.js', () => ({
	getExpenses: (...args: unknown[]) => mockGetExpenses(...args),
	countExpenses: (...args: unknown[]) => mockCountExpenses(...args)
}));

vi.mock('#lib/server/ai/summary.js', () => ({
	generateAiSummary: (...args: unknown[]) => mockGenerateAiSummary(...args)
}));

import { load as loadHistoryList } from './+page.server.js';
import { load as loadHistoryDetail } from './[periodId]/+page.server.js';
import { POST as postAiSummary } from '../../api/periods/[periodId]/ai-summary/+server.js';

describe('History Routes & API Handlers (Seam 3)', () => {
	const mockUser = {
		id: 'user-history-route-test',
		name: 'History Route Tester',
		email: 'history-route@example.com',
		emailVerified: true,
		createdAt: new Date(),
		updatedAt: new Date()
	};

	const mockD1 = {} as D1Database;

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe('/history list page', () => {
		it('redirects unauthenticated user to /auth/login', async () => {
			const mockEvent = {
				locals: { user: null },
				platform: { env: { DB: mockD1 } }
			} as unknown as Parameters<typeof loadHistoryList>[0];

			await expect(loadHistoryList(mockEvent)).rejects.toMatchObject({
				status: 303,
				location: '/auth/login'
			});
		});

		it('loads completed periods list for authenticated user', async () => {
			const samplePeriods = [
				{
					id: 'p-1',
					startDate: '2026-01-25',
					endDate: '2026-02-24',
					payDay: 25,
					totalIncome: 10000000,
					totalSpent: 6000000,
					remaining: 4000000,
					spentPercentage: 60,
					aiSummary: 'Bulan ini hemat!',
					createdAt: new Date()
				}
			];
			mockGetCompletedPeriods.mockResolvedValue(samplePeriods);

			const mockEvent = {
				locals: { user: mockUser },
				platform: { env: { DB: mockD1 } }
			} as unknown as Parameters<typeof loadHistoryList>[0];

			const result = (await loadHistoryList(mockEvent)) as { periods: typeof samplePeriods };

			expect(result.periods).toEqual(samplePeriods);
			expect(mockGetCompletedPeriods).toHaveBeenCalledWith(mockD1, mockUser.id);
		});
	});

	describe('/history/[periodId] detail page', () => {
		it('redirects unauthenticated user to /auth/login', async () => {
			const mockEvent = {
				locals: { user: null },
				platform: { env: { DB: mockD1 } },
				params: { periodId: 'p-1' }
			} as unknown as Parameters<typeof loadHistoryDetail>[0];

			await expect(loadHistoryDetail(mockEvent)).rejects.toMatchObject({
				status: 303,
				location: '/auth/login'
			});
		});

		it('throws 404 error if period is not found', async () => {
			mockGetCompletedPeriodDetail.mockResolvedValue(null);

			const mockEvent = {
				locals: { user: mockUser },
				platform: { env: { DB: mockD1 } },
				params: { periodId: 'non-existent' }
			} as unknown as Parameters<typeof loadHistoryDetail>[0];

			await expect(loadHistoryDetail(mockEvent)).rejects.toMatchObject({
				status: 404
			});
		});

		it('loads completed period detail with categories and summary', async () => {
			const sampleDetail = {
				period: {
					id: 'p-1',
					startDate: '2026-01-25',
					endDate: '2026-02-24',
					payDay: 25,
					totalIncome: 10000000,
					status: 'completed',
					aiSummary: 'Hemat pol!'
				},
				summary: {
					totalIncome: 10000000,
					totalSpent: 5000000,
					remaining: 5000000,
					spentPercentage: 50
				},
				categories: [
					{
						id: 'c-1',
						name: 'Kebutuhan',
						percentage: 50,
						allocation: 5000000,
						spent: 4000000,
						balance: 1000000,
						spentPercentage: 80,
						isSavings: false,
						status: 'active'
					}
				],
				incomeSources: [
					{
						id: 'inc-1',
						name: 'Gaji Pokok',
						amount: 10000000
					}
				],
				aiAggregateData: {
					totalIncome: 10000000,
					totalSpent: 5000000,
					remaining: 5000000,
					spentPercentage: 50,
					categories: []
				}
			};

			mockGetCompletedPeriodDetail.mockResolvedValue(sampleDetail);
			mockCountExpenses.mockResolvedValue(0);
			mockGetExpenses.mockResolvedValue([]);

			const mockEvent = {
				locals: { user: mockUser },
				platform: { env: { DB: mockD1 } },
				params: { periodId: 'p-1' },
				url: new URL('http://localhost/history/p-1')
			} as unknown as Parameters<typeof loadHistoryDetail>[0];

			const result = (await loadHistoryDetail(mockEvent)) as typeof sampleDetail;

			expect(result.period.id).toBe('p-1');
			expect(result.categories).toHaveLength(1);
			expect(result.incomeSources).toHaveLength(1);
			expect(result.incomeSources[0]).toEqual({
				id: 'inc-1',
				name: 'Gaji Pokok',
				amount: 10000000
			});
			expect(result.summary.totalSpent).toBe(5000000);
		});

		it('passes search, multi-category, sort, and pagination params to expense queries on history detail', async () => {
			mockGetCompletedPeriodDetail.mockResolvedValue({
				period: { id: 'p-1', status: 'completed', aiSummary: 'Cached' },
				summary: {
					totalIncome: 10000000,
					totalSpent: 5000000,
					remaining: 5000000,
					spentPercentage: 50
				},
				categories: [],
				incomeSources: [],
				aiAggregateData: {}
			});
			mockCountExpenses.mockResolvedValueOnce(18).mockResolvedValueOnce(40);
			mockGetExpenses.mockResolvedValue([]);

			const mockEvent = {
				locals: { user: mockUser },
				platform: { env: { DB: mockD1 } },
				params: { periodId: 'p-1' },
				url: new URL('http://localhost/history/p-1?q=kopi&category=c-1,c-2&sort=lowest&page=2')
			} as unknown as Parameters<typeof loadHistoryDetail>[0];

			const result = (await loadHistoryDetail(mockEvent)) as {
				searchQuery: string;
				selectedCategories: string[];
				sort: string;
				page: number;
				totalPages: number;
				totalCount: number;
				allExpensesCount: number;
			};

			expect(result.searchQuery).toBe('kopi');
			expect(result.selectedCategories).toEqual(['c-1', 'c-2']);
			expect(result.sort).toBe('lowest');
			expect(result.page).toBe(2);
			expect(result.totalPages).toBe(2);
			expect(result.totalCount).toBe(18);
			expect(result.allExpensesCount).toBe(40);
			expect(mockGetExpenses).toHaveBeenCalledWith(
				mockD1,
				expect.objectContaining({
					userId: mockUser.id,
					periodId: 'p-1',
					categoryIds: ['c-1', 'c-2'],
					search: 'kopi',
					sort: 'lowest',
					limit: 15,
					offset: 15
				})
			);
		});
	});

	describe('POST /api/periods/[periodId]/ai-summary', () => {
		it('returns 401 when user is not authenticated', async () => {
			const mockEvent = {
				locals: { user: null },
				platform: { env: { DB: mockD1 } },
				params: { periodId: 'p-1' }
			} as unknown as Parameters<typeof postAiSummary>[0];

			const res = await postAiSummary(mockEvent);
			expect(res.status).toBe(401);
		});

		it('returns cached aiSummary without calling AI if already present in DB', async () => {
			mockGetCompletedPeriodDetail.mockResolvedValue({
				period: {
					id: 'p-1',
					aiSummary: 'Sudah di-cache sebelumnya! ✨'
				},
				aiAggregateData: {}
			});

			const mockEvent = {
				locals: { user: mockUser },
				platform: { env: { DB: mockD1 } },
				params: { periodId: 'p-1' }
			} as unknown as Parameters<typeof postAiSummary>[0];

			const res = await postAiSummary(mockEvent);
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toEqual({
				aiSummary: 'Sudah di-cache sebelumnya! ✨',
				cached: true
			});
			expect(mockGenerateAiSummary).not.toHaveBeenCalled();
			expect(mockSavePeriodAiSummary).not.toHaveBeenCalled();
		});

		it('generates, saves, and returns aiSummary when not cached', async () => {
			mockGetCompletedPeriodDetail.mockResolvedValue({
				period: {
					id: 'p-1',
					aiSummary: null
				},
				aiAggregateData: {
					totalIncome: 10000000,
					totalSpent: 4000000,
					remaining: 6000000,
					spentPercentage: 40,
					categories: []
				}
			});

			mockGenerateAiSummary.mockResolvedValue('Bulan ini kamu hemat banget! 🔥');

			const mockEvent = {
				locals: { user: mockUser },
				platform: {
					env: {
						DB: mockD1,
						GROQ_API_KEY: 'gsk_test',
						GEMINI_API_KEY: 'gemini_test'
					}
				},
				params: { periodId: 'p-1' }
			} as unknown as Parameters<typeof postAiSummary>[0];

			const res = await postAiSummary(mockEvent);
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toEqual({
				aiSummary: 'Bulan ini kamu hemat banget! 🔥',
				cached: false
			});

			expect(mockGenerateAiSummary).toHaveBeenCalled();
			expect(mockSavePeriodAiSummary).toHaveBeenCalledWith(
				mockD1,
				'p-1',
				mockUser.id,
				'Bulan ini kamu hemat banget! 🔥'
			);
		});

		it('returns 502 when AI generation fails and does not save to DB', async () => {
			mockGetCompletedPeriodDetail.mockResolvedValue({
				period: {
					id: 'p-1',
					aiSummary: null
				},
				aiAggregateData: {
					totalIncome: 10000000,
					totalSpent: 4000000,
					remaining: 6000000,
					spentPercentage: 40,
					categories: []
				}
			});

			mockGenerateAiSummary.mockRejectedValue(new Error('AI Service Unavailable'));

			const mockEvent = {
				locals: { user: mockUser },
				platform: {
					env: {
						DB: mockD1,
						GROQ_API_KEY: 'gsk_test'
					}
				},
				params: { periodId: 'p-1' }
			} as unknown as Parameters<typeof postAiSummary>[0];

			const res = await postAiSummary(mockEvent);
			expect(res.status).toBe(502);
			const data = await res.json();
			expect(data).toHaveProperty('error');
			expect(mockSavePeriodAiSummary).not.toHaveBeenCalled();
		});
	});

	describe('History Detail Page Component Rendering (+page.svelte)', () => {
		it('renders historical income sources breakdown card with items', () => {
			const { html } = render(HistoryDetailPage, {
				props: {
					data: {
						user: mockUser,
						period: {
							id: 'p-1',
							startDate: '2026-01-25',
							endDate: '2026-02-24',
							payDay: 25,
							totalIncome: 10000000,
							status: 'completed',
							aiSummary: 'Bulan ini hemat!'
						},
						summary: {
							totalIncome: 10000000,
							totalSpent: 4000000,
							remaining: 6000000,
							spentPercentage: 40
						},
						categories: [
							{
								id: 'c-1',
								name: 'Kebutuhan',
								percentage: 50,
								allocation: 5000000,
								spent: 4000000,
								balance: 1000000,
								spentPercentage: 80,
								isSavings: false,
								status: 'active'
							}
						],
						incomeSources: [
							{
								id: 'inc-1',
								name: 'Gaji Pokok',
								amount: 8000000
							},
							{
								id: 'inc-2',
								name: 'Side Project',
								amount: 2000000
							}
						]
					},
					params: { periodId: 'p-1' },
					form: null
				} as unknown as PageProps
			});

			expect(html).toContain('Rincian Sumber Pemasukan');
			expect(html).toContain('Gaji Pokok');
			expect(html).toContain('Side Project');
		});

		it('renders empty state message when incomeSources is empty', () => {
			const { html } = render(HistoryDetailPage, {
				props: {
					data: {
						user: mockUser,
						period: {
							id: 'p-1',
							startDate: '2026-01-25',
							endDate: '2026-02-24',
							payDay: 25,
							totalIncome: 0,
							status: 'completed',
							aiSummary: null
						},
						summary: {
							totalIncome: 0,
							totalSpent: 0,
							remaining: 0,
							spentPercentage: 0
						},
						categories: [],
						incomeSources: []
					},
					params: { periodId: 'p-1' },
					form: null
				} as unknown as PageProps
			});

			expect(html).toContain('Rincian Sumber Pemasukan');
			expect(html).toContain('Tidak ada Sumber Pemasukan yang tercatat untuk periode ini.');
		});

		it('renders category cards as interactive links pointing to category history detail route', () => {
			const { html } = render(HistoryDetailPage, {
				props: {
					data: {
						user: mockUser,
						period: {
							id: 'p-1',
							startDate: '2026-01-25',
							endDate: '2026-02-24',
							payDay: 25,
							totalIncome: 10000000,
							status: 'completed',
							aiSummary: null
						},
						summary: {
							totalIncome: 10000000,
							totalSpent: 4000000,
							remaining: 6000000,
							spentPercentage: 40
						},
						categories: [
							{
								id: 'c-1',
								name: 'Kebutuhan',
								percentage: 50,
								allocation: 5000000,
								spent: 4000000,
								balance: 1000000,
								spentPercentage: 80,
								isSavings: false,
								status: 'active'
							}
						],
						incomeSources: []
					},
					params: { periodId: 'p-1' },
					form: null
				} as unknown as PageProps
			});

			expect(html).toContain('href="/history/p-1/categories/c-1"');
			expect(html).toContain('Kebutuhan');
		});

		it('renders view-only period expenses section with ExpenseFilterBar', () => {
			const { html } = render(HistoryDetailPage, {
				props: {
					data: {
						user: mockUser,
						period: {
							id: 'p-1',
							startDate: '2026-01-25',
							endDate: '2026-02-24',
							payDay: 25,
							totalIncome: 10000000,
							status: 'completed',
							aiSummary: null
						},
						summary: {
							totalIncome: 10000000,
							totalSpent: 4000000,
							remaining: 6000000,
							spentPercentage: 40
						},
						categories: [
							{
								id: 'c-1',
								name: 'Kebutuhan',
								percentage: 50,
								allocation: 5000000,
								spent: 4000000,
								balance: 1000000,
								spentPercentage: 80,
								isSavings: false,
								status: 'active'
							}
						],
						incomeSources: [],
						expenses: [
							{
								id: 'exp-h1',
								name: 'Bayar Listrik',
								amount: 350000,
								categoryId: 'c-1',
								categoryName: 'Kebutuhan',
								isSavings: false,
								date: '2026-02-02',
								time: '10:00',
								notes: null
							}
						],
						totalCount: 1,
						allExpensesCount: 1,
						page: 1,
						limit: 15,
						totalPages: 1,
						hasMore: false,
						selectedCategories: [],
						searchQuery: '',
						sort: 'newest'
					},
					params: { periodId: 'p-1' },
					form: null
				} as unknown as PageProps
			});

			expect(html).toContain('Daftar Pengeluaran Periode');
			expect(html).toContain('data-testid="expense-filter-bar"');
			expect(html).toContain('Bayar Listrik');
			expect(html).toContain('350.000');
			expect(html).not.toContain('/edit');
			expect(html).not.toContain('aria-label="Hapus');
		});
	});
});
