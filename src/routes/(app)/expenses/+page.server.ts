import type { PageServerLoad, Actions } from './$types.js';
import { redirect, fail } from '@sveltejs/kit';
import { getDashboardData } from '#lib/server/db/dashboard.js';
import { getExpenses, countExpenses, deleteExpense } from '#lib/server/db/expense.js';
import { calculatePagination } from '#lib/pagination.js';
import {
	parseCategoryIds,
	parseExpenseSearch,
	parseExpenseSort,
	serializeCategoryIds
} from '#lib/validation/expense.js';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	if (!locals.user) {
		throw redirect(303, '/auth/login');
	}

	if (!platform?.env?.DB) {
		return {
			period: null,
			summary: null,
			categories: [],
			expenses: [],
			totalCount: 0,
			allExpensesCount: 0,
			page: 1,
			limit: 15,
			totalPages: 1,
			hasMore: false,
			selectedCategory: '',
			selectedCategories: [] as string[],
			searchQuery: '',
			sort: 'newest' as const
		};
	}

	const selectedCategories = parseCategoryIds(url.searchParams, ['category']);
	const selectedCategory = serializeCategoryIds(selectedCategories) ?? '';
	const searchQuery = parseExpenseSearch(url.searchParams.get('q'));
	const sort = parseExpenseSort(url.searchParams.get('sort'));
	const hasNarrowingFilters = selectedCategories.length > 0 || searchQuery.length > 0;
	const limit = 15;
	const pageParam = url.searchParams.get('page');
	const parsedPage = parseInt(pageParam ?? '1', 10);
	const isFirstPage = !parsedPage || parsedPage <= 1;

	const filterCriteria = {
		userId: locals.user.id,
		...(selectedCategories.length === 1 ? { categoryId: selectedCategories[0] } : {}),
		...(selectedCategories.length > 1 ? { categoryIds: selectedCategories } : {}),
		...(searchQuery ? { search: searchQuery } : {})
	};

	// Fast-path: When activePeriod is known and requesting page 1, fetch dashboardData, counts, and expenses concurrently
	if (locals.activePeriod && isFirstPage) {
		const [dashboardData, counts, expenses] = await Promise.all([
			getDashboardData(platform.env.DB, locals.user.id, locals.activePeriod, {
				skipRecentExpenses: true
			}),
			Promise.all([
				countExpenses(platform.env.DB, {
					...filterCriteria,
					periodId: locals.activePeriod.id
				}),
				hasNarrowingFilters
					? countExpenses(platform.env.DB, {
							userId: locals.user.id,
							periodId: locals.activePeriod.id
						})
					: Promise.resolve(0)
			]),
			getExpenses(platform.env.DB, {
				...filterCriteria,
				periodId: locals.activePeriod.id,
				...(sort !== 'newest' ? { sort } : {}),
				limit,
				offset: 0
			})
		]);

		if (!dashboardData.period) {
			throw redirect(303, '/dashboard');
		}

		const totalCount = counts[0];
		const rawAllCount = counts[1];
		const allExpensesCount = hasNarrowingFilters ? rawAllCount : totalCount;
		const pagination = calculatePagination({
			pageParam,
			totalCount,
			limit
		});

		return {
			period: dashboardData.period,
			summary: dashboardData.summary,
			categories: dashboardData.categories,
			expenses,
			totalCount,
			allExpensesCount,
			page: pagination.page,
			limit: pagination.limit,
			totalPages: pagination.totalPages,
			hasMore: pagination.hasMore,
			selectedCategory,
			selectedCategories,
			searchQuery,
			sort
		};
	}

	const dashboardData = await getDashboardData(
		platform.env.DB,
		locals.user.id,
		locals.activePeriod,
		{ skipRecentExpenses: true }
	);
	if (!dashboardData.period) {
		throw redirect(303, '/dashboard');
	}

	const [totalCount, rawAllCount] = await Promise.all([
		countExpenses(platform.env.DB, {
			...filterCriteria,
			periodId: dashboardData.period.id
		}),
		hasNarrowingFilters
			? countExpenses(platform.env.DB, {
					userId: locals.user.id,
					periodId: dashboardData.period.id
				})
			: Promise.resolve(0)
	]);

	const allExpensesCount = hasNarrowingFilters ? rawAllCount : totalCount;
	const pagination = calculatePagination({
		pageParam,
		totalCount,
		limit
	});

	const expenses = await getExpenses(platform.env.DB, {
		...filterCriteria,
		periodId: dashboardData.period.id,
		...(sort !== 'newest' ? { sort } : {}),
		limit: pagination.limit,
		offset: pagination.offset
	});

	return {
		period: dashboardData.period,
		summary: dashboardData.summary,
		categories: dashboardData.categories,
		expenses,
		totalCount,
		allExpensesCount,
		page: pagination.page,
		limit: pagination.limit,
		totalPages: pagination.totalPages,
		hasMore: pagination.hasMore,
		selectedCategory,
		selectedCategories,
		searchQuery,
		sort
	};
};

export const actions: Actions = {
	delete: async ({ locals, platform, request }) => {
		if (!locals.user) {
			throw redirect(303, '/auth/login');
		}

		if (!platform?.env?.DB) {
			return fail(500, { error: 'Database tidak tersedia.' });
		}

		const formData = await request.formData();
		const id = formData.get('id');

		if (typeof id !== 'string' || !id) {
			return fail(400, { error: 'ID pengeluaran tidak valid.' });
		}

		await deleteExpense(platform.env.DB, {
			id,
			userId: locals.user.id
		});

		return { success: true };
	}
};
