import { addDaysISO, formatDateISOInTimeZone } from './period.js';

export interface CsvExpenseItem {
	date: string;
	time: string | null;
	name: string;
	categoryName: string;
	amount: number;
	notes: string | null;
	periodRange: string;
}

/**
 * Validates display name:
 * - Must be a string
 * - Length between 2 and 100 characters (trimmed)
 */
export function validateDisplayName(name: unknown): {
	valid: boolean;
	name?: string;
	error?: string;
} {
	if (typeof name !== 'string') {
		return { valid: false, error: 'Nama tampilan wajib diisi.' };
	}

	const trimmed = name.trim();
	if (trimmed.length < 2) {
		return { valid: false, error: 'Nama tampilan minimal 2 karakter.' };
	}

	if (trimmed.length > 100) {
		return { valid: false, error: 'Nama tampilan maksimal 100 karakter.' };
	}

	return { valid: true, name: trimmed };
}

export interface ValidatePayDateOptions {
	timeZone?: string | null;
	locale?: 'id' | 'en';
	isInTransition?: boolean;
	lockEndDate?: string;
	nextPeriodStartDate?: string;
}

/**
 * Validates Pay Date update:
 * - Must be an integer between 1 and 31.
 * - Unchanged payDay is always accepted so unrelated preferences (language/theme) can be saved.
 * - Timing validation (ADR-0017):
 *   Boleh diubah hingga akhir H-1 (strictly before next active Pay Date / H-0),
 *   dan tidak boleh diubah lagi selama masa perpanjangan transisi yang sudah melewati
 *   tanggal berakhir siklus asli hingga Periode Bulan baru dimulai.
 */
export function validatePayDate(
	newPayDay: unknown,
	currentPayDay: number,
	activePeriodEndDate: string,
	today: Date = new Date(),
	options: ValidatePayDateOptions = {}
): { valid: boolean; payDay?: number; unchanged?: boolean; error?: string } {
	const locale = options.locale === 'en' ? 'en' : 'id';
	const parsed = typeof newPayDay === 'number' ? newPayDay : parseInt(String(newPayDay), 10);

	if (Number.isNaN(parsed) || !Number.isInteger(parsed) || parsed < 1 || parsed > 31) {
		return {
			valid: false,
			error:
				locale === 'en'
					? 'Pay Date must be a whole number between 1 and 31.'
					: 'Tanggal Gajian harus berupa angka antara 1 sampai 31.'
		};
	}

	if (parsed === currentPayDay) {
		return { valid: true, payDay: parsed, unchanged: true };
	}

	if (options.isInTransition) {
		return {
			valid: false,
			error:
				locale === 'en'
					? 'Pay Date cannot be changed while a transition extension is active until the new Monthly Period begins.'
					: 'Tanggal Gajian tidak dapat diubah selama masa transisi hingga Periode Bulan baru dimulai.'
		};
	}

	const todayISO = formatDateISOInTimeZone(today, options.timeZone);
	const cutoffDate = options.lockEndDate || activePeriodEndDate;
	const lockStartISO = options.nextPeriodStartDate
		? options.nextPeriodStartDate
		: cutoffDate
			? addDaysISO(cutoffDate, 1)
			: '';

	// ADR-0017: allowed up through H-1 (strictly before H-0 / nextPeriodStartDate)
	if (lockStartISO && todayISO >= lockStartISO) {
		return {
			valid: false,
			error:
				locale === 'en'
					? 'Pay Date can only be changed before the next active Pay Date arrives.'
					: 'Tanggal Gajian hanya boleh diubah sebelum Tanggal Gajian aktif berikutnya tiba.'
		};
	}

	return { valid: true, payDay: parsed };
}

/**
 * Validates Language selection:
 * - Must be 'id' or 'en'.
 */
export function validateLanguage(lang: unknown): {
	valid: boolean;
	language?: 'id' | 'en';
	error?: string;
} {
	if (lang === 'id' || lang === 'en') {
		return { valid: true, language: lang };
	}

	return {
		valid: false,
		error: 'Bahasa yang dipilih tidak valid. Pilihan: Bahasa Indonesia (id) atau English (en).'
	};
}

/**
 * Validates Theme selection:
 * - Must be 'light' or 'dark'.
 */
export function validateTheme(theme: unknown): {
	valid: boolean;
	theme?: 'light' | 'dark';
	error?: string;
} {
	if (theme === 'light' || theme === 'dark') {
		return { valid: true, theme };
	}

	return {
		valid: false,
		error: 'Tema yang dipilih tidak valid. Pilihan: Terang (light) atau Gelap (dark).'
	};
}

export interface ChangeEmailRequestInput {
	currentPassword?: string;
	newEmail?: string;
	currentEmail?: string;
}

/**
 * Validates request to change email:
 * - Current password is required
 * - New email must be a valid email format
 * - New email must not be the same as current email
 */
export function validateChangeEmailRequest(input: ChangeEmailRequestInput): {
	valid: boolean;
	error?: string;
} {
	if (!input.currentPassword || !input.currentPassword.trim()) {
		return { valid: false, error: 'Kata sandi saat ini wajib diisi.' };
	}

	if (!input.newEmail || !input.newEmail.trim()) {
		return { valid: false, error: 'Alamat email baru wajib diisi.' };
	}

	const trimmedEmail = input.newEmail.trim().toLowerCase();
	const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	if (!emailRegex.test(trimmedEmail)) {
		return { valid: false, error: 'Format alamat email baru tidak valid.' };
	}

	if (input.currentEmail && trimmedEmail === input.currentEmail.trim().toLowerCase()) {
		return {
			valid: false,
			error: 'Alamat email baru tidak boleh sama dengan email saat ini.'
		};
	}

	return { valid: true };
}

/**
 * Validates 6-digit OTP code for email change.
 */
export function validateChangeEmailOtp(otp: unknown): {
	valid: boolean;
	error?: string;
} {
	if (typeof otp !== 'string' || !otp.trim()) {
		return { valid: false, error: 'Kode OTP wajib diisi.' };
	}

	if (!/^\d{6}$/.test(otp.trim())) {
		return { valid: false, error: 'Kode OTP harus berupa 6 digit angka.' };
	}

	return { valid: true };
}

/**
 * Escapes a single CSV value according to RFC 4180.
 * If the value contains a comma, newline, or double quote, wrap in quotes
 * and escape any internal double quotes with double quotes ("").
 */
function escapeCsvValue(val: string | number | null | undefined): string {
	if (val === null || val === undefined) {
		return '';
	}

	const str = String(val);
	if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
		return `"${str.replace(/"/g, '""')}"`;
	}

	return str;
}

/**
 * Formats a list of expenses into an RFC 4180 compliant CSV string with UTF-8 BOM.
 */
export function formatExpensesCsv(expenses: CsvExpenseItem[], locale: 'id' | 'en' = 'id'): string {
	const BOM = '\uFEFF';
	const headers =
		locale === 'en'
			? ['Date', 'Time', 'Expense Name', 'Category', 'Amount', 'Notes', 'Monthly Period']
			: ['Tanggal', 'Waktu', 'Nama Pengeluaran', 'Kategori', 'Nominal', 'Catatan', 'Periode Bulan'];

	const rows = expenses.map((exp) => [
		escapeCsvValue(exp.date),
		escapeCsvValue(exp.time ?? '-'),
		escapeCsvValue(exp.name),
		escapeCsvValue(exp.categoryName),
		escapeCsvValue(exp.amount),
		escapeCsvValue(exp.notes ?? '-'),
		escapeCsvValue(exp.periodRange)
	]);

	const lines = [headers.join(','), ...rows.map((row) => row.join(','))];

	return BOM + lines.join('\r\n');
}
