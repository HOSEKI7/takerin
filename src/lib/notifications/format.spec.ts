import { describe, it, expect } from 'vitest';
import { setLocale } from '#lib/i18n/index.js';
import { formatInAppNotification, formatNotificationTime } from './format.js';
import type { InAppNotificationDTO, InAppNotificationType } from './types.js';

const ALL_TYPES: InAppNotificationType[] = [
	'budget_warning',
	'budget_exceeded',
	'savings_progress',
	'savings_goal',
	'payday_confirm',
	'h_minus_two_lock',
	'h_minus_one_lock',
	'daily_reminder',
	'system'
];

describe('Notification Localization & Formatting', () => {
	it('formats every notification type cleanly in both Indonesian and English without untranslated keys', async () => {
		for (const locale of ['id', 'en'] as const) {
			await setLocale(locale);
			for (const type of ALL_TYPES) {
				const dto: InAppNotificationDTO = {
					id: `n-${type}`,
					type,
					data: {
						categoryName: 'Makan',
						percentage: 85,
						remaining: 150000,
						overAmount: 50000,
						amount: 500000,
						allocation: 500000,
						dayCount: 3
					},
					actionUrl: '/dashboard',
					readAt: null,
					createdAt: new Date().toISOString()
				};

				const formatted = formatInAppNotification(dto);
				expect(formatted.title).not.toContain('notifications.');
				expect(formatted.description).not.toContain('notifications.');
				expect(formatted.actionLabel).not.toContain('notifications.');
				expect(formatted.title.length).toBeGreaterThan(3);
				expect(formatted.description.length).toBeGreaterThan(5);
			}
		}
	});

	it('formats recent and older timestamps cleanly', async () => {
		await setLocale('id');
		const justNow = formatNotificationTime(new Date().toISOString(), 'id');
		expect(justNow).toBe('Baru saja');

		await setLocale('en');
		const justNowEn = formatNotificationTime(new Date().toISOString(), 'en');
		expect(justNowEn).toBe('Just now');

		const twoDaysAgo = new Date(Date.now() - 2 * 86400 * 1000).toISOString();
		const relativeEn = formatNotificationTime(twoDaysAgo, 'en');
		expect(relativeEn.length).toBeGreaterThan(2);
	});
});
