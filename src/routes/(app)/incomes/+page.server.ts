import type { PageServerLoad, Actions } from './$types.js';
import { redirect, fail } from '@sveltejs/kit';
import { confirmPeriodIncome } from '#lib/server/db/period.js';
import { getIncomeSources, getUserSettings } from '#lib/server/db/onboarding.js';
import { getNotificationPreference } from '#lib/server/db/notifications.js';
import { validateIncomeEditable, validateIncomeSources } from '#lib/validation/income.js';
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
		nextPayDateOverride?: string | null;
	}
): Promise<{ timeZone: string; effectiveEndDate: string }> {
	if (typeof (d1 as Partial<D1Database>).prepare !== 'function') {
		return { timeZone: DEFAULT_TIMEZONE, effectiveEndDate: activePeriod.endDate };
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
			effectiveEndDate: null,
			incomeSources: [],
			isLocked: true,
			lockReason: editability.reason ?? 'no_active_period'
		};
	}

	const [rawSources, lockContext] = await Promise.all([
		getIncomeSources(platform.env.DB, locals.user.id, activePeriod.id),
		resolveIncomeLockContext(platform.env.DB, locals.user.id, activePeriod)
	]);

	const incomeSources = rawSources.map((s) => ({
		id: s.id,
		name: s.name,
		amount: s.amount
	}));

	const editability = validateIncomeEditable(
		lockContext.effectiveEndDate,
		activePeriod.status,
		new Date(),
		locale,
		lockContext.timeZone
	);

	return {
		activePeriod,
		effectiveEndDate: lockContext.effectiveEndDate,
		incomeSources,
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
	}
};
