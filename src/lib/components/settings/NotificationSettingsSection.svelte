<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '#lib/components/Card.svelte';
	import Button from '#lib/components/Button.svelte';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { formatNotificationTime } from '#lib/notifications/format.js';
	import { notifyError, notifySuccess } from '#lib/notifications/toast.js';
	import {
		deleteRemotePushSubscription,
		detectPushCapabilities,
		getActiveBrowserSubscription,
		PushClientError,
		subscribeCurrentDevice,
		unsubscribeCurrentDevice,
		type PushCapabilities
	} from '#lib/pwa/notifications.js';
	import type {
		BudgetAlertThresholdOption,
		NotificationPreferenceDTO,
		PushSubscriptionItemDTO
	} from '#lib/notifications/types.js';
	import type { IncomeMode } from '#lib/validation/income-mode.js';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		AddSquareIcon,
		Alert02Icon,
		CheckmarkCircle02Icon,
		Clock01Icon,
		Delete02Icon,
		Globe02Icon,
		InformationCircleIcon,
		LaptopIcon,
		MailSend01Icon,
		Notification02Icon,
		NotificationOff01Icon,
		Share01Icon,
		SmartPhone01Icon
	} from '@hugeicons/core-free-icons';

	interface Props {
		initialPreferences: NotificationPreferenceDTO;
		initialSubscriptions: PushSubscriptionItemDTO[];
		vapidPublicKey: string | null;
		incomeMode?: IncomeMode;
	}

	let {
		initialPreferences,
		initialSubscriptions,
		vapidPublicKey,
		incomeMode = 'with_income'
	}: Props = $props();
	const isNoIncome = $derived(incomeMode === 'no_income');

	let serverPrefs = $state<NotificationPreferenceDTO | null>(null);
	let serverSubs = $state<PushSubscriptionItemDTO[] | null>(null);
	let draftPrefs = $state<Partial<NotificationPreferenceDTO>>({});

	const preferences = $derived({ ...(serverPrefs ?? initialPreferences), ...draftPrefs });
	const subscriptions = $derived(serverSubs ?? initialSubscriptions);

	function setDraftPref<K extends keyof NotificationPreferenceDTO>(
		key: K,
		value: NotificationPreferenceDTO[K]
	) {
		draftPrefs = { ...draftPrefs, [key]: value };
	}

	let capabilities = $state<PushCapabilities>({
		supported: true,
		isIOS: false,
		isStandalone: false,
		requiresIOSInstall: false,
		isBrave: false,
		permission: 'default'
	});
	let capabilitiesReady = $state(false);
	let activeEndpoint = $state<string | null>(null);
	let showBraveGuide = $state(false);
	let inlineError = $state('');

	let isSubscribing = $state(false);
	let isUnsubscribing = $state(false);
	let isTesting = $state(false);
	let isSavingPrefs = $state(false);
	let removingDeviceId = $state<string | null>(null);
	let detectedTimezone = $state<string | null>(null);

	const COMMON_TIMEZONES = [
		'Asia/Jakarta',
		'Asia/Makassar',
		'Asia/Jayapura',
		'Asia/Singapore',
		'Asia/Kuala_Lumpur',
		'Asia/Bangkok',
		'Asia/Tokyo',
		'Australia/Sydney',
		'Europe/London',
		'America/New_York',
		'UTC'
	];

	const timezoneOptions = $derived.by(() => {
		const list = [...COMMON_TIMEZONES];
		if (preferences.timezone && !list.includes(preferences.timezone)) {
			list.unshift(preferences.timezone);
		}
		if (detectedTimezone && !list.includes(detectedTimezone)) {
			list.unshift(detectedTimezone);
		}
		return list;
	});

	const isCurrentDeviceConnected = $derived(
		Boolean(activeEndpoint && subscriptions.some((s) => s.endpoint === activeEndpoint))
	);

	const reminderHours = Array.from({ length: 24 }, (_, h) => h);

	function formatHourLabel(hour: number): string {
		return `${String(hour).padStart(2, '0')}:00`;
	}

	function isMobileLabel(label: string): boolean {
		return /iPhone|iPad|Android/i.test(label);
	}

	const statusBadge = $derived.by(() => {
		if (!vapidPublicKey) {
			return {
				label: t('notifications.settings.statusServerUnconfigured'),
				classes: 'bg-fog text-charcoal dark:bg-dark-card dark:text-pebble'
			};
		}
		if (capabilitiesReady && capabilities.requiresIOSInstall) {
			return {
				label: t('notifications.settings.statusRequiresPwa'),
				classes: 'bg-signal-blue/15 text-signal-blue dark:bg-signal-blue/25 dark:text-linen-mist'
			};
		}
		if (capabilitiesReady && !capabilities.supported) {
			return {
				label: t('notifications.settings.statusUnsupported'),
				classes: 'bg-fog text-charcoal dark:bg-dark-card dark:text-pebble'
			};
		}
		if (capabilitiesReady && capabilities.permission === 'denied') {
			return {
				label: t('notifications.settings.statusBlocked'),
				classes: 'bg-alarm-red/10 text-alarm-red'
			};
		}
		if (isCurrentDeviceConnected) {
			return {
				label: t('notifications.settings.statusConnected'),
				classes: 'bg-linen-mist text-forest-ink dark:bg-spruce dark:text-lime-voltage'
			};
		}
		return {
			label: t('notifications.settings.statusDisconnected'),
			classes: 'bg-fog text-charcoal dark:bg-dark-card dark:text-pebble'
		};
	});

	onMount(async () => {
		try {
			detectedTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
		} catch {
			detectedTimezone = null;
		}

		const [caps, browserSub] = await Promise.all([
			detectPushCapabilities(),
			getActiveBrowserSubscription()
		]);
		capabilities = caps;
		activeEndpoint = browserSub?.endpoint ?? null;
		capabilitiesReady = true;
	});

	async function refreshServerState() {
		const res = await fetch('/api/notifications/preferences');
		if (!res.ok) return;
		const payload = (await res.json()) as {
			preferences: NotificationPreferenceDTO;
			subscriptions: PushSubscriptionItemDTO[];
		};
		serverPrefs = payload.preferences;
		serverSubs = payload.subscriptions;
	}

	async function handleEnableThisDevice() {
		if (!vapidPublicKey || isSubscribing) return;
		inlineError = '';
		showBraveGuide = false;
		isSubscribing = true;

		try {
			const res = await subscribeCurrentDevice(vapidPublicKey);
			activeEndpoint = res.subscription.endpoint;
			serverPrefs = res.preferences;
			const nextList = subscriptions.filter((s) => s.id !== res.subscription.id);
			serverSubs = [res.subscription, ...nextList];
			capabilities = await detectPushCapabilities();
			notifySuccess(
				t('notifications.toast.pushEnabledTitle'),
				t('notifications.toast.pushEnabledDesc')
			);
		} catch (err) {
			capabilities = await detectPushCapabilities();
			if (err instanceof PushClientError) {
				if (err.code === 'BRAVE_PUSH_DISABLED') {
					showBraveGuide = true;
					inlineError = t('notifications.settings.braveGuideDesc');
				} else if (err.code === 'PERMISSION_DENIED') {
					inlineError = t('notifications.settings.deniedGuideDesc');
				} else if (err.code === 'SW_NOT_READY') {
					inlineError = t('notifications.settings.swNotReadyError');
				} else {
					inlineError = err.message || t('notifications.settings.errorGeneric');
				}
			} else {
				inlineError = t('notifications.settings.errorGeneric');
			}
			notifyError(t('notifications.toast.actionFailedTitle'), inlineError);
		} finally {
			isSubscribing = false;
		}
	}

	async function handleDisableThisDevice() {
		if (isUnsubscribing) return;
		inlineError = '';
		isUnsubscribing = true;

		try {
			const result = await unsubscribeCurrentDevice();
			if (activeEndpoint) {
				serverSubs = subscriptions.filter((s) => s.endpoint !== activeEndpoint);
			}
			activeEndpoint = null;
			if (result.unsubscribed) {
				serverPrefs = { ...preferences, pushEnabled: result.pushEnabled };
			} else {
				await refreshServerState();
			}
			notifySuccess(
				t('notifications.toast.pushDisabledTitle'),
				t('notifications.toast.pushDisabledDesc')
			);
		} catch {
			inlineError = t('notifications.settings.errorGeneric');
			notifyError(t('notifications.toast.actionFailedTitle'), inlineError);
		} finally {
			isUnsubscribing = false;
		}
	}

	async function handleRemoveDevice(sub: PushSubscriptionItemDTO) {
		if (removingDeviceId) return;
		removingDeviceId = sub.id;
		inlineError = '';

		try {
			const payload = await deleteRemotePushSubscription({ id: sub.id });

			if (sub.endpoint === activeEndpoint) {
				const browserSub = await getActiveBrowserSubscription();
				if (browserSub) {
					await browserSub.unsubscribe().catch(() => {});
				}
				activeEndpoint = null;
			}

			serverSubs = subscriptions.filter((s) => s.id !== sub.id);
			serverPrefs = { ...preferences, pushEnabled: payload.pushEnabled };
			notifySuccess(
				t('notifications.toast.deviceRemovedTitle'),
				t('notifications.toast.deviceRemovedDesc')
			);
		} catch {
			inlineError = t('notifications.settings.errorGeneric');
			notifyError(t('notifications.toast.actionFailedTitle'), inlineError);
		} finally {
			removingDeviceId = null;
		}
	}

	async function handleSendTestPush() {
		if (isTesting) return;
		isTesting = true;
		inlineError = '';

		try {
			const res = await fetch('/api/notifications/test', { method: 'POST' });
			const payload = (await res.json().catch(() => null)) as {
				error?: string;
				removedExpired?: number;
			} | null;

			if (!res.ok) {
				if (payload?.removedExpired && payload.removedExpired > 0) {
					await refreshServerState();
				}
				const errMsg =
					payload?.error === 'NO_SUBSCRIPTIONS'
						? t('notifications.settings.noDevicesError')
						: t('notifications.settings.errorGeneric');
				inlineError = errMsg;
				notifyError(t('notifications.toast.actionFailedTitle'), errMsg);
				return;
			}

			await refreshServerState();
			notifySuccess(
				t('notifications.toast.pushTestSentTitle'),
				t('notifications.toast.pushTestSentDesc')
			);
		} catch {
			inlineError = t('notifications.settings.errorGeneric');
			notifyError(t('notifications.toast.actionFailedTitle'), inlineError);
		} finally {
			isTesting = false;
		}
	}

	async function handleSavePreferences(e: SubmitEvent) {
		e.preventDefault();
		if (isSavingPrefs) return;
		isSavingPrefs = true;
		inlineError = '';

		try {
			const res = await fetch('/api/notifications/preferences', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					dailyExpenseReminder: preferences.dailyExpenseReminder,
					dailyReminderHour: Number(preferences.dailyReminderHour),
					paydayReminder: preferences.paydayReminder,
					hMinusLockReminder: preferences.hMinusLockReminder,
					budgetAlertThreshold: Number(
						preferences.budgetAlertThreshold
					) as BudgetAlertThresholdOption,
					savingsMilestoneEnabled: preferences.savingsMilestoneEnabled,
					timezone: preferences.timezone
				})
			});

			if (!res.ok) {
				const errBody = (await res.json().catch(() => null)) as {
					error?: string;
					errorKey?: string;
				} | null;
				inlineError = errBody?.errorKey
					? t(errBody.errorKey)
					: errBody?.error || t('notifications.settings.errorGeneric');
				notifyError(t('notifications.toast.actionFailedTitle'), inlineError);
				return;
			}

			const payload = (await res.json()) as { preferences: NotificationPreferenceDTO };
			serverPrefs = payload.preferences;
			draftPrefs = {};
			notifySuccess(
				t('notifications.toast.pushPrefsSavedTitle'),
				t('notifications.toast.pushPrefsSavedDesc')
			);
		} catch {
			inlineError = t('notifications.settings.errorGeneric');
			notifyError(t('notifications.toast.actionFailedTitle'), inlineError);
		} finally {
			isSavingPrefs = false;
		}
	}
</script>

{#snippet toggleRow(
	id: string,
	label: string,
	description: string,
	checked: boolean,
	onToggle: () => void,
	disabled = false
)}
	<div
		class="flex items-start justify-between gap-4 rounded-[10px] border border-fog bg-fog/40 p-4 dark:border-dark-border dark:bg-dark-card/80 {disabled
			? 'opacity-60'
			: ''}"
	>
		<div class="min-w-0 flex-1">
			<label
				for={id}
				class="block text-sm font-semibold text-obsidian dark:text-paper {disabled
					? 'cursor-not-allowed'
					: 'cursor-pointer'}"
			>
				{label}
			</label>
			<p class="mt-1 text-xs leading-relaxed text-slate dark:text-pebble">
				{description}
			</p>
		</div>

		<button
			{id}
			type="button"
			role="switch"
			aria-checked={checked}
			{disabled}
			onclick={() => {
				if (!disabled) onToggle();
			}}
			class="relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none disabled:cursor-not-allowed dark:focus-visible:ring-lime-voltage {checked
				? 'border-forest-ink bg-forest-ink dark:border-lime-voltage dark:bg-lime-voltage'
				: 'border-pebble/60 bg-pebble/30 dark:border-dark-border dark:bg-dark-surface'}"
		>
			<span class="sr-only">{label}</span>
			<span
				class="inline-block h-5 w-5 transform rounded-full bg-paper shadow-sm transition-transform dark:bg-dark-canvas {checked
					? 'translate-x-6'
					: 'translate-x-1'}"
			></span>
		</button>
	</div>
{/snippet}

{#snippet testPushButton(variant: 'primary' | 'secondary')}
	<Button type="button" {variant} size="sm" onclick={handleSendTestPush} disabled={isTesting}>
		<HugeiconsIcon icon={MailSend01Icon} size={16} />
		<span>
			{isTesting
				? t('notifications.settings.testingButton')
				: t('notifications.settings.testButton')}
		</span>
	</Button>
{/snippet}

<Card variant="default" padding="lg">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div>
			<div class="flex items-center gap-2.5">
				<span
					class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-linen-mist text-forest-ink dark:bg-spruce dark:text-lime-voltage"
				>
					<HugeiconsIcon icon={Notification02Icon} size={20} />
				</span>
				<div>
					<h2 class="text-lg font-bold text-obsidian dark:text-paper">
						{t('notifications.settings.sectionTitle')}
					</h2>
					<p class="text-xs text-slate dark:text-pebble">
						{t('notifications.settings.sectionSubtitle')}
					</p>
				</div>
			</div>
		</div>

		<span class="rounded-full px-3 py-1 text-xs font-semibold {statusBadge.classes}">
			{statusBadge.label}
		</span>
	</div>

	{#if inlineError}
		<div
			role="alert"
			class="mt-4 flex items-start gap-2.5 rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-3.5 text-xs font-medium text-alarm-red dark:bg-alarm-red/15"
		>
			<HugeiconsIcon icon={Alert02Icon} size={16} class="mt-0.5 shrink-0" />
			<span>{inlineError}</span>
		</div>
	{/if}

	<!-- BLOK 1: STATUS PERANGKAT & AKTIVASI WEB PUSH -->
	<div
		class="mt-6 rounded-[10px] border border-fog bg-fog/50 p-4 sm:p-5 dark:border-dark-border dark:bg-dark-card"
	>
		<h3 class="text-sm font-bold text-obsidian dark:text-paper">
			{t('notifications.settings.deviceStatusTitle')}
		</h3>

		{#if !vapidPublicKey}
			<div class="mt-2 flex items-start gap-2.5 text-xs text-slate dark:text-pebble">
				<HugeiconsIcon icon={InformationCircleIcon} size={16} class="mt-0.5 shrink-0" />
				<p>{t('notifications.settings.serverUnconfiguredDesc')}</p>
			</div>
		{:else if capabilitiesReady && capabilities.requiresIOSInstall}
			<div
				class="mt-3 rounded-[10px] border border-signal-blue/30 bg-signal-blue/10 p-4 text-xs text-obsidian dark:border-signal-blue/40 dark:bg-signal-blue/20 dark:text-paper"
			>
				<p class="font-bold text-signal-blue dark:text-linen-mist">
					{t('notifications.settings.iosGuideTitle')}
				</p>
				<ol class="mt-2.5 space-y-2 text-charcoal dark:text-linen-mist/90">
					<li class="flex items-start gap-2">
						<span
							class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-signal-blue text-xs font-bold text-paper"
						>
							1
						</span>
						<span class="flex items-center gap-1.5 pt-0.5">
							<HugeiconsIcon icon={Share01Icon} size={14} class="shrink-0" />
							{t('notifications.settings.iosGuideStep1')}
						</span>
					</li>
					<li class="flex items-start gap-2">
						<span
							class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-signal-blue text-xs font-bold text-paper"
						>
							2
						</span>
						<span class="flex items-center gap-1.5 pt-0.5">
							<HugeiconsIcon icon={AddSquareIcon} size={14} class="shrink-0" />
							{t('notifications.settings.iosGuideStep2')}
						</span>
					</li>
					<li class="flex items-start gap-2">
						<span
							class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-signal-blue text-xs font-bold text-paper"
						>
							3
						</span>
						<span class="pt-0.5">{t('notifications.settings.iosGuideStep3')}</span>
					</li>
				</ol>
			</div>
		{:else if capabilitiesReady && !capabilities.supported}
			<div class="mt-2 flex items-start gap-2.5 text-xs text-slate dark:text-pebble">
				<HugeiconsIcon icon={NotificationOff01Icon} size={16} class="mt-0.5 shrink-0" />
				<p>{t('notifications.settings.unsupportedDesc')}</p>
			</div>
		{:else if capabilitiesReady && capabilities.permission === 'denied'}
			<div
				class="mt-3 rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-4 text-xs text-alarm-red dark:bg-alarm-red/15"
			>
				<p class="font-bold">{t('notifications.settings.deniedGuideTitle')}</p>
				<p class="mt-1 leading-relaxed">{t('notifications.settings.deniedGuideDesc')}</p>
			</div>
		{:else}
			<p class="mt-1.5 text-xs leading-relaxed text-slate dark:text-pebble">
				{isCurrentDeviceConnected
					? t('notifications.settings.statusConnectedDesc')
					: t('notifications.settings.statusDisconnectedDesc')}
			</p>

			{#if showBraveGuide}
				<div
					class="mt-3 rounded-[10px] border border-signal-blue/30 bg-signal-blue/10 p-3.5 text-xs text-obsidian dark:text-linen-mist"
				>
					<p class="font-bold">{t('notifications.settings.braveGuideTitle')}</p>
					<p class="mt-1 leading-relaxed">{t('notifications.settings.braveGuideDesc')}</p>
				</div>
			{/if}

			<div class="mt-4 flex flex-wrap items-center gap-2.5">
				{#if !isCurrentDeviceConnected}
					<Button
						type="button"
						variant="primary"
						size="sm"
						onclick={handleEnableThisDevice}
						disabled={isSubscribing || !capabilitiesReady}
					>
						<HugeiconsIcon icon={Notification02Icon} size={16} />
						<span>
							{isSubscribing
								? t('notifications.settings.enablingButton')
								: t('notifications.settings.enableButton')}
						</span>
					</Button>
				{:else}
					{@render testPushButton('primary')}

					<Button
						type="button"
						variant="secondary"
						size="sm"
						onclick={handleDisableThisDevice}
						disabled={isUnsubscribing}
					>
						<HugeiconsIcon icon={NotificationOff01Icon} size={16} />
						<span>
							{isUnsubscribing
								? t('notifications.settings.disablingButton')
								: t('notifications.settings.disableButton')}
						</span>
					</Button>
				{/if}

				{#if !isCurrentDeviceConnected && subscriptions.length > 0}
					{@render testPushButton('secondary')}
				{/if}
			</div>
		{/if}
	</div>

	<!-- BLOK 2: DAFTAR PERANGKAT TERHUBUNG -->
	<div class="mt-6">
		<div class="flex items-center justify-between gap-2">
			<h3 class="text-sm font-bold text-obsidian dark:text-paper">
				{t('notifications.settings.devicesTitle')}
			</h3>
			<span class="text-xs font-medium text-slate dark:text-pebble">
				{t('notifications.settings.devicesCount', { count: subscriptions.length })}
			</span>
		</div>

		{#if subscriptions.length === 0}
			<p
				class="mt-2 rounded-[10px] border border-dashed border-pebble/50 px-4 py-3.5 text-xs text-slate dark:border-dark-border dark:text-pebble"
			>
				{t('notifications.settings.noDevices')}
			</p>
		{:else}
			<ul class="mt-3 space-y-2.5">
				{#each subscriptions as sub (sub.id)}
					{@const isCurrent = sub.endpoint === activeEndpoint}
					<li
						class="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-fog bg-paper px-4 py-3 dark:border-dark-border dark:bg-dark-surface"
					>
						<div class="flex min-w-0 items-center gap-3">
							<span
								class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-fog text-forest-ink dark:bg-dark-card dark:text-lime-voltage"
							>
								<HugeiconsIcon
									icon={isMobileLabel(sub.deviceLabel) ? SmartPhone01Icon : LaptopIcon}
									size={18}
								/>
							</span>
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-2">
									<span class="truncate text-xs font-bold text-obsidian dark:text-paper">
										{sub.deviceLabel}
									</span>
									{#if isCurrent}
										<span
											class="inline-flex items-center gap-1 rounded-full bg-linen-mist px-2 py-0.5 text-xs font-semibold text-forest-ink dark:bg-spruce dark:text-lime-voltage"
										>
											<HugeiconsIcon icon={CheckmarkCircle02Icon} size={12} />
											{t('notifications.settings.thisDeviceBadge')}
										</span>
									{/if}
								</div>
								<p class="mt-0.5 text-xs text-slate dark:text-pebble">
									{sub.lastUsedAt
										? t('notifications.settings.lastUsedPrefix', {
												time: formatNotificationTime(sub.lastUsedAt, getLocale())
											})
										: t('notifications.settings.neverUsed')}
								</p>
							</div>
						</div>

						<button
							type="button"
							aria-label={t('notifications.settings.removeDeviceAria', { label: sub.deviceLabel })}
							disabled={removingDeviceId === sub.id}
							onclick={() => handleRemoveDevice(sub)}
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-fog px-3.5 py-1.5 text-xs font-semibold text-alarm-red transition hover:border-alarm-red/40 hover:bg-alarm-red/10 disabled:cursor-not-allowed disabled:opacity-50 dark:border-dark-border dark:hover:bg-alarm-red/15"
						>
							<HugeiconsIcon icon={Delete02Icon} size={14} />
							<span>{t('notifications.settings.removeDeviceButton')}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<!-- BLOK 3: JADWAL PENGINGAT & AMBANG BATAS -->
	<form
		onsubmit={handleSavePreferences}
		class="mt-6 space-y-4 border-t border-fog pt-6 dark:border-dark-border"
	>
		<h3 class="text-sm font-bold text-obsidian dark:text-paper">
			{t('notifications.settings.preferencesTitle')}
		</h3>

		{#if isNoIncome}
			<div
				data-testid="notification-no-income-note"
				class="flex items-start gap-2.5 rounded-[10px] border border-forest-ink/15 bg-linen-mist/40 px-4 py-3 text-xs leading-relaxed text-forest-ink dark:border-lime-voltage/25 dark:bg-spruce/25 dark:text-linen-mist"
			>
				<HugeiconsIcon
					icon={InformationCircleIcon}
					size={16}
					class="mt-0.5 shrink-0 text-forest-ink dark:text-lime-voltage"
				/>
				<span>{t('notifications.settings.noIncomePausedNote')}</span>
			</div>
		{/if}

		<div class="space-y-3">
			{@render toggleRow(
				'pref-daily-reminder',
				t('notifications.settings.dailyReminderLabel'),
				t('notifications.settings.dailyReminderDesc'),
				preferences.dailyExpenseReminder,
				() => setDraftPref('dailyExpenseReminder', !preferences.dailyExpenseReminder)
			)}

			{#if preferences.dailyExpenseReminder}
				<div
					class="ml-2 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-fog bg-paper px-4 py-3 sm:ml-4 dark:border-dark-border dark:bg-dark-surface"
				>
					<label
						for="pref-daily-hour"
						class="flex items-center gap-2 text-xs font-semibold text-charcoal dark:text-linen-mist"
					>
						<HugeiconsIcon
							icon={Clock01Icon}
							size={16}
							class="text-forest-ink dark:text-lime-voltage"
						/>
						<span>{t('notifications.settings.dailyReminderHourLabel')}</span>
					</label>
					<select
						id="pref-daily-hour"
						value={preferences.dailyReminderHour}
						onchange={(e) => setDraftPref('dailyReminderHour', Number(e.currentTarget.value))}
						class="rounded-lg border border-pebble bg-paper px-3 py-1.5 text-xs font-semibold text-obsidian transition focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-card dark:text-paper"
					>
						{#each reminderHours as hour (hour)}
							<option value={hour}>{formatHourLabel(hour)}</option>
						{/each}
					</select>
				</div>
			{/if}

			{@render toggleRow(
				'pref-payday-reminder',
				t('notifications.settings.paydayReminderLabel'),
				t('notifications.settings.paydayReminderDesc'),
				preferences.paydayReminder,
				() => setDraftPref('paydayReminder', !preferences.paydayReminder),
				isNoIncome
			)}

			{@render toggleRow(
				'pref-lock-reminder',
				t('notifications.settings.lockReminderLabel'),
				t('notifications.settings.lockReminderDesc'),
				preferences.hMinusLockReminder,
				() => setDraftPref('hMinusLockReminder', !preferences.hMinusLockReminder),
				isNoIncome
			)}

			{@render toggleRow(
				'pref-savings-milestone',
				t('notifications.settings.savingsMilestoneLabel'),
				t('notifications.settings.savingsMilestoneDesc'),
				preferences.savingsMilestoneEnabled,
				() => setDraftPref('savingsMilestoneEnabled', !preferences.savingsMilestoneEnabled),
				isNoIncome
			)}
		</div>

		<div class="grid gap-4 pt-2 sm:grid-cols-2">
			<div class={isNoIncome ? 'opacity-60' : ''}>
				<label
					for="pref-budget-threshold"
					class="block text-xs font-bold text-charcoal dark:text-linen-mist"
				>
					{t('notifications.settings.budgetThresholdLabel')}
				</label>
				<select
					id="pref-budget-threshold"
					disabled={isNoIncome}
					value={preferences.budgetAlertThreshold}
					onchange={(e) =>
						setDraftPref(
							'budgetAlertThreshold',
							Number(e.currentTarget.value) as BudgetAlertThresholdOption
						)}
					class="mt-1.5 w-full rounded-lg border border-pebble bg-paper px-3.5 py-2 text-xs text-obsidian transition focus:border-forest-ink focus:outline-none disabled:cursor-not-allowed dark:border-dark-border dark:bg-dark-surface dark:text-paper"
				>
					<option value={80}>{t('notifications.settings.threshold80')}</option>
					<option value={75}>{t('notifications.settings.threshold75')}</option>
					<option value={90}>{t('notifications.settings.threshold90')}</option>
					<option value={0}>{t('notifications.settings.threshold0')}</option>
				</select>
				<p class="mt-1 text-xs text-slate dark:text-pebble">
					{t('notifications.settings.budgetThresholdDesc')}
				</p>
			</div>

			<div>
				<label
					for="pref-timezone"
					class="flex items-center gap-1.5 text-xs font-bold text-charcoal dark:text-linen-mist"
				>
					<HugeiconsIcon
						icon={Globe02Icon}
						size={14}
						class="text-forest-ink dark:text-lime-voltage"
					/>
					<span>{t('notifications.settings.timezoneLabel')}</span>
				</label>
				<select
					id="pref-timezone"
					value={preferences.timezone}
					onchange={(e) => setDraftPref('timezone', e.currentTarget.value)}
					class="mt-1.5 w-full rounded-lg border border-pebble bg-paper px-3.5 py-2 text-xs text-obsidian transition focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper"
				>
					{#each timezoneOptions as tz (tz)}
						<option value={tz}>{tz}</option>
					{/each}
				</select>
				{#if detectedTimezone}
					<p class="mt-1 text-xs text-slate dark:text-pebble">
						{t('notifications.settings.timezoneDetectedHint', { tz: detectedTimezone })}
					</p>
				{/if}
			</div>
		</div>

		<div class="flex justify-end pt-2">
			<Button type="submit" variant="primary" size="sm" disabled={isSavingPrefs}>
				{isSavingPrefs
					? t('notifications.settings.savingPrefsButton')
					: t('notifications.settings.savePrefsButton')}
			</Button>
		</div>
	</form>
</Card>
