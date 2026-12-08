<script lang="ts">
	import { onMount } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import Input from '#lib/components/Input.svelte';
	import Card from '#lib/components/Card.svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import BrandLogo from '#lib/components/BrandLogo.svelte';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { authClient } from '#lib/auth-client.js';
	import {
		validateOTPInput,
		validateBackupCodeInput,
		formatAuthError
	} from '#lib/validation/auth.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	type VerificationMode = 'otp' | 'backup';

	let mode = $state<VerificationMode>('otp');
	let otpCode = $state('');
	let backupCode = $state('');
	let errorMessage = $state('');
	let successInfo = $state('');
	let hasSessionError = $state(false);
	let isLoading = $state(false);
	let isResending = $state(false);
	let resendCountdown = $state(0);

	let timer: ReturnType<typeof setInterval> | null = null;

	function startCountdown(seconds = 30) {
		resendCountdown = seconds;
		if (timer) clearInterval(timer);
		timer = setInterval(() => {
			resendCountdown -= 1;
			if (resendCountdown <= 0) {
				if (timer) clearInterval(timer);
				timer = null;
			}
		}, 1000);
	}

	async function sendInitialOtp() {
		try {
			const { error } = await authClient.twoFactor.sendOtp();
			if (error) {
				const errorLower = (error.message || '').toLowerCase();
				if (errorLower.includes('cookie') || errorLower.includes('session')) {
					hasSessionError = true;
					errorMessage = formatAuthError('invalid cookie', getLocale());
				} else {
					errorMessage = formatAuthError(error, getLocale());
				}
			} else {
				successInfo = t('auth.twoFactor.otpSent');
				startCountdown(30);
			}
		} catch (err: unknown) {
			errorMessage = formatAuthError(err instanceof Error ? err.message : null, getLocale());
		}
	}

	async function handleResendOtp() {
		if (resendCountdown > 0 || isResending) return;
		isResending = true;
		errorMessage = '';
		successInfo = '';

		try {
			const { error } = await authClient.twoFactor.sendOtp();
			if (error) {
				errorMessage = formatAuthError(error, getLocale());
			} else {
				successInfo = t('auth.twoFactor.newOtpSent');
				startCountdown(30);
			}
		} catch (err: unknown) {
			errorMessage = formatAuthError(err instanceof Error ? err.message : null, getLocale());
		} finally {
			isResending = false;
		}
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = '';
		successInfo = '';

		const isOtp = mode === 'otp';
		const input = isOtp ? otpCode.trim() : backupCode.trim();
		const validationError = isOtp
			? validateOTPInput(input, getLocale())
			: validateBackupCodeInput(input, getLocale());

		if (validationError) {
			errorMessage = validationError;
			return;
		}

		isLoading = true;
		try {
			const { data, error } = isOtp
				? await authClient.twoFactor.verifyOtp({ code: input })
				: await authClient.twoFactor.verifyBackupCode({ code: input });

			if (error) {
				errorMessage = formatAuthError(error, getLocale());
				isLoading = false;
				return;
			}

			if (data) {
				goto(resolve('/(app)/dashboard'));
			}
		} catch (err: unknown) {
			errorMessage = formatAuthError(err instanceof Error ? err.message : null, getLocale());
			isLoading = false;
		}
	}

	onMount(() => {
		sendInitialOtp();
		return () => {
			if (timer) clearInterval(timer);
		};
	});
</script>

<svelte:head>
	<title>{t('auth.twoFactor.otpTitle')} — Takerin</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div
	class="flex min-h-screen flex-col bg-paper font-sans text-charcoal transition-colors dark:bg-dark-surface dark:text-linen-mist"
>
	<header class="flex items-center justify-between px-6 py-6 sm:px-10">
		<BrandLogo href="/" size="md" />
		<ThemeToggle />
	</header>

	<main class="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
		<div class="w-full max-w-md">
			<Card variant="default" padding="lg">
				<div class="mb-6">
					<h1 class="text-2xl font-extrabold text-obsidian dark:text-paper">
						{mode === 'otp' ? t('auth.twoFactor.otpTitle') : t('auth.twoFactor.backupTitle')}
					</h1>
					<p class="mt-1 text-sm text-slate dark:text-linen-mist/80">
						{mode === 'otp' ? t('auth.twoFactor.otpDesc') : t('auth.twoFactor.backupDesc')}
					</p>
				</div>

				{#if errorMessage}
					<div
						role="alert"
						class="mb-6 rounded-lg border border-alarm-red/40 bg-linen-mist/30 p-3.5 text-sm font-medium text-alarm-red dark:border-alarm-red/50 dark:bg-spruce/20 dark:text-alarm-red"
					>
						{errorMessage}
					</div>
				{/if}

				{#if successInfo && !errorMessage}
					<div
						role="status"
						class="mb-6 rounded-lg border border-lime-voltage/40 bg-linen-mist p-3.5 text-sm font-medium text-forest-ink dark:bg-spruce/40 dark:text-linen-mist"
					>
						{successInfo}
					</div>
				{/if}

				{#if hasSessionError}
					<div class="pt-2">
						<a href={resolve('/auth/login')} class="block w-full">
							<Button variant="dark" size="md" class="w-full">
								{t('auth.twoFactor.backToLogin')}
							</Button>
						</a>
					</div>
				{:else}
					<form onsubmit={handleSubmit} class="space-y-4">
						{#if mode === 'otp'}
							<Input
								id="otp-code"
								label={t('auth.twoFactor.otpLabel')}
								type="text"
								placeholder={t('auth.twoFactor.otpPlaceholder')}
								autocomplete="one-time-code"
								maxlength={6}
								required
								bind:value={otpCode}
								disabled={isLoading}
							/>

							<div class="flex items-center justify-between pt-1">
								<button
									type="button"
									onclick={handleResendOtp}
									disabled={resendCountdown > 0 || isResending}
									class="cursor-pointer text-xs font-semibold text-forest-ink hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-lime-voltage"
								>
									{isResending
										? t('auth.twoFactor.resending')
										: resendCountdown > 0
											? t('auth.twoFactor.resendCountdown', { seconds: resendCountdown })
											: t('auth.twoFactor.resendButton')}
								</button>

								<button
									type="button"
									onclick={() => {
										mode = 'backup';
										errorMessage = '';
										successInfo = '';
									}}
									class="cursor-pointer text-xs font-semibold text-slate hover:underline dark:text-linen-mist/80"
								>
									{t('auth.twoFactor.useBackupCode')}
								</button>
							</div>
						{:else}
							<Input
								id="backup-code"
								label={t('auth.twoFactor.backupCodeLabel')}
								type="text"
								placeholder={t('auth.twoFactor.backupCodePlaceholder')}
								autocomplete="off"
								required
								bind:value={backupCode}
								disabled={isLoading}
							/>

							<div class="flex justify-end pt-1">
								<button
									type="button"
									onclick={() => {
										mode = 'otp';
										errorMessage = '';
										successInfo = '';
									}}
									class="cursor-pointer text-xs font-semibold text-forest-ink hover:underline dark:text-lime-voltage"
								>
									{t('auth.twoFactor.backToOtp')}
								</button>
							</div>
						{/if}

						<div class="pt-4">
							<Button type="submit" variant="dark" size="md" class="w-full" disabled={isLoading}>
								{isLoading
									? t('auth.twoFactor.submitting')
									: mode === 'otp'
										? t('auth.twoFactor.submitOtp')
										: t('auth.twoFactor.submitBackup')}
							</Button>
						</div>
					</form>
				{/if}

				<div
					class="mt-6 border-t border-fog pt-4 text-center text-sm text-slate dark:border-dark-border dark:text-pebble"
				>
					{t('auth.twoFactor.notYourAccount')}
					<a
						href={resolve('/auth/login')}
						class="font-semibold text-forest-ink hover:underline dark:text-lime-voltage"
					>
						{t('auth.twoFactor.backToLogin')}
					</a>
				</div>
			</Card>
		</div>
	</main>
</div>
