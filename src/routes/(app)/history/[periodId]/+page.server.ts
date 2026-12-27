import type { PageServerLoad } from './$types.js';
import { redirect, error } from '@sveltejs/kit';
import { getCompletedPeriodDetail } from '#lib/server/db/history.js';
import { getExpenses, countExpenses } from '#lib/server/db/expense.js';
import { calculatePagination } from '#lib/pagination.js';
import { parseCategoryIds, parseExpenseSearch, parseExpenseSort } from '#lib/validation/expense.js';

const EXPENSES_LIMIT = 15;

export const load: PageServerLoad = async ({ locals, platform, params, url }) => {
	if (!locals.user) {
		throw redirect(303, '/auth/login');
	}

	if (!platform?.env?.DB) {
		throw error(500, 'Database tidak tersedia.');
	}

	const detail = await getCompletedPeriodDetail(platform.env.DB, locals.user.id, params.periodId, {
		skipAiAggregate: true
	});

	if (!detail) {
		throw error(404, 'Periode Bulan tidak ditemukan.');
	}

	const selectedCategories = parseCategoryIds(url.searchParams, ['category']);
	const searchQuery = parseExpenseSearch(url.searchParams.get('q'));
	const sort = parseExpenseSort(url.searchParams.get('sort'));
	const hasNarrowingFilters = selectedCategories.length > 0 || searchQuery.length > 0;
	const pageParam = url.searchParams.get('page');

	const filterCriteria = {
		userId: locals.user.id,
		periodId: params.periodId,
		...(selectedCategories.length === 1 ? { categoryId: selectedCategories[0] } : {}),
		...(selectedCategories.length > 1 ? { categoryIds: selectedCategories } : {}),
		...(searchQuery ? { search: searchQuery } : {})
	};

	const [totalCount, rawAllCount] = await Promise.all([
		countExpenses(platform.env.DB, filterCriteria),
		hasNarrowingFilters
			? countExpenses(platform.env.DB, {
					userId: locals.user.id,
					periodId: params.periodId
				})
			: Promise.resolve(0)
	]);

	const allExpensesCount = hasNarrowingFilters ? rawAllCount : totalCount;
	const pagination = calculatePagination({
		pageParam,
		totalCount,
		limit: EXPENSES_LIMIT
	});

	const expenses = await getExpenses(platform.env.DB, {
		...filterCriteria,
		...(sort !== 'newest' ? { sort } : {}),
		limit: pagination.limit,
		offset: pagination.offset
	});

	return {
		user: locals.user,
		period: detail.period,
		summary: detail.summary,
		categories: detail.categories,
		incomeSources: detail.incomeSources,
		expenses,
		totalCount,
		allExpensesCount,
		page: pagination.page,
		limit: pagination.limit,
		totalPages: pagination.totalPages,
		hasMore: pagination.hasMore,
		selectedCategories,
		searchQuery,
		sort
	};
};
