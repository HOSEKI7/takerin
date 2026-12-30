import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'svelte/server';
import PayDateConfirmationModal from './PayDateConfirmationModal.svelte';
import { setLocale } from '#lib/i18n/index.js';
import type { PayDateConfirmationGateState } from '#lib/validation/period.js';

describe('PayDateConfirmationModal Component (ADR-0017)', () => {
	const mockGate: PayDateConfirmationGateState = {
		shouldPrompt: true,
		upcomingPayDate: '2027-01-01',
		baseUpcomingPayDate: '2027-01-01',
		effectiveEndDate: '2026-12-31',
		originalEndDate: '2026-12-31',
		daysUntilPayDate: 3,
		isAlreadyConfirmed: false,
		isOneTimeOverride: false,
		isInTransition: false,
		routinePayDay: 1,
		activePeriodPayDay: 1,
		minOneTimeDate: '2027-01-02',
		maxOneTimeDate: '2027-01-21'
	};

	beforeEach(async () => {
		await setLocale('id');
	});

	afterEach(async () => {
		await setLocale('id');
	});

	it('does not render modal when isOpen is false or gate is null', () => {
		const closed = render(PayDateConfirmationModal, {
			props: { isOpen: false, gate: mockGate }
		});
		expect(closed.html).not.toContain('role="alertdialog"');

		const noGate = render(PayDateConfirmationModal, {
			props: { isOpen: true, gate: null }
		});
		expect(noGate.html).not.toContain('role="alertdialog"');
	});

	it('renders accessible non-dismissible alertdialog in Indonesian', () => {
		const { html } = render(PayDateConfirmationModal, {
			props: { isOpen: true, gate: mockGate }
		});

		expect(html).toContain('role="alertdialog"');
		expect(html).toContain('aria-modal="true"');
		expect(html).toContain('aria-labelledby="pay-date-confirmation-title"');
		expect(html).toContain('aria-describedby="pay-date-confirmation-desc"');
		expect(html).toContain('H-3 Tanggal Gajian');
		expect(html).toContain('Pastikan Tanggal Gajian Terdekat');
		expect(html).toContain('Ya, tetap tanggal ini');
		expect(html).toContain('Ada penyesuaian / ditunda');
		expect(html).toContain('name="mode" value="keep"');
		expect(html).not.toContain('aria-label="Close"');
	});

	it('renders bilingual English labels cleanly', async () => {
		await setLocale('en');
		const { html } = render(PayDateConfirmationModal, {
			props: { isOpen: true, gate: mockGate }
		});

		expect(html).toContain('H-3 to Pay Date');
		expect(html).toContain('Confirm Upcoming Pay Date');
		expect(html).toContain('Yes, keep this date');
		expect(html).toContain('There is a delay / adjustment');
	});
});
