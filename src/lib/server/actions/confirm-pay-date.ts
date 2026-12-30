import { redirect, fail, type RequestEvent } from '@sveltejs/kit';
import { confirmOrDelayPayDate, ensureActivePeriod } from '#lib/server/db/period.js';
import { getUserSettings } from '#lib/server/db/onboarding.js';
import { getNotificationPreference } from '#lib/server/db/notifications.js';
import {
	DEFAULT_TIMEZONE,
	formatDateISOInTimeZone,
	resolveTimeZone,
	validatePayDateConfirmationInput
} from '#lib/validation/period.js';

/**
 * Handles H-3..H-1 Pay Date Confirmation form action (ADR-0017).
 * Supports confirming the current upcoming Pay Date ('keep'), delaying only the next
 * Pay Date ('delay_once'), or changing the recurring Pay Date ('delay_forever').
 */
export async function confirmPayDateAction(event: RequestEvent) {
	const { locals, platform, request, cookies } = event;

	if (!locals.user) {
		throw redirect(303, '/auth/login');
	}

	const rawLocale = cookies?.get?.('takerin_lang');
	const locale: 'id' | 'en' = rawLocale === 'en' ? 'en' : 'id';

	const d1 = platform?.env?.DB;
	if (!d1) {
		return fail(500, {
			error: locale === 'en' ? 'Database is unavailable.' : 'Database tidak tersedia.'
		});
	}

	let activePeriod = locals.activePeriod;
	if (!activePeriod) {
		try {
			const periodResult = await ensureActivePeriod(d1, locals.user.id);
			activePeriod = periodResult.period;
		} catch (err) {
			console.error('Error finding active monthly period during pay date confirmation:', err);
			activePeriod = null;
		}
	}

	if (!activePeriod) {
		return fail(400, {
			error:
				locale === 'en'
					? 'Active Monthly Period not found.'
					: 'Periode Bulan aktif tidak ditemukan.'
		});
	}

	if (activePeriod.incomeMode === 'no_income') {
		return fail(400, {
			error:
				locale === 'en'
					? 'Pay Date Confirmation does not apply in No-Income Mode.'
					: 'Konfirmasi Tanggal Gajian tidak berlaku pada Mode Tanpa Pemasukan.'
		});
	}

	const [settings, pref] = await Promise.all([
		getUserSettings(d1, locals.user.id).catch(() => null),
		getNotificationPreference(d1, locals.user.id).catch(() => null)
	]);

	const routinePayDay = settings?.payDay ?? activePeriod.payDay;
	const timeZone = resolveTimeZone(pref?.timezone ?? DEFAULT_TIMEZONE);
	const todayISO = formatDateISOInTimeZone(new Date(), timeZone);

	const formData = await request.formData();
	const mode = formData.get('mode');
	const newPayDate = formData.get('newPayDate');
	const newPayDay = formData.get('newPayDay');

	const validation = validatePayDateConfirmationInput(
		activePeriod,
		routinePayDay,
		todayISO,
		{ mode, newPayDate, newPayDay },
		{ locale }
	);

	if (!validation.valid) {
		return fail(400, { error: validation.error });
	}

	try {
		const decision =
			validation.mode === 'keep'
				? { mode: 'keep' as const, targetPayDate: validation.targetPayDate }
				: validation.mode === 'delay_once'
					? {
							mode: 'delay_once' as const,
							targetPayDate: validation.targetPayDate,
							newEndDate: validation.newEndDate
						}
					: validation.mode === 'revert_override'
						? {
								mode: 'revert_override' as const,
								targetPayDate: validation.targetPayDate,
								newEndDate: validation.newEndDate
							}
						: {
								mode: 'delay_forever' as const,
								payDay: validation.payDay,
								targetPayDate: validation.targetPayDate,
								newEndDate: validation.newEndDate
							};

		const result = await confirmOrDelayPayDate(d1, locals.user.id, activePeriod.id, decision);

		if (!locals.activePeriod) {
			locals.activePeriod = activePeriod;
		}
		locals.activePeriod.endDate = result.endDate;
		locals.activePeriod.nextPayDateOverride = result.nextPayDateOverride;
		locals.activePeriod.payDateConfirmedFor = result.payDateConfirmedFor;

		return {
			success: true,
			mode: result.mode,
			targetPayDate: result.targetPayDate,
			endDate: result.endDate,
			...(result.payDay !== undefined ? { payDay: result.payDay } : {})
		};
	} catch (err) {
		const message =
			err instanceof Error
				? err.message
				: locale === 'en'
					? 'Failed to confirm Pay Date.'
					: 'Gagal mengonfirmasi Tanggal Gajian.';
		return fail(400, { error: message });
	}
}
