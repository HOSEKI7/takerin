import { describe, it, expect, beforeEach } from 'vitest';
import { render } from 'svelte/server';
import { setLocale } from '#lib/i18n/index.js';
import NotificationSettingsSection from './NotificationSettingsSection.svelte';

describe('NotificationSettingsSection Component (SSR)', () => {
	beforeEach(async () => {
		await setLocale('id');
	});

	it('renders Indonesian settings controls, device list, and schedule toggles', async () => {
		const { body } = render(NotificationSettingsSection, {
			props: {
				initialPreferences: {
					pushEnabled: true,
					dailyExpenseReminder: true,
					dailyReminderHour: 20,
					paydayReminder: true,
					hMinusLockReminder: true,
					budgetAlertThreshold: 80,
					savingsMilestoneEnabled: true,
					blogUpdatesEnabled: true,
					timezone: 'Asia/Jakarta'
				},
				initialSubscriptions: [
					{
						id: 'psub-1',
						endpoint: 'https://fcm.googleapis.com/fcm/send/1',
						deviceLabel: 'Chrome · macOS',
						lastUsedAt: null,
						createdAt: new Date().toISOString()
					}
				],
				vapidPublicKey: 'test-public-key'
			}
		});

		expect(body).toContain('Notifikasi &amp; Pengingat');
		expect(body).toContain('Chrome · macOS');
		expect(body).toContain('Aktifkan Notifikasi Perangkat Ini');
		expect(body).toContain('80% terpakai (Rekomendasi)');
		expect(body).toContain('Asia/Jakarta');
	});

	it('renders English copy cleanly when locale is switched and displays unconfigured banner when VAPID key is missing', async () => {
		await setLocale('en');
		const { body } = render(NotificationSettingsSection, {
			props: {
				initialPreferences: {
					pushEnabled: false,
					dailyExpenseReminder: false,
					dailyReminderHour: 20,
					paydayReminder: true,
					hMinusLockReminder: true,
					budgetAlertThreshold: 75,
					savingsMilestoneEnabled: true,
					blogUpdatesEnabled: true,
					timezone: 'UTC'
				},
				initialSubscriptions: [],
				vapidPublicKey: null
			}
		});

		expect(body).toContain('Notifications &amp; Reminders');
		expect(body).toContain('Not Configured');
		expect(body).toContain('No devices are connected for Push Notifications yet.');
		expect(body).toContain('Save Notification Preferences');
	});
});
