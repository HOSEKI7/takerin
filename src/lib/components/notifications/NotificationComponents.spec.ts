import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { setLocale } from '#lib/i18n/index.js';
import TakerinToastCard from './TakerinToastCard.svelte';
import NotificationCenter from './NotificationCenter.svelte';
import ContentHeader from '../ContentHeader.svelte';
import MobileNav from '../MobileNav.svelte';

describe('Notification UI Components (Svelte SSR)', () => {
	it('renders TakerinToastCard across variants with semantic role and action CTA', async () => {
		await setLocale('id');

		const { html: successHtml } = render(TakerinToastCard, {
			props: {
				title: 'Pengeluaran tercatat!',
				description: 'Nasi Padang (Rp 35.000)',
				variant: 'success'
			}
		});
		expect(successHtml).toContain('role="status"');
		expect(successHtml).toContain('Pengeluaran tercatat!');
		expect(successHtml).toContain('Nasi Padang (Rp 35.000)');

		const { html: milestoneHtml } = render(TakerinToastCard, {
			props: {
				title: 'Target Tabungan Tercapai 100%!',
				variant: 'milestone',
				celebrate: true,
				actionLabel: 'Lihat Dashboard',
				actionUrl: '/dashboard'
			}
		});
		expect(milestoneHtml).toContain('takerin-toast-celebrate');
		expect(milestoneHtml).toContain('Lihat Dashboard');

		const { html: warningHtml } = render(TakerinToastCard, {
			props: {
				title: 'Saldo Kategori menipis',
				variant: 'warning'
			}
		});
		expect(warningHtml).toContain('role="alert"');
		expect(warningHtml).toContain('data-variant="warning"');
	});

	it('renders NotificationCenter bell badge with 9+ cap', async () => {
		await setLocale('id');

		const { html: emptyHtml } = render(NotificationCenter, {
			props: { notifications: [], unreadCount: 0, placement: 'desktop' }
		});
		expect(emptyHtml).toContain('data-testid="notification-bell-button"');
		expect(emptyHtml).not.toContain('data-testid="notification-unread-badge"');

		const { html: badgedHtml } = render(NotificationCenter, {
			props: { notifications: [], unreadCount: 14, placement: 'mobile' }
		});
		expect(badgedHtml).toContain('data-testid="notification-unread-badge"');
		expect(badgedHtml).toContain('9+');
	});

	it('integrates NotificationCenter bell into ContentHeader and MobileNav when showNotificationBell is enabled', async () => {
		await setLocale('id');

		const { html: headerHtml } = render(ContentHeader, {
			props: {
				currentPath: '/dashboard',
				showNotificationBell: true,
				unreadNotificationCount: 3,
				notifications: []
			}
		});
		expect(headerHtml).toContain('data-testid="notification-bell-button"');
		expect(headerHtml).toContain('3');

		const { html: mobileHtml } = render(MobileNav, {
			props: {
				currentPath: '/dashboard',
				showNotificationBell: true,
				unreadNotificationCount: 2,
				notifications: []
			}
		});
		expect(mobileHtml).toContain('data-testid="notification-bell-button"');
		expect(mobileHtml).toContain('2');
	});
});
