<script lang="ts">
	import type { PageProps } from './$types.js';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import Input from '#lib/components/Input.svelte';
	import { authClient } from '#lib/auth-client.js';
	import { formatAuthError } from '#lib/validation/auth.js';
	import { formatDate } from '#lib/validation/onboarding.js';
	import { formatDateISOInTimeZone, previewPayDayTransition } from '#lib/validation/period.js';
	import { validateChangeEmailRequest, validateChangeEmailOtp } from '#lib/validation/settings.js';
	import { setTheme } from '#lib/theme.js';
	import { t, getLocale, setLocale, type Locale } from '#lib/i18n/index.js';
	import { resolve, asset } from '$app/paths';
	import { enhance } from '$app/forms';
	import { onMount, onDestroy } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Calendar01Icon,
		Download01Icon,
		Alert02Icon,
		Coffee01Icon,
		Comment01Icon
	} from '@hugeicons/core-free-icons';
	import DonationModal from '#lib/components/DonationModal.svelte';
	import ReviewFeedbackModal from '#lib/components/ReviewFeedbackModal.svelte';
	import NotificationSettingsSection from '#lib/components/settings/NotificationSettingsSection.svelte';
	import { notifySuccess } from '#lib/notifications/toast.js';

	let { data, form }: PageProps = $props();

	// 1. Profile Name State
	// svelte-ignore state_referenced_locally
	let displayName = $state(data.profile.name);
	let isUpdatingProfile = $state(false);

	// 1b. Change Email State (Better Auth emailOTP plugin)
	// svelte-ignore state_referenced_locally
	let userEmail = $state(data.profile.email);
	// svelte-ignore state_referenced_locally
	let isEmailVerified = $state(data.profile.emailVerified);
	let changeEmailOpen = $state(false);
	let changeEmailStep = $state<'request' | 'verify'>('request');
	let changeEmailCurrentPassword = $state('');
	let changeEmailNewEmail = $state('');
	let changeEmailOtp = $state('');
	let isRequestingOtp = $state(false);
	let isSubmittingOtp = $state(false);
	let changeEmailError = $state('');
	let changeEmailSuccess = $state('');
	let resendCooldown = $state(0);
	let cooldownTimer: ReturnType<typeof setInterval> | null = null;
	let isDonationModalOpen = $state(false);
	let isFeedbackModalOpen = $state(false);

	function openChangeEmailForm() {
		changeEmailOpen = true;
		changeEmailStep = 'request';
		changeEmailCurrentPassword = '';
		changeEmailNewEmail = '';
		changeEmailOtp = '';
		changeEmailError = '';
	}

	function startCooldown(seconds = 60) {
		resendCooldown = seconds;
		if (cooldownTimer) clearInterval(cooldownTimer);
		cooldownTimer = setInterval(() => {
			resendCooldown -= 1;
			if (resendCooldown <= 0) {
				if (cooldownTimer) clearInterval(cooldownTimer);
				cooldownTimer = null;
			}
		}, 1000);
	}

	function resetChangeEmailForm() {
		changeEmailOpen = false;
		changeEmailStep = 'request';
		changeEmailCurrentPassword = '';
		changeEmailNewEmail = '';
		changeEmailOtp = '';
		changeEmailError = '';
		isRequestingOtp = false;
		isSubmittingOtp = false;
		if (cooldownTimer) {
			clearInterval(cooldownTimer);
			cooldownTimer = null;
		}
		resendCooldown = 0;
	}

	onDestroy(() => {
		if (cooldownTimer) clearInterval(cooldownTimer);
	});

	async function handleRequestEmailChange(e?: SubmitEvent) {
		if (e) e.preventDefault();
		changeEmailError = '';
		changeEmailSuccess = '';

		const validation = validateChangeEmailRequest({
			currentPassword: changeEmailCurrentPassword,
			newEmail: changeEmailNewEmail,
			currentEmail: userEmail
		});
		if (!validation.valid) {
			changeEmailError = validation.error || t('settings.invalidData');
			return;
		}

		isRequestingOtp = true;
		try {
			// 1. Verifikasi kata sandi saat ini terlebih dahulu
			const pwdRes = await authClient.verifyPassword({
				password: changeEmailCurrentPassword
			});
			if (pwdRes.error) {
				changeEmailError = formatAuthError(pwdRes.error);
				return;
			}

			// 2. Request pengiriman OTP ke email baru
			const otpRes = await authClient.emailOtp.requestEmailChange({
				newEmail: changeEmailNewEmail.trim().toLowerCase()
			});
			if (otpRes.error) {
				changeEmailError = formatAuthError(otpRes.error);
				return;
			}

			changeEmailStep = 'verify';
			startCooldown(60);
		} catch (err) {
			changeEmailError = err instanceof Error ? err.message : t('settings.serverError');
		} finally {
			isRequestingOtp = false;
		}
	}

	async function handleResendEmailOtp() {
		if (resendCooldown > 0 || isRequestingOtp) return;
		changeEmailError = '';
		isRequestingOtp = true;
		try {
			const otpRes = await authClient.emailOtp.requestEmailChange({
				newEmail: changeEmailNewEmail.trim().toLowerCase()
			});
			if (otpRes.error) {
				changeEmailError = formatAuthError(otpRes.error);
			} else {
				startCooldown(60);
			}
		} catch (err) {
			changeEmailError = err instanceof Error ? err.message : t('settings.otpResendError');
		} finally {
			isRequestingOtp = false;
		}
	}

	async function handleVerifyChangeEmail(e: SubmitEvent) {
		e.preventDefault();
		changeEmailError = '';
		changeEmailSuccess = '';

		const otpValidation = validateChangeEmailOtp(changeEmailOtp);
		if (!otpValidation.valid) {
			changeEmailError = otpValidation.error || t('settings.otpInvalid');
			return;
		}

		isSubmittingOtp = true;
		try {
			const res = await authClient.emailOtp.changeEmail({
				newEmail: changeEmailNewEmail.trim().toLowerCase(),
				otp: changeEmailOtp.trim()
			});

			if (res.error) {
				changeEmailError = formatAuthError(res.error);
				return;
			}

			const updatedEmail = changeEmailNewEmail.trim().toLowerCase();
			userEmail = updatedEmail;
			isEmailVerified = true;
			changeEmailSuccess = t('settings.emailChangedSuccess', { email: updatedEmail });
			resetChangeEmailForm();
		} catch (err) {
			changeEmailError = err instanceof Error ? err.message : t('settings.emailChangeVerifyFailed');
		} finally {
			isSubmittingOtp = false;
		}
	}

	// 2. Change Password State (via Better Auth)
	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let isChangingPassword = $state(false);
	let passwordError = $state('');
	let passwordSuccess = $state('');

	async function handleChangePassword(e: SubmitEvent) {
		e.preventDefault();
		passwordError = '';
		passwordSuccess = '';

		if (!currentPassword) {
			passwordError = t('settings.currentPasswordRequired');
			return;
		}
		if (newPassword.length < 8) {
			passwordError = t('settings.newPasswordMinLength');
			return;
		}
		if (newPassword !== confirmPassword) {
			passwordError = t('settings.confirmPasswordMismatch');
			return;
		}

		isChangingPassword = true;
		try {
			const res = await (
				authClient as unknown as {
					changePassword: (opts: {
						newPassword: string;
						currentPassword: string;
						revokeOtherSessions?: boolean;
					}) => Promise<{ error: { message?: string } | null }>;
				}
			).changePassword({
				newPassword,
				currentPassword,
				revokeOtherSessions: true
			});

			if (res.error) {
				passwordError = formatAuthError(res.error.message || t('settings.changePassword'));
			} else {
				passwordSuccess = t('settings.passwordChangeSuccess');
				currentPassword = '';
				newPassword = '';
				confirmPassword = '';
			}
		} catch (err) {
			passwordError = err instanceof Error ? err.message : t('settings.systemError');
		} finally {
			isChangingPassword = false;
		}
	}

	// 3. 2FA State (Better Auth Plugin Integration)
	let customTwoFactor = $state<boolean | null>(null);
	let twoFactorEnabled = $derived(customTwoFactor ?? data.profile.twoFactorEnabled);

	type TwoFactorAction = 'none' | 'enable' | 'disable' | 'backupCodes';
	let twoFactorAction = $state<TwoFactorAction>('none');
	let twoFactorPassword = $state('');
	let twoFactorLoading = $state(false);
	let twoFactorError = $state('');
	let twoFactorSuccess = $state('');
	let backupCodes = $state<string[]>([]);
	let codesCopied = $state(false);

	function resetTwoFactorForm() {
		twoFactorAction = 'none';
		twoFactorPassword = '';
		twoFactorError = '';
	}

	async function handleEnable2FA(e: SubmitEvent) {
		e.preventDefault();
		if (!twoFactorPassword) {
			twoFactorError = t('dashboard.passwordRequiredFor2FA');
			return;
		}
		twoFactorLoading = true;
		twoFactorError = '';
		try {
			const res = await authClient.twoFactor.enable({ password: twoFactorPassword });
			if (res.error) {
				twoFactorError = formatAuthError(
					res.error.message || t('dashboard.passwordRequiredFor2FA')
				);
			} else {
				customTwoFactor = true;
				twoFactorSuccess = t('dashboard.twoFactorEnabledSuccess');
				backupCodes = res.data?.backupCodes || [];
				twoFactorAction = 'none';
				twoFactorPassword = '';
			}
		} catch (err) {
			twoFactorError = err instanceof Error ? err.message : t('settings.serverError');
		} finally {
			twoFactorLoading = false;
		}
	}

	async function handleDisable2FA(e: SubmitEvent) {
		e.preventDefault();
		if (!twoFactorPassword) {
			twoFactorError = t('dashboard.passwordRequiredToDisable2FA');
			return;
		}
		twoFactorLoading = true;
		twoFactorError = '';
		try {
			const res = await authClient.twoFactor.disable({ password: twoFactorPassword });
			if (res.error) {
				twoFactorError = formatAuthError(
					res.error.message || t('dashboard.passwordRequiredToDisable2FA')
				);
			} else {
				customTwoFactor = false;
				twoFactorSuccess = t('dashboard.twoFactorDisabledSuccess');
				backupCodes = [];
				twoFactorAction = 'none';
				twoFactorPassword = '';
			}
		} catch (err) {
			twoFactorError = err instanceof Error ? err.message : t('settings.serverError');
		} finally {
			twoFactorLoading = false;
		}
	}

	async function handleGenerateBackupCodes(e: SubmitEvent) {
		e.preventDefault();
		if (!twoFactorPassword) {
			twoFactorError = t('dashboard.passwordRequiredFor2FA');
			return;
		}
		twoFactorLoading = true;
		twoFactorError = '';
		try {
			const res = await authClient.twoFactor.generateBackupCodes({ password: twoFactorPassword });
			if (res.error) {
				twoFactorError = formatAuthError(res.error.message || t('settings.serverError'));
			} else {
				backupCodes = res.data?.backupCodes || [];
				twoFactorSuccess = t('settings.newBackupCodesSuccess');
				twoFactorAction = 'none';
				twoFactorPassword = '';
			}
		} catch (err) {
			twoFactorError = err instanceof Error ? err.message : t('settings.serverError');
		} finally {
			twoFactorLoading = false;
		}
	}

	async function copyBackupCodes() {
		try {
			await navigator.clipboard.writeText(backupCodes.join('\n'));
			codesCopied = true;
			setTimeout(() => {
				codesCopied = false;
			}, 2500);
		} catch (err) {
			console.error(t('settings.copyCodesFailed'), err);
		}
	}

	// 4. Pay Day Timing Rules & Transition Preview (ADR-0016 + ADR-0017)
	const isNoIncome = $derived(
		(data.activePeriod?.incomeMode ?? data.settings.incomeMode) === 'no_income'
	);
	// svelte-ignore state_referenced_locally
	let newPayDay = $state(data.settings.payDay);
	// svelte-ignore state_referenced_locally
	let overrideDateInput = $state(data.activePeriod?.nextPayDateOverride ?? '');
	let todayISO = $derived(
		data.todayISO ?? formatDateISOInTimeZone(new Date(), data.notificationPreferences?.timezone)
	);
	let activePayDay = $derived(data.activePeriod?.payDay ?? data.settings.payDay);
	let savedTransition = $derived(
		data.payDayTransition ??
			(data.activePeriod
				? previewPayDayTransition(data.activePeriod, data.settings.payDay, todayISO)
				: null)
	);
	let isInTransitionLock = $derived(
		Boolean(
			data.isInTransitionLock ||
			(savedTransition && savedTransition.isExtended && todayISO > savedTransition.originalEndDate)
		)
	);
	let nextPayDateISO = $derived(savedTransition?.nextPeriodStartDate ?? '');
	// ADR-0017: routine payDay editable up through H-1 (strictly before nextPayDateISO) outside active transition lock
	let canChangePayDay = $derived(
		Boolean(!isNoIncome && nextPayDateISO && todayISO < nextPayDateISO && !isInTransitionLock)
	);
	let livePayDayPreview = $derived.by(() => {
		if (!data.activePeriod || !canChangePayDay) return null;
		const parsed = Number(newPayDay);
		if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) return null;
		if (parsed === data.settings.payDay) return null;
		return previewPayDayTransition(
			{ ...data.activePeriod, nextPayDateOverride: null },
			parsed,
			todayISO
		);
	});

	// 5. Language & Theme State
	// svelte-ignore state_referenced_locally
	let selectedLanguage = $state<Locale>(data.settings.language as Locale);
	// svelte-ignore state_referenced_locally
	let selectedTheme = $state(data.settings.theme);

	function onLanguageChange(e: Event) {
		const target = e.target as HTMLSelectElement;
		const val = target.value as Locale;
		selectedLanguage = val;
		setLocale(val);
	}

	function onThemeChange(e: Event) {
		const target = e.target as HTMLSelectElement;
		const val = target.value as 'light' | 'dark';
		selectedTheme = val;
		setTheme(val);
	}

	onMount(() => {
		const handleThemeChange = (e: Event) => {
			const customEvent = e as CustomEvent<{ theme: 'light' | 'dark' }>;
			if (customEvent.detail?.theme) {
				selectedTheme = customEvent.detail.theme;
			}
		};
		const handleLangChange = (e: Event) => {
			const customEvent = e as CustomEvent<{ locale: Locale }>;
			if (customEvent.detail?.locale) {
				selectedLanguage = customEvent.detail.locale;
			}
		};
		window.addEventListener('takerin:themechange', handleThemeChange);
		window.addEventListener('takerin:langchange', handleLangChange);
		return () => {
			window.removeEventListener('takerin:themechange', handleThemeChange);
			window.removeEventListener('takerin:langchange', handleLangChange);
		};
	});

	// 6. PDF Export Selection
	// svelte-ignore state_referenced_locally
	let selectedPdfPeriodId = $state(data.periods[0]?.id ?? '');

	// 7. Delete Account Dialog State
	let showDeleteModal = $state(false);
	let deleteConfirmText = $state('');
	let isDeletingAccount = $state(false);
</script>

<svelte:head>
	<title>{t('settings.title')} - {t('nav.brand')}</title>
</svelte:head>

<main class="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
	<!-- PAGE TITLE -->
	<div class="mb-8">
		<h1 class="text-2xl font-bold tracking-tight text-forest-ink sm:text-3xl dark:text-linen-mist">
			{t('settings.title')}
		</h1>
		<p class="mt-1 text-sm text-slate dark:text-linen-mist/70">
			{t('settings.subtitle')}
		</p>
	</div>

	<!-- FLASH ALERTS -->
	{#if form?.profileMessage || form?.settingsMessage}
		<div
			class="mb-6 rounded-lg border border-lime-voltage/40 bg-linen-mist/60 p-4 text-sm font-semibold text-forest-ink dark:border-lime-voltage/30 dark:bg-spruce/40 dark:text-lime-voltage"
		>
			{form?.profileMessage || form?.settingsMessage}
		</div>
	{/if}

	{#if form?.profileError || form?.settingsError || form?.deleteError}
		<div
			class="mb-6 rounded-lg border border-alarm-red/30 bg-alarm-red/10 p-4 text-sm font-semibold text-alarm-red dark:border-alarm-red/40 dark:bg-alarm-red/20"
		>
			{form?.profileError || form?.settingsError || form?.deleteError}
		</div>
	{/if}

	<div class="space-y-8">
		<!-- SECTION 1: PROFIL PENGGUNA -->
		<Card variant="default" padding="lg">
			<h2 class="text-lg font-bold text-obsidian dark:text-paper">
				{t('settings.profileSection')}
			</h2>
			<p class="mt-1 text-xs text-slate dark:text-pebble">
				{t('settings.subtitle')}
			</p>

			<div class="mt-6 space-y-6">
				<div class="grid gap-6 sm:grid-cols-2">
					<!-- Form Update Nama Tampilan -->
					<form
						method="POST"
						action="?/updateProfile"
						use:enhance={() => {
							isUpdatingProfile = true;
							return async ({ result, update }) => {
								await update();
								isUpdatingProfile = false;
								if (result.type === 'success') {
									notifySuccess(
										t('notifications.toast.profileSavedTitle'),
										t('notifications.toast.profileSavedDesc')
									);
								}
							};
						}}
						class="space-y-4"
					>
						<Input
							id="profile-name"
							name="name"
							autocomplete="name"
							label={t('settings.displayNameLabel')}
							placeholder={t('settings.displayNamePlaceholder')}
							required
							bind:value={displayName}
							disabled={isUpdatingProfile}
						/>

						<div class="flex items-center justify-between pt-1">
							<span
								class="rounded-full bg-fog px-2 py-0.5 text-xs font-semibold text-slate dark:bg-dark-border dark:text-pebble"
							>
								{t('settings.roleLabel')}: {data.profile.role === 'admin'
									? t('admin.users.roleAdmin')
									: t('admin.users.roleUser')}
							</span>

							<Button type="submit" variant="primary" size="sm" disabled={isUpdatingProfile}>
								{isUpdatingProfile ? t('common.saving') : t('settings.saveProfile')}
							</Button>
						</div>
					</form>

					<!-- Kolom Alamat Email & Aksi Ubah Email -->
					<div class="space-y-4">
						<div>
							<div class="pb-1">
								<label
									for="profile-email"
									class="text-xs font-semibold text-obsidian dark:text-paper"
								>
									{t('auth.login.emailLabel')}
								</label>
							</div>
							<div class="flex gap-2">
								<div class="flex-1">
									<Input id="profile-email" value={userEmail} disabled />
								</div>
								{#if !changeEmailOpen}
									<Button
										type="button"
										variant="secondary"
										size="md"
										data-testid="btn-action-change-email"
										onclick={openChangeEmailForm}
									>
										{t('settings.changeEmailButton')}
									</Button>
								{/if}
							</div>
						</div>

						<div class="flex items-center gap-2 text-xs">
							<span
								class="rounded-full px-2 py-0.5 font-semibold {isEmailVerified
									? 'bg-linen-mist text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage'
									: 'bg-alarm-red/10 text-alarm-red'}"
							>
								{isEmailVerified ? t('dashboard.emailVerified') : t('dashboard.emailUnverified')}
							</span>
						</div>
					</div>
				</div>

				<!-- Notifikasi Sukses Ganti Email -->
				{#if changeEmailSuccess}
					<div
						class="rounded-lg border border-lime-voltage/40 bg-linen-mist/60 p-3 text-xs font-semibold text-forest-ink dark:bg-spruce/30 dark:text-lime-voltage"
						data-testid="change-email-success-msg"
					>
						{changeEmailSuccess}
					</div>
				{/if}

				<!-- Form Panel Ubah Email -->
				{#if changeEmailOpen}
					<div
						class="space-y-4 rounded-xl border border-fog bg-fog/40 p-4 dark:border-dark-border dark:bg-dark-card/80"
						data-testid="change-email-panel"
					>
						<div
							class="flex items-center justify-between border-b border-fog pb-2 dark:border-dark-border"
						>
							<div>
								<h3 class="text-sm font-bold text-obsidian dark:text-paper">
									{t('settings.changeEmailTitle')}
								</h3>
								<p class="text-xs text-slate dark:text-pebble">
									{t('settings.changeEmailDesc')}
								</p>
							</div>
							<button
								type="button"
								class="text-xs font-semibold text-slate hover:text-obsidian dark:text-pebble dark:hover:text-paper"
								onclick={resetChangeEmailForm}
							>
								{t('common.cancel')}
							</button>
						</div>

						{#if changeEmailError}
							<div
								class="rounded-lg border border-alarm-red/30 bg-alarm-red/10 p-3 text-xs font-semibold text-alarm-red"
								data-testid="change-email-error-msg"
							>
								{changeEmailError}
							</div>
						{/if}

						{#if changeEmailStep === 'request'}
							<form onsubmit={handleRequestEmailChange} class="space-y-3">
								<Input
									id="change-email-password"
									label={t('settings.currentPasswordLabel')}
									type="password"
									autocomplete="current-password"
									placeholder="••••••••"
									required
									bind:value={changeEmailCurrentPassword}
									disabled={isRequestingOtp}
								/>
								<Input
									id="change-email-new"
									label={t('settings.newEmailLabel')}
									type="email"
									autocomplete="email"
									placeholder={t('settings.newEmailPlaceholder')}
									required
									bind:value={changeEmailNewEmail}
									disabled={isRequestingOtp}
								/>
								<div class="flex items-center gap-2 pt-2">
									<Button
										type="submit"
										variant="primary"
										size="sm"
										disabled={isRequestingOtp}
										data-testid="btn-request-change-email-otp"
									>
										{isRequestingOtp ? t('settings.sendingOtp') : t('settings.requestOtpButton')}
									</Button>
									<Button
										type="button"
										variant="secondary"
										size="sm"
										onclick={resetChangeEmailForm}
										disabled={isRequestingOtp}
									>
										{t('settings.cancelChangeEmail')}
									</Button>
								</div>
							</form>
						{:else if changeEmailStep === 'verify'}
							<form onsubmit={handleVerifyChangeEmail} class="space-y-3">
								<div
									class="rounded-lg border border-spruce/30 bg-linen-mist/50 p-3 text-xs text-forest-ink dark:bg-spruce/20 dark:text-lime-voltage"
								>
									{t('settings.otpSentNotice', { email: changeEmailNewEmail })}
								</div>
								<Input
									id="change-email-otp"
									label={t('settings.otpLabel')}
									type="text"
									inputmode="numeric"
									autocomplete="one-time-code"
									maxlength={6}
									placeholder={t('settings.otpPlaceholder')}
									required
									bind:value={changeEmailOtp}
									disabled={isSubmittingOtp}
								/>
								<div class="flex flex-wrap items-center gap-3 pt-2">
									<Button
										type="submit"
										variant="primary"
										size="sm"
										disabled={isSubmittingOtp}
										data-testid="btn-submit-change-email-otp"
									>
										{isSubmittingOtp
											? t('settings.verifyingChangeEmail')
											: t('settings.verifyChangeEmailButton')}
									</Button>
									<Button
										type="button"
										variant="secondary"
										size="sm"
										disabled={resendCooldown > 0 || isRequestingOtp}
										onclick={handleResendEmailOtp}
										data-testid="btn-resend-change-email-otp"
									>
										{resendCooldown > 0
											? t('settings.resendCooldown', { seconds: resendCooldown })
											: t('settings.resendOtpButton')}
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onclick={resetChangeEmailForm}
										disabled={isSubmittingOtp}
									>
										{t('settings.cancelChangeEmail')}
									</Button>
								</div>
							</form>
						{/if}
					</div>
				{/if}
			</div>
		</Card>

		<!-- SECTION 2: KEAMANAN & KATA SANDI -->
		<Card variant="default" padding="lg">
			<h2 class="text-lg font-bold text-obsidian dark:text-paper">
				{t('settings.securitySection')}
			</h2>
			<p class="mt-1 text-xs text-slate dark:text-pebble">
				{t('settings.subtitle')}
			</p>

			<div class="mt-6 grid gap-8 lg:grid-cols-2">
				<!-- GANTI PASSWORD -->
				<div
					class="border-b border-fog pb-6 lg:border-r lg:border-b-0 lg:pr-6 dark:border-dark-border"
				>
					<h3 class="text-sm font-bold text-obsidian dark:text-paper">
						{t('settings.changePassword')}
					</h3>

					{#if passwordSuccess}
						<div
							class="mt-3 rounded-lg border border-lime-voltage/40 bg-linen-mist/60 p-3 text-xs font-semibold text-forest-ink dark:bg-spruce/30 dark:text-lime-voltage"
						>
							{passwordSuccess}
						</div>
					{/if}

					{#if passwordError}
						<div
							class="mt-3 rounded-lg border border-alarm-red/30 bg-alarm-red/10 p-3 text-xs font-semibold text-alarm-red"
						>
							{passwordError}
						</div>
					{/if}

					<form onsubmit={handleChangePassword} class="mt-4 space-y-3">
						<input
							type="text"
							name="username"
							value={userEmail}
							autocomplete="username"
							class="hidden"
							tabindex="-1"
							aria-hidden="true"
							readonly
						/>
						<Input
							id="current-password"
							label={t('settings.currentPasswordLabel')}
							type="password"
							autocomplete="current-password"
							placeholder="••••••••"
							required
							bind:value={currentPassword}
							disabled={isChangingPassword}
						/>
						<Input
							id="new-password"
							label={t('settings.newPasswordLabel')}
							type="password"
							autocomplete="new-password"
							placeholder={t('settings.passwordPlaceholderMin')}
							required
							bind:value={newPassword}
							disabled={isChangingPassword}
						/>
						<Input
							id="confirm-password"
							label={t('settings.confirmPasswordLabel')}
							type="password"
							autocomplete="new-password"
							placeholder={t('settings.confirmPasswordPlaceholder')}
							required
							bind:value={confirmPassword}
							disabled={isChangingPassword}
						/>

						<div class="pt-2">
							<Button type="submit" variant="secondary" size="sm" disabled={isChangingPassword}>
								{isChangingPassword ? t('common.updating') : t('settings.savePassword')}
							</Button>
						</div>
					</form>
				</div>

				<!-- VERIFIKASI DUA LANGKAH (2FA) -->
				<div>
					<div class="flex items-center justify-between">
						<h3 class="text-sm font-bold text-obsidian dark:text-paper">
							{t('settings.twoFactorTitle')}
						</h3>
						<span
							class="rounded-full px-2.5 py-0.5 text-xs font-semibold {twoFactorEnabled
								? 'bg-linen-mist text-forest-ink dark:bg-spruce dark:text-lime-voltage'
								: 'bg-fog text-slate dark:bg-dark-border dark:text-pebble'}"
						>
							{twoFactorEnabled
								? t('settings.twoFactorEnabledBadge')
								: t('settings.twoFactorDisabledBadge')}
						</span>
					</div>

					<p class="mt-2 text-xs text-slate dark:text-linen-mist/80">
						{t('settings.twoFactorDesc')}
					</p>

					{#if twoFactorSuccess}
						<div
							class="mt-3 rounded-lg border border-lime-voltage/40 bg-linen-mist/60 p-3 text-xs font-semibold text-forest-ink dark:bg-spruce/30 dark:text-lime-voltage"
						>
							{twoFactorSuccess}
						</div>
					{/if}

					{#if twoFactorError}
						<div
							class="mt-3 rounded-lg border border-alarm-red/30 bg-alarm-red/10 p-3 text-xs font-semibold text-alarm-red"
						>
							{twoFactorError}
						</div>
					{/if}

					<div class="mt-4 space-y-4">
						{#if !twoFactorEnabled}
							{#if twoFactorAction !== 'enable'}
								<Button
									variant="primary"
									size="sm"
									onclick={() => {
										twoFactorAction = 'enable';
										twoFactorPassword = '';
										twoFactorError = '';
									}}
								>
									{t('settings.enableTwoFactor')}
								</Button>
							{:else}
								<form
									onsubmit={handleEnable2FA}
									class="space-y-3 rounded-lg border border-fog bg-fog/60 p-4 dark:border-dark-border dark:bg-dark-card"
								>
									<p class="text-xs font-semibold text-forest-ink dark:text-lime-voltage">
										{t('settings.enterPasswordFor2FA')}
									</p>
									<Input
										id="enable-2fa-pwd"
										label={t('auth.login.passwordLabel')}
										type="password"
										autocomplete="current-password"
										placeholder={t('settings.accountPasswordPlaceholder')}
										required
										bind:value={twoFactorPassword}
										disabled={twoFactorLoading}
									/>
									<div class="flex items-center gap-2 pt-1">
										<Button type="submit" variant="primary" size="sm" disabled={twoFactorLoading}>
											{twoFactorLoading ? t('common.processing') : t('common.confirm')}
										</Button>
										<Button
											type="button"
											variant="secondary"
											size="sm"
											onclick={resetTwoFactorForm}
											disabled={twoFactorLoading}
										>
											{t('common.cancel')}
										</Button>
									</div>
								</form>
							{/if}
						{:else}
							<div class="flex flex-wrap items-center gap-2">
								{#if twoFactorAction === 'none'}
									<Button
										variant="secondary"
										size="sm"
										onclick={() => {
											twoFactorAction = 'disable';
											twoFactorPassword = '';
											twoFactorError = '';
										}}
									>
										{t('settings.disableTwoFactor')}
									</Button>
									<Button
										variant="secondary"
										size="sm"
										onclick={() => {
											twoFactorAction = 'backupCodes';
											twoFactorPassword = '';
											twoFactorError = '';
										}}
									>
										{t('settings.generateBackupCodes')}
									</Button>
								{/if}
							</div>

							{#if twoFactorAction === 'disable'}
								<form
									onsubmit={handleDisable2FA}
									class="space-y-3 rounded-lg border border-alarm-red/30 bg-paper p-4 dark:border-alarm-red/40 dark:bg-dark-surface"
								>
									<p class="text-xs font-semibold text-alarm-red">
										{t('settings.disableTwoFactor')}
									</p>
									<Input
										id="disable-2fa-pwd"
										label={t('auth.login.passwordLabel')}
										type="password"
										autocomplete="current-password"
										placeholder={t('settings.accountPasswordPlaceholder')}
										required
										bind:value={twoFactorPassword}
										disabled={twoFactorLoading}
									/>
									<div class="flex items-center gap-2 pt-1">
										<Button type="submit" variant="dark" size="sm" disabled={twoFactorLoading}>
											{twoFactorLoading ? t('common.processing') : t('settings.disableTwoFactor')}
										</Button>
										<Button
											type="button"
											variant="secondary"
											size="sm"
											onclick={resetTwoFactorForm}
											disabled={twoFactorLoading}
										>
											{t('common.cancel')}
										</Button>
									</div>
								</form>
							{/if}

							{#if twoFactorAction === 'backupCodes'}
								<form
									onsubmit={handleGenerateBackupCodes}
									class="space-y-3 rounded-lg border border-fog bg-fog/60 p-4 dark:border-dark-border dark:bg-dark-card"
								>
									<p class="text-xs font-semibold text-forest-ink dark:text-lime-voltage">
										{t('settings.generateBackupCodes')}
									</p>
									<Input
										id="gen-codes-pwd"
										label={t('auth.login.passwordLabel')}
										type="password"
										autocomplete="current-password"
										placeholder={t('settings.accountPasswordPlaceholder')}
										required
										bind:value={twoFactorPassword}
										disabled={twoFactorLoading}
									/>
									<div class="flex items-center gap-2 pt-1">
										<Button type="submit" variant="primary" size="sm" disabled={twoFactorLoading}>
											{twoFactorLoading
												? t('common.processing')
												: t('settings.generateBackupCodes')}
										</Button>
										<Button
											type="button"
											variant="secondary"
											size="sm"
											onclick={resetTwoFactorForm}
											disabled={twoFactorLoading}
										>
											{t('common.cancel')}
										</Button>
									</div>
								</form>
							{/if}
						{/if}

						<!-- TAMPILAN KODE CADANGAN -->
						{#if backupCodes.length > 0}
							<div
								class="mt-4 rounded-lg border border-lime-voltage/40 bg-linen-mist/50 p-4 dark:border-lime-voltage/30 dark:bg-spruce/30"
							>
								<div class="flex items-center justify-between">
									<h5 class="text-xs font-bold text-forest-ink dark:text-lime-voltage">
										{t('settings.yourBackupCodes')}
									</h5>
									<button
										type="button"
										onclick={copyBackupCodes}
										class="cursor-pointer text-xs font-bold text-forest-ink hover:underline dark:text-lime-voltage"
									>
										{codesCopied ? t('settings.codesCopied') : t('settings.copyCodes')}
									</button>
								</div>
								<p class="mt-1 text-[11px] text-slate dark:text-pebble">
									{t('settings.backupCodesWarning')}
								</p>
								<div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
									{#each backupCodes as code (code)}
										<div
											class="rounded-lg border border-fog bg-paper px-2 py-1 text-center font-mono text-xs font-bold text-obsidian dark:border-dark-border dark:bg-dark-surface dark:text-paper"
										>
											{code}
										</div>
									{/each}
								</div>
							</div>
						{/if}
					</div>
				</div>
			</div>
		</Card>

		<!-- SECTION 3: PREFERENSI KEUANGAN (TANGGAL GAJIAN) & APLIKASI -->
		<Card variant="default" padding="lg">
			<h2 class="text-lg font-bold text-obsidian dark:text-paper">
				{t('settings.preferencesSection')}
			</h2>
			<p class="mt-1 text-xs text-slate dark:text-pebble">
				{t('settings.subtitle')}
			</p>

			{#if savedTransition?.isOneTimeOverride && data.activePeriod?.nextPayDateOverride}
				<div
					data-testid="settings-payday-override-panel"
					class="mt-6 rounded-lg border border-forest-ink/25 bg-linen-mist/40 p-4 dark:border-lime-voltage/35 dark:bg-spruce/30"
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div>
							<h3 class="text-sm font-bold text-forest-ink dark:text-lime-voltage">
								{t('settings.payDayOverrideBadge')}
							</h3>
							<p class="mt-1 text-xs leading-relaxed text-forest-ink/90 dark:text-linen-mist">
								{t('settings.payDayOverrideNotice', {
									date: formatDate(data.activePeriod.nextPayDateOverride, getLocale()),
									end: formatDate(savedTransition.effectiveEndDate, getLocale()),
									routineDay: data.settings.payDay
								})}
							</p>
						</div>
						<span
							class="shrink-0 rounded-full bg-forest-ink px-2.5 py-0.5 text-xs font-semibold text-paper dark:bg-lime-voltage dark:text-forest-ink"
						>
							{formatDate(data.activePeriod.nextPayDateOverride, getLocale())}
						</span>
					</div>

					{#if data.overrideEditBounds}
						<form
							method="POST"
							action="?/updatePayDateOverride"
							use:enhance={() => {
								return async ({ result, update }) => {
									await update({ reset: false });
									if (result.type === 'success') {
										overrideDateInput = data.activePeriod?.nextPayDateOverride ?? '';
										notifySuccess(
											t('notifications.toast.settingsSavedTitle'),
											((result.data as Record<string, unknown> | undefined)?.settingsMessage as
												string | undefined) ?? t('settings.payDayOverrideSaved')
										);
									}
								};
							}}
							class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
						>
							<div class="flex-1 sm:max-w-xs">
								<label
									for="settings-payday-override"
									class="block text-xs font-semibold text-forest-ink dark:text-linen-mist"
								>
									{t('settings.payDayOverrideLabel')}
								</label>
								<input
									id="settings-payday-override"
									name="newPayDate"
									type="date"
									min={data.overrideEditBounds.minDate}
									max={data.overrideEditBounds.maxDate}
									bind:value={overrideDateInput}
									required
									class="mt-1 w-full rounded-[10px] border border-pebble bg-paper px-3 py-2 text-xs text-obsidian tabular-nums focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper dark:focus:border-lime-voltage"
								/>
								<p class="mt-1 text-[11px] text-slate dark:text-pebble">
									{t('settings.payDayOverrideHelp', {
										min: formatDate(data.overrideEditBounds.minDate, getLocale()),
										max: formatDate(data.overrideEditBounds.maxDate, getLocale())
									})}
								</p>
							</div>
							<div class="flex flex-wrap items-center gap-2">
								<Button type="submit" name="intent" value="update" variant="primary" size="sm">
									{t('settings.payDayOverrideSave')}
								</Button>
								{#if data.overrideEditBounds.canRevert}
									<Button
										type="submit"
										name="intent"
										value="revert"
										variant="secondary"
										size="sm"
										formnovalidate
										data-testid="btn-revert-payday-override"
									>
										{t('settings.payDayOverrideRevert', {
											date: formatDate(data.overrideEditBounds.baseUpcomingPayDate, getLocale())
										})}
									</Button>
								{/if}
							</div>
						</form>
					{/if}
				</div>
			{/if}

			<form
				method="POST"
				action="?/updateSettings"
				use:enhance={() => {
					return async ({ result, update }) => {
						await update({ reset: false });
						if (result.type === 'success') {
							newPayDay = data.settings.payDay;
							overrideDateInput = data.activePeriod?.nextPayDateOverride ?? '';
							notifySuccess(
								t('notifications.toast.settingsSavedTitle'),
								t('notifications.toast.settingsSavedDesc')
							);
						}
					};
				}}
				class="mt-6 space-y-6"
			>
				<!-- TANGGAL GAJIAN -->
				<div
					class="rounded-lg border border-fog bg-fog/50 p-4 dark:border-dark-border dark:bg-dark-card"
				>
					{#if isNoIncome}
						<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
							<div class="space-y-1">
								<div class="flex items-center gap-2">
									<HugeiconsIcon
										icon={Calendar01Icon}
										size={18}
										class="text-forest-ink dark:text-lime-voltage"
									/>
									<h3 class="text-sm font-bold text-obsidian dark:text-paper">
										{t('settings.noIncomePayDayTitle')}
									</h3>
								</div>
								<p class="text-xs leading-relaxed text-slate dark:text-pebble">
									{t('settings.noIncomePayDayDesc')}
								</p>
								<a
									href={resolve('/(app)/incomes')}
									class="inline-block pt-1 text-xs font-bold text-forest-ink underline underline-offset-4 hover:opacity-80 dark:text-lime-voltage"
								>
									{t('settings.noIncomePayDayCta')}
								</a>
							</div>
							<span
								data-testid="settings-no-income-badge"
								class="shrink-0 self-start rounded-full bg-linen-mist px-2.5 py-0.5 text-xs font-semibold text-forest-ink dark:bg-spruce dark:text-lime-voltage"
							>
								{t('incomeMode.resetDayOneBadge')}
							</span>
						</div>
					{:else}
						<div class="flex items-start justify-between gap-4">
							<div>
								<div class="flex items-center gap-2">
									<HugeiconsIcon
										icon={Calendar01Icon}
										size={18}
										class="text-forest-ink dark:text-lime-voltage"
									/>
									<h3 class="text-sm font-bold text-obsidian dark:text-paper">
										{t('settings.payDayLabel')}
									</h3>
								</div>
								<p class="mt-1 text-xs text-slate dark:text-pebble">
									{t('settings.payDayHint', {
										start: data.activePeriod
											? formatDate(data.activePeriod.startDate, getLocale())
											: '-',
										end: data.activePeriod
											? formatDate(data.activePeriod.endDate, getLocale())
											: '-',
										day: activePayDay
									})}
								</p>
							</div>

							<span
								class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold {canChangePayDay
									? savedTransition?.hasScheduledPayDayChange
										? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
										: 'bg-linen-mist text-forest-ink dark:bg-spruce dark:text-lime-voltage'
									: 'bg-alarm-red/10 text-alarm-red'}"
							>
								{#if isInTransitionLock}
									{t('settings.payDayTransitionLocked')}
								{:else if !canChangePayDay}
									{t('settings.payDayLocked')}
								{:else if savedTransition?.hasScheduledPayDayChange}
									{t('settings.payDayPendingBadge', { day: data.settings.payDay })}
								{:else}
									{t('settings.payDayEditable')}
								{/if}
							</span>
						</div>

						{#if savedTransition?.hasScheduledPayDayChange && !savedTransition?.isOneTimeOverride}
							<div
								data-testid="payday-pending-notice"
								class="mt-3 rounded-lg border border-amber-300/70 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100"
							>
								{#if savedTransition.isExtended}
									{t('settings.payDayTransitionActiveNotice', {
										newDay: data.settings.payDay,
										end: formatDate(savedTransition.effectiveEndDate, getLocale()),
										nextStart: formatDate(savedTransition.nextPeriodStartDate, getLocale())
									})}
								{:else}
									{t('settings.payDayPendingNotice', {
										activeDay: activePayDay,
										newDay: data.settings.payDay,
										end: formatDate(savedTransition.effectiveEndDate, getLocale()),
										nextStart: formatDate(savedTransition.nextPeriodStartDate, getLocale())
									})}
								{/if}
							</div>
						{/if}

						<div class="mt-4 max-w-xs">
							<Input
								id="settings-pay-day"
								name="payDay"
								type="number"
								min="1"
								max="31"
								label={t('settings.payDayLabel')}
								bind:value={newPayDay}
								disabled={!canChangePayDay}
							/>
						</div>

						{#if livePayDayPreview}
							<p
								data-testid="payday-live-preview"
								class="mt-2 rounded-lg border border-forest-ink/20 bg-linen-mist/60 px-3 py-2 text-xs text-forest-ink dark:border-lime-voltage/30 dark:bg-spruce/60 dark:text-lime-voltage"
							>
								{#if livePayDayPreview.hasScheduledPayDayChange}
									{t('settings.payDayLivePreview', {
										day: Number(newPayDay),
										end: formatDate(livePayDayPreview.effectiveEndDate, getLocale()),
										nextStart: formatDate(livePayDayPreview.nextPeriodStartDate, getLocale())
									})}
								{:else}
									{t('settings.payDayLivePreviewRevert', {
										day: activePayDay,
										end: formatDate(livePayDayPreview.effectiveEndDate, getLocale()),
										nextStart: formatDate(livePayDayPreview.nextPeriodStartDate, getLocale())
									})}
								{/if}
							</p>
						{/if}

						{#if isInTransitionLock}
							<div class="mt-3 flex items-center gap-2 text-xs font-medium text-alarm-red">
								<HugeiconsIcon icon={Alert02Icon} size={14} class="shrink-0" />
								<span>
									{t('settings.payDayTransitionLockedHelp', {
										nextStart: savedTransition
											? formatDate(savedTransition.nextPeriodStartDate, getLocale())
											: '-'
									})}
								</span>
							</div>
						{:else if !canChangePayDay}
							<div class="mt-3 flex items-center gap-2 text-xs font-medium text-alarm-red">
								<HugeiconsIcon icon={Alert02Icon} size={14} class="shrink-0" />
								<span>
									{t('settings.payDayLockedHelp')}
								</span>
							</div>
						{:else}
							<p class="mt-2 text-[11px] text-slate dark:text-pebble">
								{t('settings.payDayHelp')}
							</p>
						{/if}
					{/if}
				</div>

				<!-- BAHASA & TEMA -->
				<div class="grid gap-6 sm:grid-cols-2">
					<!-- BAHASA -->
					<div>
						<label
							for="settings-language"
							class="block text-sm font-medium text-charcoal dark:text-linen-mist"
						>
							{t('settings.languageLabel')}
						</label>
						<select
							id="settings-language"
							name="language"
							bind:value={selectedLanguage}
							onchange={onLanguageChange}
							class="mt-1.5 w-full rounded-lg border border-pebble bg-paper px-4 py-2.5 text-sm text-obsidian transition focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper"
						>
							<option value="id">Bahasa Indonesia (ID)</option>
							<option value="en">English (EN)</option>
						</select>
						<p class="mt-1 text-xs text-slate dark:text-pebble">
							{t('settings.languageSyncHelp')}
						</p>
					</div>

					<!-- TEMA -->
					<div>
						<label
							for="settings-theme"
							class="block text-sm font-medium text-charcoal dark:text-linen-mist"
						>
							{t('settings.themeLabel')}
						</label>
						<select
							id="settings-theme"
							name="theme"
							bind:value={selectedTheme}
							onchange={onThemeChange}
							class="mt-1.5 w-full rounded-lg border border-pebble bg-paper px-4 py-2.5 text-sm text-obsidian transition focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper"
						>
							<option value="light">{t('settings.lightTheme')}</option>
							<option value="dark">{t('settings.darkTheme')}</option>
						</select>
						<p class="mt-1 text-xs text-slate dark:text-pebble">
							{t('settings.themeSyncHelp')}
						</p>
					</div>
				</div>

				<div class="flex justify-end pt-2">
					<Button type="submit" variant="primary" size="sm">{t('settings.savePreferences')}</Button>
				</div>
			</form>
		</Card>

		{#if data.profile.role !== 'admin'}
			<!-- SECTION 3B: NOTIFIKASI & PENGINGAT -->
			<NotificationSettingsSection
				initialPreferences={data.notificationPreferences}
				initialSubscriptions={data.pushSubscriptions}
				vapidPublicKey={data.vapidPublicKey}
				incomeMode={data.activePeriod?.incomeMode ?? data.settings.incomeMode}
			/>
		{/if}

		<!-- SECTION 4: EKSPOR DATA -->
		<Card variant="default" padding="lg">
			<h2 class="text-lg font-bold text-obsidian dark:text-paper">
				{t('settings.exportSection')}
			</h2>
			<p class="mt-1 text-xs text-slate dark:text-pebble">
				{t('settings.exportDesc')}
			</p>

			<div class="mt-6 grid gap-6 sm:grid-cols-2">
				<!-- EKSPOR CSV -->
				<div
					class="flex flex-col justify-between rounded-lg border border-fog bg-fog/50 p-5 dark:border-dark-border dark:bg-dark-card"
				>
					<div>
						<div class="flex items-center gap-2">
							<HugeiconsIcon
								icon={Download01Icon}
								size={18}
								class="text-forest-ink dark:text-lime-voltage"
							/>
							<h3 class="text-sm font-bold text-obsidian dark:text-paper">
								{t('settings.exportCsvButton')}
							</h3>
						</div>
						<p class="mt-2 text-xs text-slate dark:text-linen-mist/80">
							{t('settings.exportCsvDesc')}
						</p>
					</div>

					<div class="pt-4">
						<a
							href="{resolve('/api/export/csv')}?lang={getLocale()}"
							download
							onclick={() =>
								notifySuccess(
									t('notifications.toast.exportStartedTitle'),
									t('notifications.toast.exportCsvStartedDesc')
								)}
							class="inline-block"
						>
							<Button variant="secondary" size="sm">{t('settings.exportCsvButton')}</Button>
						</a>
					</div>
				</div>

				<!-- EKSPOR PDF -->
				<div
					class="flex flex-col justify-between rounded-lg border border-fog bg-fog/50 p-5 dark:border-dark-border dark:bg-dark-card"
				>
					<div>
						<div class="flex items-center gap-2">
							<HugeiconsIcon
								icon={Download01Icon}
								size={18}
								class="text-forest-ink dark:text-lime-voltage"
							/>
							<h3 class="text-sm font-bold text-obsidian dark:text-paper">
								{t('settings.exportPdfButton')}
							</h3>
						</div>
						<p class="mt-2 text-xs text-slate dark:text-linen-mist/80">
							{t('settings.exportPdfDesc')}
						</p>

						<div class="mt-3">
							<label
								for="select-pdf-period"
								class="block text-xs font-semibold text-charcoal dark:text-pebble"
							>
								{t('settings.selectPeriodForPdf')}
							</label>
							<select
								id="select-pdf-period"
								bind:value={selectedPdfPeriodId}
								class="mt-1 w-full rounded-lg border border-pebble bg-paper px-3 py-2 text-xs text-obsidian transition focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper"
							>
								{#each data.periods as p (p.id)}
									<option value={p.id}>
										{formatDate(p.startDate, getLocale())}
										{t('common.to')}
										{formatDate(p.endDate, getLocale())} ({p.status === 'active'
											? t('history.periodActive')
											: t('history.periodCompleted')})
									</option>
								{/each}
							</select>
						</div>
					</div>

					<div class="pt-4">
						{#if selectedPdfPeriodId}
							<a
								href="{resolve(
									'/api/export/pdf'
								)}?periodId={selectedPdfPeriodId}&lang={getLocale()}"
								download
								onclick={() =>
									notifySuccess(
										t('notifications.toast.exportStartedTitle'),
										t('notifications.toast.exportPdfStartedDesc')
									)}
								class="inline-block"
							>
								<Button variant="primary" size="sm">{t('settings.exportPdfButton')}</Button>
							</a>
						{:else}
							<Button variant="primary" size="sm" disabled>{t('history.selectPeriod')}</Button>
						{/if}
					</div>
				</div>
			</div>
		</Card>

		<!-- SECTION 5: TENTANG & DUKUNGAN PENGEMBANG -->
		<Card variant="default" padding="lg">
			<div class="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
				<img
					src={asset('mascot/mascot-coffee.webp')}
					alt={t('support.mascotAlt')}
					width="72"
					height="66"
					class="h-16 w-18 shrink-0 object-contain drop-shadow-sm"
				/>
				<div class="min-w-0 flex-1">
					<h2 class="text-base font-bold text-obsidian dark:text-paper">
						{t('support.settingsCardTitle')}
					</h2>
					<p class="mt-1 text-xs leading-relaxed text-slate dark:text-linen-mist/80">
						{t('support.settingsCardDesc')}
					</p>
					<div class="mt-4">
						<button
							type="button"
							onclick={() => (isDonationModalOpen = true)}
							class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-ink px-5 py-2 text-xs font-bold text-paper shadow-xs transition hover:bg-spruce focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none active:scale-95 dark:bg-lime-voltage dark:text-forest-ink dark:hover:brightness-95 dark:focus-visible:ring-lime-voltage"
						>
							<HugeiconsIcon icon={Coffee01Icon} size={16} />
							<span>{t('support.settingsBtn')}</span>
						</button>
					</div>
				</div>
			</div>
		</Card>

		<DonationModal bind:isOpen={isDonationModalOpen} />

		<!-- SECTION 6: ULASAN & UMPAN BALIK -->
		<Card variant="default" padding="lg">
			<div class="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
				<div
					class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-linen-mist text-forest-ink dark:bg-dark-card dark:text-lime-voltage"
				>
					<HugeiconsIcon icon={Comment01Icon} size={28} />
				</div>
				<div class="min-w-0 flex-1">
					<h2 class="text-base font-bold text-obsidian dark:text-paper">
						{t('settings.feedbackTitle')}
					</h2>
					<p class="mt-1 text-xs leading-relaxed text-slate dark:text-linen-mist/80">
						{t('settings.feedbackDesc')}
					</p>
					<div class="mt-4">
						<button
							type="button"
							onclick={() => (isFeedbackModalOpen = true)}
							class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-ink px-5 py-2 text-xs font-bold text-paper shadow-xs transition hover:bg-spruce focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none active:scale-95 dark:bg-lime-voltage dark:text-forest-ink dark:hover:brightness-95 dark:focus-visible:ring-lime-voltage"
						>
							<HugeiconsIcon icon={Comment01Icon} size={16} />
							<span>{t('settings.feedbackButton')}</span>
						</button>
					</div>
				</div>
			</div>
		</Card>

		<ReviewFeedbackModal bind:isOpen={isFeedbackModalOpen} />

		<!-- SECTION 7: ZONA BAHAYA (HAPUS AKUN) -->
		<div
			class="rounded-lg border border-alarm-red/40 bg-alarm-red/5 p-6 dark:border-alarm-red/30 dark:bg-alarm-red/10"
		>
			<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div>
					<h2 class="text-base font-bold text-alarm-red">{t('settings.deleteAccountSection')}</h2>
					<p class="mt-1 text-xs text-slate dark:text-linen-mist/80">
						{t('settings.deleteDesc')}
					</p>
				</div>

				<div>
					<button
						type="button"
						onclick={() => {
							showDeleteModal = true;
							deleteConfirmText = '';
						}}
						class="cursor-pointer rounded-full bg-alarm-red px-5 py-2 text-xs font-bold text-paper transition hover:bg-alarm-red/90 active:scale-95"
					>
						{t('settings.deleteButton')}
					</button>
				</div>
			</div>
		</div>
	</div>
</main>

<!-- MODAL DIALOG KONFIRMASI HAPUS AKUN -->
{#if showDeleteModal}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/60 p-4 backdrop-blur-xs"
		role="dialog"
		aria-modal="true"
		aria-labelledby="delete-modal-title"
	>
		<div
			class="w-full max-w-md rounded-2xl border border-alarm-red/40 bg-paper p-6 shadow-2xl dark:border-alarm-red/40 dark:bg-dark-surface"
		>
			<div class="flex items-center gap-3 text-alarm-red">
				<HugeiconsIcon icon={Alert02Icon} size={24} />
				<h3 id="delete-modal-title" class="text-base font-bold text-alarm-red">
					{t('settings.deleteModalTitle')}
				</h3>
			</div>

			<p class="mt-3 text-xs leading-relaxed text-charcoal dark:text-linen-mist/80">
				{t('settings.deleteModalWarning')}
			</p>

			{#if form?.deleteError}
				<div
					role="alert"
					class="mt-3 rounded-lg border border-alarm-red/30 bg-alarm-red/10 p-3 text-xs font-medium text-alarm-red dark:bg-alarm-red/20"
				>
					{form.deleteError}
				</div>
			{/if}

			<form
				method="POST"
				action="?/deleteAccount"
				use:enhance={() => {
					isDeletingAccount = true;
					return async ({ update }) => {
						await update();
						isDeletingAccount = false;
					};
				}}
				class="mt-4 space-y-4"
			>
				<div>
					<label
						for="delete-confirm-input"
						class="block text-xs font-semibold text-charcoal dark:text-linen-mist"
					>
						{t('settings.deleteModalTypeConfirm')}
					</label>
					<input
						id="delete-confirm-input"
						name="confirmText"
						type="text"
						required
						placeholder={t('settings.deleteAccountConfirmPhrase')}
						bind:value={deleteConfirmText}
						disabled={isDeletingAccount}
						class="mt-1.5 w-full rounded-lg border border-pebble px-3 py-2 text-xs text-obsidian transition focus:border-alarm-red focus:ring-1 focus:ring-alarm-red focus:outline-none dark:border-dark-border dark:bg-dark-card dark:text-paper"
					/>
				</div>

				<div class="flex items-center justify-end gap-2 pt-2">
					<Button
						type="button"
						variant="secondary"
						size="sm"
						onclick={() => {
							showDeleteModal = false;
							deleteConfirmText = '';
						}}
						disabled={isDeletingAccount}
					>
						{t('common.cancel')}
					</Button>

					<button
						type="submit"
						disabled={(deleteConfirmText !== 'HAPUS AKUN SAYA' &&
							deleteConfirmText !== 'DELETE MY ACCOUNT') ||
							isDeletingAccount}
						class="cursor-pointer rounded-full bg-alarm-red px-5 py-1.5 text-xs font-bold text-paper transition hover:bg-alarm-red/90 disabled:cursor-not-allowed disabled:opacity-40"
					>
						{isDeletingAccount ? t('common.deleting') : t('settings.deleteModalConfirmButton')}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
