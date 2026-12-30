import type { PageServerLoad, Actions } from './$types.js';
import { redirect, fail } from '@sveltejs/kit';
import { getManageCategoriesData, updateCategoriesMidPeriod } from '#lib/server/db/category.js';
import {
	validateCategoryManagementInput,
	type ManagedCategoryInput
} from '#lib/validation/category.js';
import { normalizeIncomeMode } from '#lib/validation/income-mode.js';

export const load: PageServerLoad = async ({ locals, platform }) => {
	if (!locals.user) {
		throw redirect(303, '/auth/login');
	}

	if (!platform?.env?.DB) {
		return {
			period: null,
			activeCategories: [],
			frozenCategories: []
		};
	}

	const data = await getManageCategoriesData(platform.env.DB, locals.user.id, locals.activePeriod);
	if (!data.period) {
		throw redirect(303, '/dashboard');
	}

	return {
		period: data.period,
		activeCategories: data.activeCategories,
		frozenCategories: data.frozenCategories
	};
};

export const actions: Actions = {
	default: async ({ locals, platform, request, cookies }) => {
		if (!locals.user) {
			throw redirect(303, '/auth/login');
		}

		const rawLocale = cookies?.get?.('takerin_lang');
		const locale: 'id' | 'en' = rawLocale === 'en' ? 'en' : 'id';

		if (!platform?.env?.DB) {
			return fail(500, {
				error: locale === 'en' ? 'Database is unavailable.' : 'Database tidak tersedia.'
			});
		}

		const formData = await request.formData();
		const periodId = String(formData.get('periodId') || '');
		if (!periodId) {
			return fail(400, {
				error: locale === 'en' ? 'Invalid period ID.' : 'ID Periode tidak valid.'
			});
		}

		let parsedCategories: ManagedCategoryInput[];
		try {
			const rawJson = String(formData.get('categories') || '[]');
			parsedCategories = JSON.parse(rawJson);
		} catch {
			return fail(400, {
				error:
					locale === 'en' ? 'Invalid category data format.' : 'Format data kategori tidak valid.'
			});
		}

		let freezeCategoryIds: string[];
		try {
			const rawFreeze = String(formData.get('freezeCategoryIds') || '[]');
			freezeCategoryIds = JSON.parse(rawFreeze);
		} catch {
			freezeCategoryIds = [];
		}

		let frozenCategoryRenames: Array<{ id: string; name: string }>;
		try {
			const rawRenames = String(formData.get('frozenCategoryRenames') || '[]');
			frozenCategoryRenames = JSON.parse(rawRenames);
		} catch {
			frozenCategoryRenames = [];
		}

		const preValidation = validateCategoryManagementInput(parsedCategories, {
			mode: normalizeIncomeMode(locals.activePeriod?.incomeMode),
			locale
		});
		if (!preValidation.success || !preValidation.data) {
			return fail(400, {
				error:
					preValidation.error ||
					(locale === 'en' ? 'Category validation failed.' : 'Validasi kategori gagal.')
			});
		}

		try {
			await updateCategoriesMidPeriod(platform.env.DB, {
				userId: locals.user.id,
				periodId,
				activeCategories: parsedCategories,
				freezeCategoryIds,
				frozenCategoryRenames,
				locale
			});

			return {
				success: true,
				message:
					locale === 'en' ? 'Categories updated successfully.' : 'Kategori berhasil diperbarui.'
			};
		} catch (err) {
			const message =
				err instanceof Error
					? err.message
					: locale === 'en'
						? 'Failed to update categories.'
						: 'Gagal memperbarui kategori.';
			return fail(400, { error: message });
		}
	}
};
