import type { PageServerLoad, Actions } from './$types.js';
import { redirect, fail } from '@sveltejs/kit';
import {
	activateIncomeMode,
	confirmPeriodIncome,
	switchToNoIncomeMode
} from '#lib/server/db/period.js';
import {
	getCategoryTemplates,
	getIncomeSources,
	getUserSettings
} from '#lib/server/db/onboarding.js';
import { getActivePeriodCategories, countExpenses } from '#lib/server/db/expense.js';
import { getNotificationPreference } from '#lib/server/db/notifications.js';
import { validateIncomeEditable, validateIncomeSources } from '#lib/validation/income.js';
import {
	validateCategories,
	validatePayDay,
	type CategoryInput
} from '#lib/validation/onboarding.js';
import { isNoIncomeMode, normalizeIncomeMode } from '#lib/validation/income-mode.js';
import {
	DEFAULT_TIMEZONE,
	formatDateISOInTimeZone,
	previewPayDayTransition,
	resolveTimeZone
} from '#lib/validation/period.js';

async function resolveIncomeLockContext(
	d1: D1Database,
	userId: string,
	activePeriod: {
		startDate: string;
		endDate: string;
		payDay: number;
		incomeMode?: 'with_income' | 'no_income';
		nextPayDateOverride?: string | null;
	}
): Promise<{ timeZone: string; todayISO: string; effectiveEndDate: string }> {
	if (typeof (d1 as Partial<D1Database>).prepare !== 'function') {
		return {
			timeZone: DEFAULT_TIMEZONE,
			todayISO: formatDateISOInTimeZone(new Date(), DEFAULT_TIMEZONE),
			effectiveEndDate: activePeriod.endDate
		};
	}

	const [settings, pref] = await Promise.all([
		getUserSettings(d1, userId).catch(() => null),
		getNotificationPreference(d1, userId).catch(() => null)
	]);

	const timeZone = resolveTimeZone(pref?.timezone ?? DEFAULT_TIMEZONE);
	const todayISO = formatDateISOInTimeZone(new Date(), timeZone);
	const targetPayDay = settings?.payDay ?? activePeriod.payDay;
	const preview = previewPayDayTransition(activePeriod, targetPayDay, todayISO);

	return {
		timeZone,
		todayISO,
		effectiveEndDate: preview.effectiveEndDate
	};
}

export const load: PageServerLoad = async ({ locals, platform, cookies }) => {
	if (!locals.user) {
		throw redirect(303, '/auth/login');
	}

	const rawLocale = cookies?.get?.('takerin_lang');
	const locale: 'id' | 'en' = rawLocale === 'en' ? 'en' : 'id';

	const activePeriod = locals.activePeriod ?? null;
	const defaultTodayISO = formatDateISOInTimeZone(new Date(), DEFAULT_TIMEZONE);

	if (!activePeriod || !platform?.env?.DB) {
		const editability = validateIncomeEditable(
			activePeriod?.endDate,
			activePeriod?.status,
			new Date(),
			locale,
			DEFAULT_TIMEZONE
		);
		return {
			activePeriod: null,
			incomeMode: 'with_income' as const,
			effectiveEndDate: null,
			todayISO: defaultTodayISO,
			incomeSources: [],
			activeCategories: [],
			categoryTemplates: [],
			currentExpenseCount: 0,
			isLocked: true,
			lockReason: editability.reason ?? 'no_active_period'
		};
	}

	const incomeMode = normalizeIncomeMode(activePeriod.incomeMode);
	const noIncome = isNoIncomeMode(incomeMode);
	const canQueryD1 = typeof (platform.env.DB as Partial<D1Database>).prepare === 'function';

	const [rawSources, lockContext, activeCategories, categoryTemplates, currentExpenseCount] =
		await Promise.all([
			noIncome
				? Promise.resolve([])
				: getIncomeSources(platform.env.DB, locals.user.id, activePeriod.id),
			resolveIncomeLockContext(platform.env.DB, locals.user.id, activePeriod),
			canQueryD1
				? getActivePeriodCategories(platform.env.DB, {
						userId: locals.user.id,
						periodId: activePeriod.id,
						includeFrozen: false
					}).catch(() => [])
				: Promise.resolve([]),
			noIncome && canQueryD1
				? getCategoryTemplates(platform.env.DB).catch(() => [])
				: Promise.resolve([]),
			canQueryD1
				? countExpenses(platform.env.DB, {
						userId: locals.user.id,
						periodId: activePeriod.id
					}).catch(() => 0)
				: Promise.resolve(0)
		]);

	const incomeSources = rawSources.map((s) => ({
		id: s.id,
		name: s.name,
		amount: s.amount
	}));

	const editability = noIncome
		? { editable: true, isLocked: false, reason: undefined }
		: validateIncomeEditable(
				lockContext.effectiveEndDate,
				activePeriod.status,
				new Date(),
				locale,
				lockContext.timeZone
			);

	return {
		activePeriod,
		incomeMode,
		effectiveEndDate: lockContext.effectiveEndDate,
		todayISO: lockContext.todayISO,
		incomeSources,
		activeCategories,
		categoryTemplates,
		currentExpenseCount,
		isLocked: editability.isLocked,
		lockReason: editability.reason ?? null
	};
};

export const actions: Actions = {
	saveIncomes: async ({ locals, platform, request, cookies }) => {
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

		const activePeriod = locals.activePeriod ?? null;
		if (!activePeriod || activePeriod.status !== 'active') {
			return fail(400, {
				error:
					locale === 'en'
						? 'Active Monthly Period not found or inactive.'
						: 'Periode Bulan tidak aktif atau tidak ditemukan.'
			});
		}

		if (isNoIncomeMode(activePeriod.incomeMode)) {
			return fail(400, {
				error:
					locale === 'en'
						? 'Use the income activation wizard to add income sources.'
						: 'Gunakan panduan aktivasi pemasukan untuk menambahkan Sumber Pemasukan.'
			});
		}

		const lockContext = await resolveIncomeLockContext(
			platform.env.DB,
			locals.user.id,
			activePeriod
		);

		// Enforce H-1 payday lock rule in user's configured timezone using effective end date
		const editability = validateIncomeEditable(
			lockContext.effectiveEndDate,
			activePeriod.status,
			new Date(),
			locale,
			lockContext.timeZone
		);
		if (editability.isLocked) {
			return fail(400, {
				error:
					editability.error ||
					(locale === 'en'
						? 'Income sources cannot be changed because the period is locked or has passed H-1 cutoff.'
						: 'Sumber Pemasukan tidak dapat diubah karena periode terkunci atau telah melewati batas H-1 gajian.')
			});
		}

		const formData = await request.formData();
		const rawSources = formData.get('sources');

		if (!rawSources || typeof rawSources !== 'string') {
			return fail(400, {
				error:
					locale === 'en'
						? 'Income sources data is required.'
						: 'Data Sumber Pemasukan wajib diisi.'
			});
		}

		let parsedSources: unknown;
		try {
			parsedSources = JSON.parse(rawSources);
		} catch {
			return fail(400, {
				error:
					locale === 'en'
						? 'Invalid income sources data format.'
						: 'Format data Sumber Pemasukan tidak valid.'
			});
		}

		if (Array.isArray(parsedSources) && parsedSources.length === 0) {
			return fail(400, {
				error:
					locale === 'en'
						? 'To remove all income sources, confirm switching to No-Income Mode.'
						: 'Untuk menghapus seluruh Sumber Pemasukan, konfirmasi peralihan ke Mode Tanpa Pemasukan.'
			});
		}

		const validation = validateIncomeSources(parsedSources, locale);
		if (!validation.valid || !validation.sources) {
			return fail(400, {
				error:
					validation.error ||
					(locale === 'en'
						? 'Income sources data is invalid.'
						: 'Data Sumber Pemasukan tidak valid.')
			});
		}

		try {
			const result = await confirmPeriodIncome(
				platform.env.DB,
				locals.user.id,
				activePeriod.id,
				validation.sources
			);

			return {
				success: true,
				totalIncome: result.totalIncome
			};
		} catch (err) {
			const message =
				err instanceof Error
					? err.message
					: locale === 'en'
						? 'Failed to update income sources.'
						: 'Gagal memperbarui Sumber Pemasukan.';
			return fail(400, { error: message });
		}
	},

	switchToNoIncome: async ({ locals, platform, cookies }) => {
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

		const activePeriod = locals.activePeriod ?? null;
		if (!activePeriod || activePeriod.status !== 'active') {
			return fail(400, {
				error:
					locale === 'en'
						? 'Active Monthly Period not found or inactive.'
						: 'Periode Bulan tidak aktif atau tidak ditemukan.'
			});
		}

		const lockContext = await resolveIncomeLockContext(
			platform.env.DB,
			locals.user.id,
			activePeriod
		);

		const editability = validateIncomeEditable(
			lockContext.effectiveEndDate,
			activePeriod.status,
			new Date(),
			locale,
			lockContext.timeZone
		);
		if (editability.isLocked) {
			return fail(400, {
				error:
					editability.error ||
					(locale === 'en'
						? 'Cannot switch mode because the period is locked at H-1 cutoff.'
						: 'Tidak dapat beralih mode karena periode sudah terkunci pada batas H-1.')
			});
		}

		try {
			const result = await switchToNoIncomeMode(platform.env.DB, locals.user.id, activePeriod.id, {
				timeZone: lockContext.timeZone,
				locale
			});

			return {
				success: true,
				modeSwitched: 'no_income' as const,
				convertedInPlace: result.convertedInPlace,
				startDate: result.startDate,
				endDate: result.endDate
			};
		} catch (err) {
			const message =
				err instanceof Error
					? err.message
					: locale === 'en'
						? 'Failed to switch to No-Income Mode.'
						: 'Gagal beralih ke Mode Tanpa Pemasukan.';
			return fail(400, { error: message });
		}
	},

	activateIncome: async ({ locals, platform, request, cookies }) => {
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

		const activePeriod = locals.activePeriod ?? null;
		if (!activePeriod || activePeriod.status !== 'active') {
			return fail(400, {
				error:
					locale === 'en'
						? 'Active Monthly Period not found or inactive.'
						: 'Periode Bulan tidak aktif atau tidak ditemukan.'
			});
		}

		if (!isNoIncomeMode(activePeriod.incomeMode)) {
			return fail(400, {
				error:
					locale === 'en'
						? 'Account is already in income-tracking mode.'
						: 'Akun sudah berada dalam mode berpemasukan.'
			});
		}

		const formData = await request.formData();
		const payDayRaw = formData.get('payDay');
		const rawSources = formData.get('incomeSources');
		const rawCategories = formData.get('categories');

		const payDayError = validatePayDay(payDayRaw, locale);
		if (payDayError) {
			return fail(400, { error: payDayError });
		}

		let parsedSources: unknown;
		try {
			parsedSources = typeof rawSources === 'string' ? JSON.parse(rawSources) : null;
		} catch {
			return fail(400, {
				error:
					locale === 'en'
						? 'Invalid income sources data format.'
						: 'Format data Sumber Pemasukan tidak valid.'
			});
		}

		const sourcesValidation = validateIncomeSources(parsedSources, locale);
		if (!sourcesValidation.valid || !sourcesValidation.sources) {
			return fail(400, {
				error:
					sourcesValidation.error ||
					(locale === 'en'
						? 'Income sources data is invalid.'
						: 'Data Sumber Pemasukan tidak valid.')
			});
		}

		let parsedCategories: CategoryInput[] = [];
		try {
			if (typeof rawCategories === 'string') {
				parsedCategories = JSON.parse(rawCategories);
			}
		} catch {
			return fail(400, {
				error:
					locale === 'en' ? 'Invalid category data format.' : 'Format data kategori tidak valid.'
			});
		}

		const catError = validateCategories(parsedCategories, locale);
		if (catError) {
			return fail(400, { error: catError });
		}

		const lockContext = await resolveIncomeLockContext(
			platform.env.DB,
			locals.user.id,
			activePeriod
		);

		try {
			const result = await activateIncomeMode(
				platform.env.DB,
				locals.user.id,
				activePeriod.id,
				{
					payDay: Number(payDayRaw),
					incomeSources: sourcesValidation.sources,
					categories: parsedCategories
				},
				{
					timeZone: lockContext.timeZone,
					locale
				}
			);

			return {
				success: true,
				modeSwitched: 'with_income' as const,
				totalIncome: result.totalIncome,
				convertedInPlace: result.convertedInPlace,
				startDate: result.startDate,
				endDate: result.endDate
			};
		} catch (err) {
			const message =
				err instanceof Error
					? err.message
					: locale === 'en'
						? 'Failed to activate income mode.'
						: 'Gagal mengaktifkan mode berpemasukan.';
			return fail(400, { error: message });
		}
	}
};
