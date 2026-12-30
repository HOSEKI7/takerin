import type { PageServerLoad, Actions } from './$types.js';
import { fail, redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import {
	validatePayDay,
	validateIncomeSources,
	validateCategories,
	type IncomeSourceInput,
	type CategoryInput
} from '#lib/validation/onboarding.js';
import { normalizeIncomeMode, validateNoIncomeCategories } from '#lib/validation/income-mode.js';
import {
	getUserSettings,
	getIncomeSources,
	getCategoryTemplates,
	completeOnboarding,
	type CategoryTemplateRecord
} from '#lib/server/db/onboarding.js';
import { setFlashToastCookie } from '#lib/server/notifications/flash.js';

function getD1(platform?: App.Platform): D1Database | undefined {
	if (platform?.env?.DB) return platform.env.DB;
	try {
		return env?.DB;
	} catch {
		return undefined;
	}
}

export const load: PageServerLoad = async ({ locals, platform }) => {
	if (!locals.user) {
		throw redirect(303, '/auth/login');
	}

	if (locals.user.onboardingCompleted) {
		throw redirect(303, '/dashboard');
	}

	let userSettings = null;
	let incomeSources: Array<{ id: string; name: string; amount: number }> = [];
	let categoryTemplates: CategoryTemplateRecord[] = [];

	const d1 = getD1(platform);
	if (d1) {
		try {
			userSettings = await getUserSettings(d1, locals.user.id);
			incomeSources = (await getIncomeSources(d1, locals.user.id)) ?? [];
			categoryTemplates = (await getCategoryTemplates(d1)) ?? [];
		} catch (err) {
			console.error('Failed to load onboarding data:', err);
		}
	}

	return {
		user: locals.user,
		userSettings,
		incomeSources,
		categoryTemplates
	};
};

export const actions: Actions = {
	default: async ({ request, locals, platform, cookies }) => {
		if (!locals.user) {
			throw redirect(303, '/auth/login');
		}

		const rawLocale = cookies?.get?.('takerin_lang');
		const locale: 'id' | 'en' = rawLocale === 'en' ? 'en' : 'id';

		const formData = await request.formData();
		const incomeMode = normalizeIncomeMode(formData.get('incomeMode'));
		const categoriesRaw = formData.get('categories');

		let parsedCategories: CategoryInput[] = [];
		try {
			if (typeof categoriesRaw === 'string') {
				parsedCategories = JSON.parse(categoriesRaw);
			}
		} catch {
			return fail(400, {
				errorMessage:
					locale === 'en' ? 'Invalid category data format.' : 'Format data kategori tidak valid.'
			});
		}

		const d1 = getD1(platform);
		if (!d1) {
			return fail(500, {
				errorMessage:
					locale === 'en'
						? 'Database is unavailable. Please contact the administrator.'
						: 'Database tidak tersedia. Silakan hubungi administrator.'
			});
		}

		if (incomeMode === 'no_income') {
			const noIncomeCatError = validateNoIncomeCategories(parsedCategories, locale);
			if (noIncomeCatError) {
				return fail(400, { errorMessage: noIncomeCatError });
			}

			try {
				await completeOnboarding(d1, locals.user.id, {
					payDay: 1,
					incomeMode: 'no_income',
					incomeSources: [],
					categories: parsedCategories.map((c) => ({
						name: c.name.trim(),
						percentage: 0,
						isSavings: false
					})),
					language: locale
				});
			} catch (err: unknown) {
				console.error('Failed to complete no-income onboarding:', err);
				return fail(500, {
					errorMessage:
						locale === 'en'
							? 'Failed to save onboarding data. Please try again.'
							: 'Gagal menyimpan data onboarding. Silakan coba lagi.'
				});
			}

			setFlashToastCookie(
				cookies,
				{
					titleKey: 'notifications.toast.onboardingNoIncomeCompletedTitle',
					descriptionKey: 'notifications.toast.onboardingNoIncomeCompletedDesc',
					variant: 'success'
				},
				300
			);

			throw redirect(303, '/dashboard');
		}

		const payDayRaw = formData.get('payDay');
		const incomeSourcesRaw = formData.get('incomeSources');

		const payDayError = validatePayDay(payDayRaw, locale);
		if (payDayError) {
			return fail(400, {
				errorMessage: payDayError,
				payDay: payDayRaw?.toString()
			});
		}

		let parsedSources: IncomeSourceInput[] = [];
		try {
			if (typeof incomeSourcesRaw === 'string') {
				parsedSources = JSON.parse(incomeSourcesRaw);
			}
		} catch {
			return fail(400, {
				errorMessage:
					locale === 'en'
						? 'Invalid income source data format.'
						: 'Format data sumber pemasukan tidak valid.'
			});
		}

		const incomeError = validateIncomeSources(parsedSources, locale);
		if (incomeError) {
			return fail(400, {
				errorMessage: incomeError,
				payDay: payDayRaw?.toString()
			});
		}

		const categoryError = validateCategories(parsedCategories, locale);
		if (categoryError) {
			return fail(400, {
				errorMessage: categoryError,
				payDay: payDayRaw?.toString()
			});
		}

		const payDay = Number(payDayRaw);
		const sources = parsedSources.map((s) => ({
			name: s.name.trim(),
			amount: Math.round(Number(s.amount))
		}));

		try {
			await completeOnboarding(d1, locals.user.id, {
				payDay,
				incomeMode: 'with_income',
				incomeSources: sources,
				categories: parsedCategories,
				language: locale
			});
		} catch (err: unknown) {
			console.error('Failed to complete onboarding:', err);
			return fail(500, {
				errorMessage:
					locale === 'en'
						? 'Failed to save onboarding data. Please try again.'
						: 'Gagal menyimpan data onboarding. Silakan coba lagi.'
			});
		}

		setFlashToastCookie(
			cookies,
			{
				titleKey: 'notifications.toast.onboardingCompletedTitle',
				descriptionKey: 'notifications.toast.onboardingCompletedDesc',
				variant: 'milestone',
				celebrate: true
			},
			300
		);

		throw redirect(303, '/dashboard');
	}
};
