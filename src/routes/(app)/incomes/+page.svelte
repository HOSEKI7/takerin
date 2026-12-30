<script lang="ts">
	import type { PageProps } from './$types.js';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { formatDate, formatRupiah, calculateTotalIncome } from '#lib/validation/onboarding.js';
	import { notifySuccess, showTakerinToast } from '#lib/notifications/toast.js';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Input from '#lib/components/Input.svelte';
	import ActivateIncomeWizardModal from '#lib/components/ActivateIncomeWizardModal.svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Coins01Icon,
		PlusSignIcon,
		Delete02Icon,
		LockKeyIcon,
		Alert02Icon,
		CheckmarkCircle02Icon,
		InformationCircleIcon,
		Calendar01Icon,
		ArrowRight02Icon
	} from '@hugeicons/core-free-icons';

	interface SourceRow {
		id: string;
		name: string;
		amount: number | string;
	}

	interface FieldErrors {
		name?: string;
		amount?: string;
	}

	let { data, form }: PageProps = $props();

	const isNoIncome = $derived(data.incomeMode === 'no_income');
	let isActivateWizardOpen = $state(false);
	let showSwitchNoIncomeModal = $state(false);
	let isSwitchingMode = $state(false);
	let switchError = $state<string | null>(null);

	function generateSourceId(): string {
		return 'src-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
	}

	function initializeSources(
		raw: Array<{ id?: string; name: string; amount: number }>
	): SourceRow[] {
		if (raw && raw.length > 0) {
			return raw.map((s) => ({
				id: s.id || generateSourceId(),
				name: s.name,
				amount: s.amount
			}));
		}
		return [{ id: generateSourceId(), name: '', amount: '' }];
	}

	// Interactive form state for editable mode
	let sources = $state<SourceRow[]>(untrack(() => initializeSources(data.incomeSources)));
	let isSaving = $state(false);
	let saveSuccess = $state(false);
	let localGeneralError = $state<string | null>(null);
	let rowErrors = $state<Record<string, FieldErrors>>({});

	// Keep form rows synchronized when mode flips back to with_income after wizard completion
	let lastMode = untrack(() => data.incomeMode);
	$effect(() => {
		if (data.incomeMode !== lastMode) {
			lastMode = data.incomeMode;
			sources = initializeSources(data.incomeSources);
			rowErrors = {};
			localGeneralError = null;
			saveSuccess = false;
		}
	});

	// Reactive calculation of total monthly income
	const totalIncome = $derived(calculateTotalIncome(sources));
	const formattedTotal = $derived(formatRupiah(totalIncome));

	// Validation helpers
	const hasEmptyNames = $derived(sources.some((s) => !s.name || s.name.trim().length === 0));
	const hasInvalidAmounts = $derived(
		sources.some((s) => {
			const n = Number(s.amount);
			return isNaN(n) || n <= 0;
		})
	);
	const canSave = $derived(
		sources.length > 0 && !hasEmptyNames && !hasInvalidAmounts && !isSaving && !data.isLocked
	);

	const normalizedSources = $derived(
		sources.map((s) => ({
			name: s.name.trim(),
			amount: Math.round(Number(s.amount) || 0)
		}))
	);

	function handleAddSource() {
		sources = [...sources, { id: generateSourceId(), name: '', amount: '' }];
		saveSuccess = false;
		localGeneralError = null;
	}

	function handleRemoveSource(id: string) {
		// Deleting the last remaining income source opens the confirmation modal to switch to No-Income Mode
		if (sources.length <= 1) {
			switchError = null;
			showSwitchNoIncomeModal = true;
			return;
		}
		sources = sources.filter((s) => s.id !== id);
		const newErrors = { ...rowErrors };
		delete newErrors[id];
		rowErrors = newErrors;
		saveSuccess = false;
		localGeneralError = null;
	}

	function clearFieldError(id: string, field: 'name' | 'amount') {
		if (rowErrors[id]?.[field]) {
			const current = { ...rowErrors[id] };
			delete current[field];
			rowErrors = { ...rowErrors, [id]: current };
		}
		if (localGeneralError) {
			localGeneralError = null;
		}
		saveSuccess = false;
	}

	function validateAll(): boolean {
		const errors: Record<string, FieldErrors> = {};
		let hasError = false;

		if (sources.length === 0) {
			switchError = null;
			showSwitchNoIncomeModal = true;
			return false;
		}

		for (const s of sources) {
			const rowErr: FieldErrors = {};
			if (!s.name || s.name.trim().length === 0) {
				rowErr.name = t('incomes.errorNameRequired');
				hasError = true;
			} else if (s.name.trim().length > 100) {
				rowErr.name = t('incomes.errorNameTooLong');
				hasError = true;
			}
			const amt = Number(s.amount);
			if (isNaN(amt) || s.amount === '') {
				rowErr.amount = t('incomes.errorAmountInvalid');
				hasError = true;
			} else if (amt <= 0) {
				rowErr.amount = t('incomes.errorAmountPositive');
				hasError = true;
			}
			if (rowErr.name || rowErr.amount) {
				errors[s.id] = rowErr;
			}
		}

		rowErrors = errors;
		return !hasError;
	}
</script>

<div class="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 font-sans sm:px-6 md:py-8">
	<!-- Page Header -->
	<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
		<div class="space-y-1">
			<div class="flex items-center gap-2.5">
				<div
					class="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-voltage/20 text-forest-ink dark:text-lime-voltage"
				>
					<HugeiconsIcon icon={Coins01Icon} class="h-6 w-6" />
				</div>
				<h1
					class="font-heading text-2xl font-bold tracking-tight text-obsidian sm:text-3xl dark:text-paper"
				>
					{t('incomes.title')}
				</h1>
			</div>
			<p class="text-sm text-slate dark:text-pebble">
				{isNoIncome ? t('incomes.noIncomeSubtitle') : t('incomes.subtitle')}
			</p>
		</div>

		<!-- Status Badge -->
		<div>
			{#if isNoIncome}
				<Badge variant="neutral" class="px-3.5 py-1.5 text-xs font-semibold">
					<HugeiconsIcon
						icon={Calendar01Icon}
						class="h-3.5 w-3.5 text-forest-ink dark:text-lime-voltage"
					/>
					{t('incomeMode.badgeNoIncome')}
				</Badge>
			{:else if data.isLocked}
				<Badge variant="neutral" class="px-3.5 py-1.5 text-xs font-semibold">
					<HugeiconsIcon icon={LockKeyIcon} class="h-3.5 w-3.5 text-alarm-red dark:text-red-400" />
					{t('incomes.lockBadge')}
				</Badge>
			{:else}
				<Badge variant="lime" class="px-3.5 py-1.5 text-xs font-semibold">
					<HugeiconsIcon icon={Coins01Icon} class="h-3.5 w-3.5 text-forest-ink" />
					{t('incomes.activeBadge')}
				</Badge>
			{/if}
		</div>
	</div>

	{#if isNoIncome}
		<!-- NO-INCOME MODE STATE -->
		<Card variant="tinted" padding="lg" class="space-y-5" data-testid="incomes-no-income-card">
			<div class="flex flex-col gap-4 sm:flex-row sm:items-start">
				<div
					class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linen-mist text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
				>
					<HugeiconsIcon icon={Coins01Icon} class="h-6 w-6" />
				</div>
				<div class="flex-1 space-y-2">
					<h2 class="text-xl font-extrabold text-obsidian dark:text-paper">
						{t('incomes.noIncomeCardTitle')}
					</h2>
					<p class="text-sm leading-relaxed text-charcoal dark:text-linen-mist/90">
						{t('incomes.noIncomeCardDesc')}
					</p>
				</div>
			</div>

			<div
				class="grid gap-3 rounded-[10px] border border-fog bg-paper/80 p-4 text-xs text-charcoal sm:grid-cols-2 sm:text-sm dark:border-dark-border dark:bg-dark-card/70 dark:text-linen-mist"
			>
				<div class="flex items-start gap-2.5">
					<HugeiconsIcon
						icon={Calendar01Icon}
						class="mt-0.5 h-4 w-4 shrink-0 text-forest-ink dark:text-lime-voltage"
					/>
					<div>
						<p class="font-bold text-obsidian dark:text-paper">
							{t('incomes.noIncomeResetLabel')}
						</p>
						<p class="text-xs text-slate dark:text-pebble">
							{data.activePeriod
								? `${formatDate(data.activePeriod.startDate, getLocale())} – ${formatDate(data.activePeriod.endDate, getLocale())}`
								: t('incomeMode.resetDayOneBadge')}
						</p>
					</div>
				</div>
				<div class="flex items-start gap-2.5">
					<HugeiconsIcon
						icon={InformationCircleIcon}
						class="mt-0.5 h-4 w-4 shrink-0 text-forest-ink dark:text-lime-voltage"
					/>
					<div>
						<p class="font-bold text-obsidian dark:text-paper">
							{t('incomes.noIncomeFlexibleLabel')}
						</p>
						<p class="text-xs text-slate dark:text-pebble">
							{t('incomes.noIncomeFlexibleDesc')}
						</p>
					</div>
				</div>
			</div>

			<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
				<Button
					type="button"
					variant="primary"
					size="lg"
					data-testid="open-activate-income-wizard-btn"
					onclick={() => (isActivateWizardOpen = true)}
					class="w-full sm:w-auto"
				>
					<span>{t('incomes.activateIncomeCta')}</span>
					<HugeiconsIcon icon={ArrowRight02Icon} class="h-4 w-4" />
				</Button>
			</div>
		</Card>

		<ActivateIncomeWizardModal
			bind:isOpen={isActivateWizardOpen}
			existingCategories={data.activeCategories ?? []}
			categoryTemplates={data.categoryTemplates ?? []}
			currentExpenseCount={data.currentExpenseCount ?? 0}
			currentPeriodStartDate={data.activePeriod?.startDate ?? data.todayISO}
			todayISO={data.todayISO}
			actionUrl="?/activateIncome"
		/>
	{:else}
		<!-- Locked Banner (When H-1 cutoff has passed or period completed) -->
		{#if data.isLocked}
			<Card
				variant="muted"
				class="border-alarm-red/30 bg-alarm-red/5 p-4 sm:p-5 dark:border-alarm-red/40 dark:bg-alarm-red/10"
			>
				<div class="flex items-start gap-3.5">
					<div
						class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-alarm-red/10 text-alarm-red dark:bg-alarm-red/20"
					>
						<HugeiconsIcon icon={Alert02Icon} class="h-5 w-5" />
					</div>
					<div class="space-y-1">
						<h3 class="font-heading text-base font-semibold text-obsidian dark:text-paper">
							{t('incomes.bannerLockedTitle')}
						</h3>
						<p class="text-xs leading-relaxed text-charcoal sm:text-sm dark:text-pebble">
							{#if data.lockReason === 'h_minus_1_passed'}
								{t('incomes.bannerLockedH1', {
									endDate: data.effectiveEndDate ?? ''
								})}
							{:else if data.lockReason === 'period_completed'}
								{t('incomes.bannerLockedCompleted')}
							{:else}
								{t('incomes.bannerLockedNoActive')}
							{/if}
						</p>
						{#if data.lockReason === 'h_minus_1_passed'}
							<p class="pt-1 text-xs font-medium text-forest-ink dark:text-lime-voltage">
								{t('incomes.bannerLockedNoIncomeTip')}
							</p>
						{/if}
					</div>
				</div>
			</Card>
		{:else if data.effectiveEndDate}
			<!-- H-1 Cutoff Notice for Active Period -->
			<div
				class="flex items-center gap-2.5 rounded-xl border border-fog bg-linen-mist/30 px-4 py-3 text-xs text-slate sm:text-sm dark:border-dark-border dark:bg-dark-card/50 dark:text-pebble"
			>
				<HugeiconsIcon
					icon={InformationCircleIcon}
					class="h-4 w-4 shrink-0 text-forest-ink dark:text-lime-voltage"
				/>
				<span>
					{t('incomes.hMinus1Notice', {
						endDate: data.effectiveEndDate
					})}
				</span>
			</div>
		{/if}

		<!-- Inline Server or Local Alerts -->
		{#if saveSuccess || (form?.success && !('modeSwitched' in form && form.modeSwitched))}
			<div
				role="status"
				class="flex items-center gap-2.5 rounded-xl border border-lime-voltage/40 bg-linen-mist/60 px-4 py-3 text-sm font-medium text-forest-ink dark:border-lime-voltage/30 dark:bg-forest-ink/40 dark:text-lime-voltage"
			>
				<HugeiconsIcon icon={CheckmarkCircle02Icon} class="h-5 w-5 shrink-0" />
				<span>{t('incomes.successSaved')}</span>
			</div>
		{/if}

		{#if localGeneralError || form?.error}
			<div
				role="alert"
				class="flex items-center gap-2.5 rounded-xl border border-alarm-red/40 bg-alarm-red/10 px-4 py-3 text-sm font-medium text-alarm-red dark:border-alarm-red/50 dark:bg-alarm-red/20"
			>
				<HugeiconsIcon icon={Alert02Icon} class="h-5 w-5 shrink-0" />
				<span>{localGeneralError || form?.error}</span>
			</div>
		{/if}

		<!-- READ-ONLY MODE (When Locked) -->
		{#if data.isLocked}
			<div class="space-y-4">
				<Card variant="default" class="p-6">
					<div
						class="mb-4 flex items-center justify-between border-b border-fog pb-4 dark:border-dark-border"
					>
						<div>
							<h2 class="font-heading text-lg font-bold text-obsidian dark:text-paper">
								{t('incomes.readOnlyCardTitle')}
							</h2>
							<p class="text-xs text-slate dark:text-pebble">
								{t('incomes.readOnlyDescription')}
							</p>
						</div>
						<Badge variant="neutral" class="text-xs">
							{t('incomes.totalSourcesCount', { count: data.incomeSources.length })}
						</Badge>
					</div>

					{#if data.incomeSources.length === 0}
						<p class="py-8 text-center text-sm text-slate dark:text-pebble">
							{t('incomes.emptySources')}
						</p>
					{:else}
						<ul class="divide-y divide-fog/60 dark:divide-dark-border/60">
							{#each data.incomeSources as source, index (source.id ?? index)}
								<li class="flex items-center justify-between py-3.5 first:pt-0 last:pb-0">
									<div class="flex items-center gap-3">
										<div
											class="flex h-8 w-8 items-center justify-center rounded-lg bg-fog text-slate dark:bg-dark-surface dark:text-pebble"
										>
											<HugeiconsIcon icon={Coins01Icon} class="h-4 w-4" />
										</div>
										<div>
											<p class="font-medium text-obsidian dark:text-paper">
												{source.name}
											</p>
											<p class="text-xs text-slate dark:text-pebble">
												{t('incomes.sourceItem', { index: index + 1 })}
											</p>
										</div>
									</div>
									<div class="text-right">
										<span
											class="font-heading text-base font-bold text-forest-ink dark:text-lime-voltage"
										>
											{formatRupiah(source.amount)}
										</span>
									</div>
								</li>
							{/each}
						</ul>
					{/if}
				</Card>

				<!-- Total Summary Card -->
				<Card variant="forest" class="p-6">
					<div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<span class="text-xs font-medium tracking-wider text-lime-voltage/90 uppercase">
								{t('incomes.totalMonthlyIncome')}
							</span>
							<p class="font-heading text-3xl font-extrabold text-paper sm:text-4xl">
								{formattedTotal}
							</p>
						</div>
						<div class="text-xs text-linen-mist/80 sm:text-right">
							<span>{t('incomes.totalSourcesCount', { count: data.incomeSources.length })}</span>
						</div>
					</div>
				</Card>
			</div>

			<!-- EDITABLE MODE (Before H-1 Cutoff) -->
		{:else}
			<form
				method="POST"
				action="?/saveIncomes"
				use:enhance={({ cancel }) => {
					if (!validateAll()) {
						cancel();
						return;
					}
					isSaving = true;
					saveSuccess = false;
					localGeneralError = null;

					return async ({ result, update }) => {
						isSaving = false;
						if (result.type === 'success') {
							saveSuccess = true;
							const savedTotal = Number(
								(result.data as Record<string, unknown> | undefined)?.totalIncome ?? totalIncome
							);
							notifySuccess(
								t('notifications.toast.incomesSavedTitle'),
								t('notifications.toast.incomesSavedDesc', {
									amount: formatRupiah(savedTotal)
								})
							);
						}
						await update();
					};
				}}
				class="space-y-6"
			>
				<input type="hidden" name="sources" value={JSON.stringify(normalizedSources)} />

				<!-- Sources Form List -->
				<Card variant="default" class="space-y-4 p-5 sm:p-6">
					<div
						class="flex items-center justify-between border-b border-fog pb-4 dark:border-dark-border"
					>
						<div>
							<h2 class="font-heading text-lg font-bold text-obsidian dark:text-paper">
								{t('incomes.sourcesSectionTitle')}
							</h2>
							<p class="text-xs text-slate dark:text-pebble">
								{t('incomes.totalSourcesCount', { count: sources.length })}
							</p>
						</div>

						<Button
							type="button"
							variant="secondary"
							size="sm"
							onclick={handleAddSource}
							class="flex items-center gap-1.5"
						>
							<HugeiconsIcon icon={PlusSignIcon} class="h-4 w-4" />
							<span>{t('incomes.addSource')}</span>
						</Button>
					</div>

					<div class="space-y-4 pt-2">
						{#each sources as source, index (source.id)}
							<div
								class="group relative rounded-xl border border-fog/80 bg-fog/30 p-4 transition-colors hover:border-slate/40 dark:border-dark-border/80 dark:bg-dark-surface/40 dark:hover:border-pebble/40"
							>
								<div class="mb-3 flex items-center justify-between">
									<span
										class="text-xs font-semibold tracking-wider text-slate uppercase dark:text-pebble"
									>
										{t('incomes.sourceItem', { index: index + 1 })}
									</span>

									<button
										type="button"
										onclick={() => handleRemoveSource(source.id)}
										title={sources.length <= 1
											? t('incomes.switchToNoIncome.button')
											: t('incomes.removeSource')}
										aria-label={t('incomes.removeSourceAria', {
											name: source.name || (index + 1).toString()
										})}
										data-testid={`remove-source-btn-${index}`}
										class="cursor-pointer rounded-lg p-1.5 text-slate transition-colors hover:bg-alarm-red/10 hover:text-alarm-red dark:text-pebble dark:hover:bg-alarm-red/20"
									>
										<HugeiconsIcon icon={Delete02Icon} class="h-4 w-4" />
									</button>
								</div>

								<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
									<Input
										id={`source-name-${source.id}`}
										label={t('incomes.nameLabel')}
										placeholder={t('incomes.namePlaceholder')}
										bind:value={source.name}
										error={rowErrors[source.id]?.name}
										oninput={() => clearFieldError(source.id, 'name')}
										maxlength={100}
									/>

									<Input
										id={`source-amount-${source.id}`}
										type="number"
										min="1"
										label={t('incomes.amountLabel')}
										placeholder={t('incomes.amountPlaceholder')}
										bind:value={source.amount}
										error={rowErrors[source.id]?.amount}
										oninput={() => clearFieldError(source.id, 'amount')}
									/>
								</div>
							</div>
						{/each}
					</div>

					<div class="pt-2">
						<Button
							type="button"
							variant="secondary"
							size="sm"
							onclick={handleAddSource}
							class="flex w-full items-center justify-center gap-1.5 py-2.5"
						>
							<HugeiconsIcon icon={PlusSignIcon} class="h-4 w-4" />
							<span>{t('incomes.addSource')}</span>
						</Button>
					</div>
				</Card>

				<!-- Reactive Summary & Submit Action Card -->
				<Card variant="forest" class="p-6">
					<div class="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
						<div class="space-y-1">
							<span class="text-xs font-medium tracking-wider text-lime-voltage/90 uppercase">
								{t('incomes.totalMonthlyIncome')}
							</span>
							<p class="font-heading text-3xl font-extrabold text-paper sm:text-4xl">
								{formattedTotal}
							</p>
							<p class="text-xs text-linen-mist/70">
								{t('incomes.totalSourcesCount', { count: sources.length })}
							</p>
						</div>

						<div>
							<Button
								type="submit"
								variant="primary"
								size="lg"
								disabled={isSaving || !canSave}
								class="w-full px-8 sm:w-auto"
							>
								{#if isSaving}
									<span
										class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-forest-ink border-t-transparent"
									></span>
									<span>{t('incomes.saving')}</span>
								{:else}
									<span>{t('incomes.saveChanges')}</span>
								{/if}
							</Button>
						</div>
					</div>
				</Card>

				<!-- Switch to No-Income Mode Section -->
				<div
					class="flex flex-col items-start justify-between gap-3 rounded-[10px] border border-fog bg-fog/30 p-4 sm:flex-row sm:items-center dark:border-dark-border dark:bg-dark-card/40"
				>
					<div class="space-y-0.5">
						<h3 class="text-sm font-bold text-obsidian dark:text-paper">
							{t('incomes.switchToNoIncome.cardTitle')}
						</h3>
						<p class="text-xs text-slate dark:text-pebble">
							{t('incomes.switchToNoIncome.cardDesc')}
						</p>
					</div>
					<Button
						type="button"
						variant="secondary"
						size="sm"
						data-testid="open-switch-no-income-modal-btn"
						onclick={() => {
							switchError = null;
							showSwitchNoIncomeModal = true;
						}}
						class="shrink-0"
					>
						{t('incomes.switchToNoIncome.button')}
					</Button>
				</div>
			</form>
		{/if}
	{/if}
</div>

<!-- CONFIRMATION MODAL: SWITCH TO NO-INCOME MODE -->
{#if showSwitchNoIncomeModal}
	<div
		role="dialog"
		aria-modal="true"
		aria-labelledby="switch-no-income-title"
		class="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/65 p-4 backdrop-blur-xs"
		data-testid="switch-no-income-modal"
	>
		<div
			class="w-full max-w-md rounded-2xl border border-fog bg-paper p-6 shadow-2xl dark:border-dark-border dark:bg-dark-surface"
		>
			<div class="flex items-center gap-2.5 text-forest-ink dark:text-lime-voltage">
				<HugeiconsIcon icon={InformationCircleIcon} size={22} />
				<h3
					id="switch-no-income-title"
					class="text-lg font-extrabold text-obsidian dark:text-paper"
				>
					{t('incomes.switchToNoIncome.modalTitle')}
				</h3>
			</div>

			<p class="mt-2 text-xs leading-relaxed text-slate sm:text-sm dark:text-pebble">
				{t('incomes.switchToNoIncome.modalDesc')}
			</p>

			<ul
				class="mt-4 list-disc space-y-1.5 rounded-[10px] border border-fog bg-fog/30 p-3.5 pl-7 text-xs leading-relaxed text-charcoal dark:border-dark-border dark:bg-dark-card/50 dark:text-linen-mist"
			>
				<li>{t('incomeConfirmation.noIncomeImpact1')}</li>
				<li>{t('incomeConfirmation.noIncomeImpact2')}</li>
				<li>
					{(data.currentExpenseCount ?? 0) > 0
						? t('incomes.switchToNoIncome.periodSavedNote', {
								count: data.currentExpenseCount ?? 0
							})
						: t('incomes.switchToNoIncome.periodReplacedNote')}
				</li>
				<li>{t('incomeConfirmation.noIncomeImpact4')}</li>
			</ul>

			{#if switchError}
				<div
					role="alert"
					class="mt-3 rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-3 text-xs font-medium text-alarm-red"
				>
					{switchError}
				</div>
			{/if}

			<form
				method="POST"
				action="?/switchToNoIncome"
				use:enhance={() => {
					switchError = null;
					isSwitchingMode = true;
					return async ({ result, update }) => {
						isSwitchingMode = false;
						if (result.type === 'success') {
							showSwitchNoIncomeModal = false;
							showTakerinToast({
								title: t('notifications.toast.noIncomeSwitchedTitle'),
								description: t('notifications.toast.noIncomeSwitchedDesc'),
								variant: 'info'
							});
						} else if (result.type === 'failure') {
							switchError =
								((result.data as Record<string, unknown> | undefined)?.error as
									string | undefined) ?? t('common.error');
						}
						await update({ reset: false });
					};
				}}
				class="mt-5 flex items-center justify-end gap-2.5"
			>
				<Button
					type="button"
					variant="secondary"
					size="sm"
					disabled={isSwitchingMode}
					onclick={() => (showSwitchNoIncomeModal = false)}
				>
					{t('common.cancel')}
				</Button>
				<Button
					type="submit"
					variant="primary"
					size="sm"
					disabled={isSwitchingMode}
					data-testid="confirm-switch-no-income-submit"
				>
					{isSwitchingMode ? t('common.processing') : t('incomes.switchToNoIncome.confirmButton')}
				</Button>
			</form>
		</div>
	</div>
{/if}
