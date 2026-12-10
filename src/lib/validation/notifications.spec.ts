import { describe, it, expect } from 'vitest';
import {
	isValidIanaTimeZone,
	normalizeBudgetAlertThreshold,
	parseDeviceLabel,
	validateNotificationPreferencePatch,
	validatePushSubscribeInput
} from './notifications.js';

describe('Notification Validation Helpers', () => {
	describe('isValidIanaTimeZone', () => {
		it('accepts valid IANA timezones', () => {
			expect(isValidIanaTimeZone('Asia/Jakarta')).toBe(true);
			expect(isValidIanaTimeZone('Asia/Makassar')).toBe(true);
			expect(isValidIanaTimeZone('America/New_York')).toBe(true);
			expect(isValidIanaTimeZone('UTC')).toBe(true);
		});

		it('rejects empty or invalid timezones', () => {
			expect(isValidIanaTimeZone('')).toBe(false);
			expect(isValidIanaTimeZone('Mars/Olympus')).toBe(false);
			expect(isValidIanaTimeZone(123)).toBe(false);
		});
	});

	describe('parseDeviceLabel', () => {
		it('identifies desktop Chrome on macOS', () => {
			const ua =
				'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
			expect(parseDeviceLabel(ua)).toBe('Chrome · macOS');
		});

		it('identifies Safari PWA on iPhone', () => {
			const ua =
				'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
			expect(parseDeviceLabel(ua, { isStandalone: true })).toBe('Safari PWA · iPhone');
		});

		it('identifies Brave Android, Edge Windows, and Firefox Linux', () => {
			expect(
				parseDeviceLabel('Mozilla/5.0 (Linux; Android 14) Chrome/130.0.0.0', { isBrave: true })
			).toBe('Brave · Android');
			expect(parseDeviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/130.0.0.0')).toBe(
				'Edge · Windows'
			);
			expect(
				parseDeviceLabel('Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0')
			).toBe('Firefox · Linux');
		});
	});

	describe('validatePushSubscribeInput', () => {
		it('accepts a valid HTTPS Web Push subscription payload', () => {
			const res = validatePushSubscribeInput({
				endpoint: 'https://fcm.googleapis.com/fcm/send/abc-123',
				keys: {
					p256dh: 'BOr6yK8n7gN1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7',
					auth: '1234567890abcdef123456'
				},
				timezone: 'Asia/Jakarta',
				isStandalone: true,
				isBrave: false
			});

			expect(res.valid).toBe(true);
			if (res.valid) {
				expect(res.data.endpoint).toBe('https://fcm.googleapis.com/fcm/send/abc-123');
				expect(res.data.timezone).toBe('Asia/Jakarta');
				expect(res.data.isStandalone).toBe(true);
			}
		});

		it('rejects non-HTTPS endpoints, arrays, and missing keys', () => {
			expect(validatePushSubscribeInput(null).valid).toBe(false);
			expect(validatePushSubscribeInput([]).valid).toBe(false);
			expect(
				validatePushSubscribeInput({
					endpoint: 'http://insecure.example.com/push',
					keys: { p256dh: 'abcdefghijklmnop', auth: 'abcdefghijklmnop' }
				}).valid
			).toBe(false);
			expect(
				validatePushSubscribeInput({
					endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
					keys: { p256dh: 'short', auth: 'abcdefghijklmnop' }
				}).valid
			).toBe(false);
		});
	});

	describe('validateNotificationPreferencePatch', () => {
		it('accepts partial valid preference updates', () => {
			const res = validateNotificationPreferencePatch({
				dailyExpenseReminder: true,
				dailyReminderHour: 21,
				budgetAlertThreshold: 75,
				timezone: 'Asia/Makassar'
			});

			expect(res.valid).toBe(true);
			if (res.valid) {
				expect(res.data).toEqual({
					dailyExpenseReminder: true,
					dailyReminderHour: 21,
					budgetAlertThreshold: 75,
					timezone: 'Asia/Makassar'
				});
			}
		});

		it('rejects empty patch, invalid hours, unsupported thresholds, or invalid booleans with bilingual errors', () => {
			expect(validateNotificationPreferencePatch({}).valid).toBe(false);
			expect(validateNotificationPreferencePatch({ dailyReminderHour: 24 }).valid).toBe(false);
			expect(validateNotificationPreferencePatch({ dailyReminderHour: 12.5 }).valid).toBe(false);

			const enInvalidThresh = validateNotificationPreferencePatch(
				{ budgetAlertThreshold: 50 },
				'en'
			);
			expect(enInvalidThresh.valid).toBe(false);
			if (!enInvalidThresh.valid) {
				expect(enInvalidThresh.errorKey).toBe('notifications.errors.invalidBudgetThreshold');
				expect(enInvalidThresh.error).toContain('Category Balance threshold');
			}

			const idInvalidThresh = validateNotificationPreferencePatch(
				{ budgetAlertThreshold: 50 },
				'id'
			);
			expect(idInvalidThresh.valid).toBe(false);
			if (!idInvalidThresh.valid) {
				expect(idInvalidThresh.errorKey).toBe('notifications.errors.invalidBudgetThreshold');
				expect(idInvalidThresh.error).toContain('Ambang batas Saldo Kategori');
			}

			expect(validateNotificationPreferencePatch({ pushEnabled: 'yes' }).valid).toBe(false);
			expect(validateNotificationPreferencePatch({ timezone: 'Invalid/Zone' }).valid).toBe(false);
			expect(normalizeBudgetAlertThreshold(999)).toBe(80);
		});
	});
});
