import type { PageServerLoad } from './$types.js';
import { redirect, error } from '@sveltejs/kit';
import { getCompletedCategoryDetail } from '#lib/server/db/history.js';
import { getExpenses, countExpenses } from '#lib/server/db/expense.js';
import { parseExpenseSearch, parseExpenseSort } from '#lib/validation/expense.js';

const INITIAL_EXPENSES_LIMIT = 50;

export const load: PageServerLoad = async ({ locals, platform, params, url }) => {
	if (!locals.user) {
		throw redirect(303, '/auth/login');
	}

	if (!platform?.env?.DB) {
		throw error(500, 'Database tidak tersedia.');
	}

	const overview = await getCompletedCategoryDetail(
		platform.env.DB,
		locals.user.id,
		params.periodId,
		params.categoryId
	);

	if (!overview) {
		throw error(404, 'Detail kategori riwayat tidak ditemukan.');
	}

	const searchQuery = parseExpenseSearch(url?.searchParams?.get('q'));
	const sort = parseExpenseSort(url?.searchParams?.get('sort'));

	const filterParams = {
		userId: locals.user.id,
		periodId: params.periodId,
		categoryId: params.categoryId,
		...(searchQuery ? { search: searchQuery } : {})
	};

	const [expenses, totalCount] = await Promise.all([
		getExpenses(platform.env.DB, {
			...filterParams,
			...(sort !== 'newest' ? { sort } : {}),
			limit: INITIAL_EXPENSES_LIMIT,
			offset: 0
		}),
		countExpenses(platform.env.DB, filterParams)
	]);

	return {
		user: locals.user,
		period: overview.period,
		category: overview.category,
		expenses,
		totalCount,
		searchQuery,
		sort
	};
};
