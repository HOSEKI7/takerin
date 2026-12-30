<script lang="ts">
	import { fade, scale } from 'svelte/transition';
	import { enhance } from '$app/forms';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Add01Icon,
		ArrowLeft02Icon,
		ArrowRight02Icon,
		Calendar01Icon,
		Cancel01Icon,
		CheckmarkCircle02Icon,
		Coins01Icon,
		Delete02Icon,
		InformationCircleIcon,
		Layers01Icon,
		PiggyBankIcon
	} from '@hugeicons/core-free-icons';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { lockScroll, unlockScroll } from '#lib/scroll-lock.js';
	import {
		calculateTotalIncome,
		formatDate,
		formatRupiah,
		validateCategories,
		validateIncomeSources,
		validatePayDay
	} from '#lib/validation/onboarding.js';
	import { previewModeSwitchDates } from '#lib/validation/income-mode.js';
	import { notifyMilestone } from '#lib/notifications/toast.js';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import Button from '#lib/components/Button.svelte';

	export interface WizardCategorySeed {
		id?: string;
		name: string;
		percentage?: number;
		isSavings?: boolean;
	}

	export interface WizardTemplateSeed {
		id: string;
		name: string;
		description: string | null;
		categories: Array<{ name: string; percentage: number; isSavings: boolean }>;
	}

	interface Props {
		isOpen?: boolean;
		existingCategories?: WizardCategorySeed[];
		categoryTemplates?: WizardTemplateSeed[];
		currentExpenseCount?: number;
		currentPeriodStartDate?: string;
		todayISO: string;
		actionUrl?: string;
		onClose?: () => void;
	}

	let {
		isOpen = $bindable(false),
		existingCategories = [],
		categoryTemplates = [],
		currentExpenseCount = 0,
		currentPeriodStartDate = '',
		todayISO,
		actionUrl = '?/activateIncome',
		onClose
	}: Props = $props();

	interface SourceRow {
		id: string;
		name: string;
		amount: number | string;
	}

	interface CategoryRow {
		id: string;
		name: string;
		percentage: number | string;
		isSavings: boolean;
	}

	const popularPayDays = [1, 15, 25, 28, 30];

	const fallbackTemplates: WizardTemplateSeed[] = [
		{
			id: 'tpl_50_30_20',
			name: '50/30/20',
			description: null,
			categories: [
				{ name: 'Kebutuhan', percentage: 50, isSavings: false },
				{ name: 'Keinginan', percentage: 30, isSavings: false },
				{ name: 'Tabungan & Investasi', percentage: 20, isSavings: true }
			]
		},
		{
			id: 'tpl_6_toples',
			name: '6 Toples',
			description: null,
			categories: [
				{ name: 'Kebutuhan Hidup', percentage: 55, isSavings: false },
				{ name: 'Tabungan Jangka Panjang', percentage: 10, isSavings: true },
				{ name: 'Investasi Finansial', percentage: 10, isSavings: true },
				{ name: 'Pendidikan', percentage: 10, isSavings: false },
				{ name: 'Hiburan', percentage: 10, isSavings: false },
				{ name: 'Berbagi / Donasi', percentage: 5, isSavings: false }
			]
		}
	];

	function uid(prefix: string): string {
		return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
	}

	function seedFromExisting(): CategoryRow[] {
		if (existingCategories.length === 0) {
			return [
				{ id: uid('cat'), name: 'Kebutuhan', percentage: 50, isSavings: false },
				{ id: uid('cat'), name: 'Keinginan', percentage: 30, isSavings: false },
				{ id: uid('cat'), name: 'Tabungan', percentage: 20, isSavings: true }
			];
		}

		// Even initial percentage suggestion summing cleanly to 100
		const count = existingCategories.length;
		const basePct = Math.floor(100 / count);
		const remainder = 100 - basePct * count;
		return existingCategories.map((c, idx) => ({
			id: uid('cat'),
			name: c.name,
			percentage: basePct + (idx === 0 ? remainder : 0),
			isSavings: Boolean(c.isSavings)
		}));
	}

	let step = $state<1 | 2 | 3 | 4>(1);
	let payDay = $state<number | string>(25);
	let sources = $state<SourceRow[]>([{ id: uid('src'), name: '', amount: '' }]);
	let categoryPreset = $state<'existing' | 'template' | 'custom'>('existing');
	let selectedTemplateId = $state<string>('');
	let categories = $state<CategoryRow[]>([]);
	let stepError = $state<string | null>(null);
	let isSubmitting = $state(false);
	let modalEl = $state<HTMLElement | null>(null);

	const availableTemplates = $derived(
		categoryTemplates.length > 0 ? categoryTemplates : fallbackTemplates
	);

	let wasOpen = false;
	$effect(() => {
		if (isOpen && !wasOpen) {
			step = 1;
			payDay = 25;
			sources = [{ id: uid('src'), name: t('onboarding.defaultIncomeName'), amount: '' }];
			categoryPreset = existingCategories.length > 0 ? 'existing' : 'template';
			selectedTemplateId = availableTemplates[0]?.id ?? '';
			categories =
				existingCategories.length > 0
					? seedFromExisting()
					: (availableTemplates[0]?.categories ?? []).map((c) => ({
							id: uid('cat'),
							name: c.name,
							percentage: c.percentage,
							isSavings: c.isSavings
						}));
			stepError = null;
			isSubmitting = false;
		}
		wasOpen = isOpen;
	});

	$effect(() => {
		if (isOpen) {
			lockScroll();
			requestAnimationFrame(() => {
				const firstFocusable = modalEl?.querySelector<HTMLElement>(
					'input:not([disabled]), button:not([disabled])'
				);
				firstFocusable?.focus();
			});
			return () => unlockScroll();
		}
	});

	const totalIncome = $derived(calculateTotalIncome(sources));
	const totalPercentage = $derived(
		Math.round(
			categories.reduce((acc, c) => {
				const p = Number(c.percentage);
				return acc + (Number.isFinite(p) ? p : 0);
			}, 0) * 100
		) / 100
	);
	const isExactly100 = $derived(Math.abs(totalPercentage - 100) < 0.001);

	const datePreview = $derived.by(() => {
		const num = Number(payDay);
		if (!Number.isInteger(num) || num < 1 || num > 31) return null;
		return previewModeSwitchDates(todayISO, num, currentPeriodStartDate || todayISO);
	});

	const serializedSources = $derived(
		JSON.stringify(
			sources.map((s) => ({
				name: s.name.trim(),
				amount: Math.round(Number(s.amount) || 0)
			}))
		)
	);

	const serializedCategories = $derived(
		JSON.stringify(
			categories.map((c) => ({
				name: c.name.trim(),
				percentage: Number(c.percentage),
				isSavings: Boolean(c.isSavings)
			}))
		)
	);

	function closeModal() {
		if (isSubmitting) return;
		isOpen = false;
		onClose?.();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!isOpen) return;
		if (e.key === 'Escape' && !isSubmitting) {
			e.preventDefault();
			closeModal();
		}
	}

	function applyPreset(preset: 'existing' | 'template' | 'custom', templateId?: string) {
		stepError = null;
		categoryPreset = preset;
		if (preset === 'existing') {
			categories = seedFromExisting();
		} else if (preset === 'template') {
			const targetId = templateId ?? (selectedTemplateId || availableTemplates[0]?.id);
			selectedTemplateId = targetId ?? '';
			const found = availableTemplates.find((tpl) => tpl.id === targetId) ?? availableTemplates[0];
			if (found) {
				categories = found.categories.map((c) => ({
					id: uid('cat'),
					name: c.name,
					percentage: c.percentage,
					isSavings: Boolean(c.isSavings)
				}));
			}
		} else {
			categories = [{ id: uid('cat'), name: '', percentage: 100, isSavings: false }];
		}
	}

	function goNext() {
		stepError = null;
		if (step === 1) {
			const err = validatePayDay(payDay, getLocale());
			if (err) {
				stepError = err;
				return;
			}
			step = 2;
		} else if (step === 2) {
			const err = validateIncomeSources(sources, getLocale());
			if (err) {
				stepError = err;
				return;
			}
			step = 3;
		} else if (step === 3) {
			const err = validateCategories(
				categories.map((c) => ({
					name: c.name.trim(),
					percentage: Number(c.percentage),
					isSavings: c.isSavings
				})),
				getLocale()
			);
			if (err) {
				stepError = err;
				return;
			}
			step = 4;
		}
	}

	function goPrev() {
		stepError = null;
		if (step > 1) {
			step = (step - 1) as 1 | 2 | 3 | 4;
		}
	}

	function addSource() {
		stepError = null;
		sources = [...sources, { id: uid('src'), name: '', amount: '' }];
	}

	function removeSource(id: string) {
		if (sources.length <= 1) return;
		sources = sources.filter((s) => s.id !== id);
	}

	function addCategory() {
		stepError = null;
		categories = [...categories, { id: uid('cat'), name: '', percentage: '', isSavings: false }];
	}

	function removeCategory(id: string) {
		if (categories.length <= 1) return;
		categories = categories.filter((c) => c.id !== id);
	}

	function toggleSavings(id: string) {
		categories = categories.map((c) => (c.id === id ? { ...c, isSavings: !c.isSavings } : c));
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if isOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
		role="presentation"
		data-testid="activate-income-wizard-modal"
	>
		<div
			transition:fade={{ duration: 180 }}
			class="fixed inset-0 bg-obsidian/70 backdrop-blur-sm"
			onclick={closeModal}
			aria-hidden="true"
		></div>

		<div
			bind:this={modalEl}
			role="dialog"
			aria-modal="true"
			aria-labelledby="activate-wizard-title"
			transition:scale={{ start: 0.96, duration: 180 }}
			class="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-fog bg-paper shadow-2xl dark:border-dark-border dark:bg-dark-surface"
		>
			<!-- Header -->
			<div
				class="flex items-start justify-between gap-4 border-b border-fog bg-linen-mist/30 p-5 sm:p-6 dark:border-dark-border dark:bg-dark-card/50"
			>
				<div>
					<div
						class="mb-2 inline-flex items-center gap-1.5 rounded-full bg-linen-mist px-2.5 py-0.5 text-xs font-bold text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={Coins01Icon} size={13} />
						<span>{t('incomes.activateWizard.stepBadge', { step, total: 4 })}</span>
					</div>
					<h2
						id="activate-wizard-title"
						class="text-xl font-black tracking-tight text-obsidian sm:text-2xl dark:text-paper"
					>
						{#if step === 1}
							{t('incomes.activateWizard.step1Title')}
						{:else if step === 2}
							{t('incomes.activateWizard.step2Title')}
						{:else if step === 3}
							{t('incomes.activateWizard.step3Title')}
						{:else}
							{t('incomes.activateWizard.step4Title')}
						{/if}
					</h2>
					<p class="mt-1 text-xs leading-relaxed text-slate sm:text-sm dark:text-pebble">
						{#if step === 1}
							{t('incomes.activateWizard.step1Desc')}
						{:else if step === 2}
							{t('incomes.activateWizard.step2Desc')}
						{:else if step === 3}
							{t('incomes.activateWizard.step3Desc')}
						{:else}
							{t('incomes.activateWizard.step4Desc')}
						{/if}
					</p>
				</div>

				<button
					type="button"
					disabled={isSubmitting}
					onclick={closeModal}
					aria-label={t('common.close')}
					class="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate transition hover:bg-fog hover:text-obsidian disabled:opacity-40 dark:text-pebble dark:hover:bg-dark-card dark:hover:text-paper"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={18} />
				</button>
			</div>

			<!-- Progress -->
			<div class="px-5 pt-4 sm:px-6">
				<ProgressBar value={step * 25} max={100} variant="lime" />
			</div>

			<!-- Body -->
			<form
				method="POST"
				action={actionUrl}
				use:enhance={({ cancel }) => {
					if (step !== 4) {
						cancel();
						goNext();
						return;
					}
					stepError = null;
					isSubmitting = true;
					return async ({ result, update }) => {
						isSubmitting = false;
						if (result.type === 'success') {
							const confirmedTotal = Number(
								(result.data as Record<string, unknown> | undefined)?.totalIncome ?? totalIncome
							);
							isOpen = false;
							onClose?.();
							notifyMilestone(
								t('notifications.toast.incomeActivatedTitle'),
								t('notifications.toast.incomeActivatedDesc', {
									amount: formatRupiah(confirmedTotal)
								}),
								true
							);
						} else if (result.type === 'failure') {
							stepError =
								((result.data as Record<string, unknown> | undefined)?.error as
									string | undefined) ?? t('common.error');
						}
						await update({ reset: false });
					};
				}}
				class="flex flex-1 flex-col overflow-hidden"
			>
				<input type="hidden" name="payDay" value={payDay} />
				<input type="hidden" name="incomeSources" value={serializedSources} />
				<input type="hidden" name="categories" value={serializedCategories} />

				<div class="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
					{#if stepError}
						<div
							role="alert"
							class="rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-3 text-xs font-semibold text-alarm-red"
						>
							{stepError}
						</div>
					{/if}

					{#if step === 1}
						<!-- Step 1: Tanggal Gajian -->
						<div class="space-y-4">
							<div class="space-y-2">
								<p class="text-xs font-semibold text-slate dark:text-pebble">
									{t('onboarding.quickPayDayLabel')}
								</p>
								<div class="flex flex-wrap gap-2">
									{#each popularPayDays as day (day)}
										<button
											type="button"
											onclick={() => {
												payDay = day;
												stepError = null;
											}}
											class="cursor-pointer rounded-full border px-4 py-1.5 text-xs font-semibold transition {Number(
												payDay
											) === day
												? 'border-forest-ink bg-forest-ink text-paper dark:border-lime-voltage dark:bg-lime-voltage dark:text-forest-ink'
												: 'border-pebble bg-paper text-charcoal hover:border-forest-ink dark:border-dark-border dark:bg-dark-card dark:text-linen-mist'}"
										>
											{t('onboarding.payDayButton', { day })}
										</button>
									{/each}
								</div>
							</div>

							<div class="max-w-xs space-y-1.5">
								<label
									for="wizard-payday-input"
									class="block text-xs font-semibold text-charcoal dark:text-linen-mist"
								>
									{t('onboarding.payDayInputLabel')}
								</label>
								<input
									id="wizard-payday-input"
									type="number"
									min="1"
									max="31"
									bind:value={payDay}
									class="w-full rounded-[10px] border border-pebble bg-paper px-3.5 py-2.5 text-sm text-obsidian focus:border-forest-ink focus:ring-1 focus:ring-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-card dark:text-paper dark:focus:border-lime-voltage"
								/>
								<p class="text-xs text-slate dark:text-pebble">
									{t('onboarding.payDayInputHelp')}
								</p>
							</div>

							{#if datePreview}
								<div
									class="flex items-start gap-2.5 rounded-[10px] border border-forest-ink/15 bg-linen-mist/40 p-3.5 text-xs text-forest-ink dark:border-lime-voltage/25 dark:bg-spruce/25 dark:text-linen-mist"
								>
									<HugeiconsIcon
										icon={Calendar01Icon}
										size={16}
										class="mt-0.5 shrink-0 text-forest-ink dark:text-lime-voltage"
									/>
									<div class="space-y-1">
										<p class="font-bold">
											{t('incomes.activateWizard.periodPreviewTitle')}
										</p>
										<p>
											{t('incomes.activateWizard.periodPreviewRange', {
												start: formatDate(datePreview.newStartDate, getLocale()),
												end: formatDate(datePreview.newEndDate, getLocale())
											})}
										</p>
									</div>
								</div>
							{/if}
						</div>
					{:else if step === 2}
						<!-- Step 2: Sumber Pemasukan -->
						<div class="space-y-3">
							{#each sources as source, index (source.id)}
								<div
									class="rounded-[10px] border border-fog bg-fog/30 p-3.5 dark:border-dark-border dark:bg-dark-card/40"
								>
									<div class="mb-2 flex items-center justify-between">
										<span
											class="text-[11px] font-bold tracking-wide text-forest-ink uppercase dark:text-lime-voltage"
										>
											{t('onboarding.sourceItemLabel', { index: index + 1 })}
										</span>
										{#if sources.length > 1}
											<button
												type="button"
												onclick={() => removeSource(source.id)}
												aria-label={t('onboarding.deleteSourceAria', {
													name: source.name || t('onboarding.incomeNameLabel')
												})}
												class="cursor-pointer rounded-full p-1 text-slate hover:bg-alarm-red/10 hover:text-alarm-red"
											>
												<HugeiconsIcon icon={Delete02Icon} size={15} />
											</button>
										{/if}
									</div>

									<div class="grid gap-3 sm:grid-cols-2">
										<div>
											<label
												for={`wizard-src-name-${source.id}`}
												class="block text-xs font-medium text-charcoal dark:text-linen-mist"
											>
												{t('onboarding.incomeNameLabel')}
											</label>
											<input
												id={`wizard-src-name-${source.id}`}
												type="text"
												bind:value={source.name}
												placeholder={t('onboarding.incomeNamePlaceholder')}
												class="mt-1 w-full rounded-[10px] border border-pebble bg-paper px-3 py-2 text-sm text-obsidian focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper dark:focus:border-lime-voltage"
											/>
										</div>
										<div>
											<label
												for={`wizard-src-amount-${source.id}`}
												class="block text-xs font-medium text-charcoal dark:text-linen-mist"
											>
												{t('onboarding.incomeAmountLabel')}
											</label>
											<input
												id={`wizard-src-amount-${source.id}`}
												type="number"
												min="1"
												bind:value={source.amount}
												placeholder={t('onboarding.incomeAmountPlaceholder')}
												class="mt-1 w-full rounded-[10px] border border-pebble bg-paper px-3 py-2 text-sm text-obsidian tabular-nums focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper dark:focus:border-lime-voltage"
											/>
										</div>
									</div>
								</div>
							{/each}

							<button
								type="button"
								onclick={addSource}
								class="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-dashed border-pebble py-2.5 text-xs font-bold text-forest-ink transition hover:border-forest-ink hover:bg-linen-mist/30 dark:border-dark-border dark:text-lime-voltage dark:hover:border-lime-voltage"
							>
								<HugeiconsIcon icon={Add01Icon} size={15} />
								<span>{t('onboarding.addSourceButton')}</span>
							</button>

							<div
								class="flex items-center justify-between rounded-[10px] border border-lime-voltage/50 bg-linen-mist/50 p-4 dark:border-lime-voltage/35 dark:bg-spruce/30"
							>
								<div>
									<span
										class="text-xs font-bold tracking-wider text-forest-ink uppercase dark:text-lime-voltage"
									>
										{t('onboarding.totalIncomeLabel')}
									</span>
									<p class="text-xs text-slate dark:text-pebble">
										{t('onboarding.totalIncomeSourcesCount', { count: sources.length })}
									</p>
								</div>
								<span
									class="text-xl font-black text-forest-ink tabular-nums sm:text-2xl dark:text-lime-voltage"
								>
									{formatRupiah(totalIncome)}
								</span>
							</div>
						</div>
					{:else if step === 3}
						<!-- Step 3: Konfirmasi Kategori & Persentase -->
						<div class="space-y-4">
							<div class="flex flex-wrap gap-2">
								{#if existingCategories.length > 0}
									<button
										type="button"
										onclick={() => applyPreset('existing')}
										class="cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition {categoryPreset ===
										'existing'
											? 'border-forest-ink bg-forest-ink text-paper dark:border-lime-voltage dark:bg-lime-voltage dark:text-forest-ink'
											: 'border-pebble bg-paper text-charcoal hover:border-forest-ink dark:border-dark-border dark:bg-dark-card dark:text-linen-mist'}"
									>
										{t('incomes.activateWizard.presetExisting')}
									</button>
								{/if}
								{#each availableTemplates as tpl (tpl.id)}
									<button
										type="button"
										onclick={() => applyPreset('template', tpl.id)}
										class="cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition {categoryPreset ===
											'template' && selectedTemplateId === tpl.id
											? 'border-forest-ink bg-forest-ink text-paper dark:border-lime-voltage dark:bg-lime-voltage dark:text-forest-ink'
											: 'border-pebble bg-paper text-charcoal hover:border-forest-ink dark:border-dark-border dark:bg-dark-card dark:text-linen-mist'}"
									>
										{tpl.name}
									</button>
								{/each}
								<button
									type="button"
									onclick={() => applyPreset('custom')}
									class="cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition {categoryPreset ===
									'custom'
										? 'border-forest-ink bg-forest-ink text-paper dark:border-lime-voltage dark:bg-lime-voltage dark:text-forest-ink'
										: 'border-pebble bg-paper text-charcoal hover:border-forest-ink dark:border-dark-border dark:bg-dark-card dark:text-linen-mist'}"
								>
									{t('incomes.activateWizard.presetCustom')}
								</button>
							</div>

							<div class="space-y-3">
								{#each categories as cat, index (cat.id)}
									<div
										class="rounded-[10px] border border-fog bg-fog/30 p-3.5 dark:border-dark-border dark:bg-dark-card/40"
									>
										<div class="mb-2 flex items-center justify-between">
											<span
												class="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-forest-ink uppercase dark:text-lime-voltage"
											>
												<HugeiconsIcon icon={Layers01Icon} size={13} />
												<span>{t('onboarding.categoryItemLabel', { index: index + 1 })}</span>
											</span>
											{#if categories.length > 1}
												<button
													type="button"
													onclick={() => removeCategory(cat.id)}
													aria-label={t('onboarding.deleteCategoryAria', {
														name: cat.name || t('onboarding.categoryNameLabel')
													})}
													class="cursor-pointer rounded-full p-1 text-slate hover:bg-alarm-red/10 hover:text-alarm-red"
												>
													<HugeiconsIcon icon={Delete02Icon} size={15} />
												</button>
											{/if}
										</div>

										<div class="grid gap-3 sm:grid-cols-2">
											<div>
												<label
													for={`wizard-cat-name-${cat.id}`}
													class="block text-xs font-medium text-charcoal dark:text-linen-mist"
												>
													{t('onboarding.categoryNameLabel')}
												</label>
												<input
													id={`wizard-cat-name-${cat.id}`}
													type="text"
													bind:value={cat.name}
													placeholder={t('onboarding.categoryNamePlaceholder')}
													class="mt-1 w-full rounded-[10px] border border-pebble bg-paper px-3 py-2 text-sm text-obsidian focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper dark:focus:border-lime-voltage"
												/>
											</div>
											<div>
												<label
													for={`wizard-cat-pct-${cat.id}`}
													class="block text-xs font-medium text-charcoal dark:text-linen-mist"
												>
													{t('onboarding.categoryPercentageLabel')}
												</label>
												<input
													id={`wizard-cat-pct-${cat.id}`}
													type="number"
													step="any"
													min="0.1"
													max="100"
													bind:value={cat.percentage}
													placeholder="50"
													class="mt-1 w-full rounded-[10px] border border-pebble bg-paper px-3 py-2 text-sm text-obsidian tabular-nums focus:border-forest-ink focus:outline-none dark:border-dark-border dark:bg-dark-surface dark:text-paper dark:focus:border-lime-voltage"
												/>
												{#if Number(cat.percentage) > 0}
													<p class="mt-0.5 text-[11px] text-slate dark:text-pebble">
														{t('onboarding.estimatedAmount', {
															amount: formatRupiah((totalIncome * Number(cat.percentage)) / 100)
														})}
													</p>
												{/if}
											</div>
										</div>

										<label
											for={`wizard-cat-savings-${cat.id}`}
											class="mt-2.5 flex cursor-pointer items-center gap-2 border-t border-fog/60 pt-2.5 text-xs font-semibold text-charcoal select-none dark:border-dark-border/60 dark:text-linen-mist"
										>
											<input
												id={`wizard-cat-savings-${cat.id}`}
												type="checkbox"
												checked={cat.isSavings}
												onchange={() => toggleSavings(cat.id)}
												class="h-4 w-4 rounded border-pebble text-forest-ink focus:ring-forest-ink dark:border-dark-border dark:focus:ring-lime-voltage"
											/>
											<HugeiconsIcon
												icon={PiggyBankIcon}
												size={14}
												class="text-spruce dark:text-lime-voltage"
											/>
											<span>{t('onboarding.markSavingsLabel')}</span>
										</label>
									</div>
								{/each}
							</div>

							<button
								type="button"
								onclick={addCategory}
								class="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-dashed border-pebble py-2.5 text-xs font-bold text-forest-ink transition hover:border-forest-ink hover:bg-linen-mist/30 dark:border-dark-border dark:text-lime-voltage dark:hover:border-lime-voltage"
							>
								<HugeiconsIcon icon={Add01Icon} size={15} />
								<span>{t('onboarding.addCategoryButton')}</span>
							</button>

							<div
								class="rounded-[10px] border p-4 {isExactly100
									? 'border-lime-voltage/60 bg-linen-mist/60 dark:border-lime-voltage/35 dark:bg-spruce/30'
									: 'border-alarm-red/40 bg-alarm-red/10'}"
							>
								<div class="flex items-center justify-between text-xs font-bold">
									<span
										class={isExactly100
											? 'text-forest-ink dark:text-lime-voltage'
											: 'text-alarm-red'}
									>
										{t('onboarding.totalAllocationLabel')}
									</span>
									<span
										class="tabular-nums {isExactly100
											? 'text-forest-ink dark:text-lime-voltage'
											: 'text-alarm-red'}"
									>
										{totalPercentage}% / 100%
									</span>
								</div>
								<ProgressBar
									value={Math.min(100, totalPercentage)}
									max={100}
									variant={isExactly100 ? 'lime' : 'danger'}
									class="mt-2"
								/>
							</div>
						</div>
					{:else}
						<!-- Step 4: Ringkasan Perubahan -->
						<div class="space-y-4">
							<div
								class="rounded-[10px] border border-fog bg-fog/30 p-4 text-xs leading-relaxed text-charcoal dark:border-dark-border dark:bg-dark-card/50 dark:text-linen-mist"
							>
								<div class="mb-2 flex items-center gap-2 font-bold text-obsidian dark:text-paper">
									<HugeiconsIcon
										icon={InformationCircleIcon}
										size={16}
										class="text-forest-ink dark:text-lime-voltage"
									/>
									<span>{t('incomes.activateWizard.summaryNoticeTitle')}</span>
								</div>
								<ul class="list-disc space-y-1.5 pl-5">
									{#if datePreview}
										<li>
											{t('incomes.activateWizard.summaryPeriodRange', {
												start: formatDate(datePreview.newStartDate, getLocale()),
												end: formatDate(datePreview.newEndDate, getLocale()),
												day: datePreview.payDay
											})}
										</li>
									{/if}
									<li>
										{currentExpenseCount > 0
											? t('incomes.activateWizard.summaryOldPeriodSaved', {
													count: currentExpenseCount,
													end: datePreview
														? formatDate(datePreview.oldPeriodEndDate, getLocale())
														: ''
												})
											: t('incomes.activateWizard.summaryOldPeriodReplaced')}
									</li>
									<li>{t('incomes.activateWizard.summaryHMinusOneRule')}</li>
								</ul>
							</div>

							<div class="grid gap-3 sm:grid-cols-2">
								<div
									class="rounded-[10px] border border-fog bg-paper p-3.5 dark:border-dark-border dark:bg-dark-card"
								>
									<span class="text-[11px] font-semibold text-slate dark:text-pebble">
										{t('dashboard.totalIncome')}
									</span>
									<p
										class="mt-1 text-lg font-black text-forest-ink tabular-nums dark:text-lime-voltage"
									>
										{formatRupiah(totalIncome)}
									</p>
								</div>
								<div
									class="rounded-[10px] border border-fog bg-paper p-3.5 dark:border-dark-border dark:bg-dark-card"
								>
									<span class="text-[11px] font-semibold text-slate dark:text-pebble">
										{t('settings.payDayLabel')}
									</span>
									<p class="mt-1 text-lg font-black text-obsidian dark:text-paper">
										{t('onboarding.payDayButton', { day: payDay })}
									</p>
								</div>
							</div>

							<div
								class="rounded-[10px] border border-fog bg-paper p-4 dark:border-dark-border dark:bg-dark-card"
							>
								<h3
									class="mb-2.5 text-xs font-bold tracking-wider text-slate uppercase dark:text-pebble"
								>
									{t('incomes.activateWizard.summaryCategoriesHeading')}
								</h3>
								<ul class="divide-y divide-fog/70 dark:divide-dark-border/70">
									{#each categories as cat (cat.id)}
										<li class="flex items-center justify-between py-2 text-xs">
											<span class="font-semibold text-obsidian dark:text-paper">
												{cat.name} ({cat.percentage}%)
												{#if cat.isSavings}
													<span
														class="ml-1 rounded-full bg-spruce/15 px-1.5 py-0.5 text-[10px] font-bold text-spruce dark:bg-lime-voltage/20 dark:text-lime-voltage"
													>
														{t('categories.savingsBadge')}
													</span>
												{/if}
											</span>
											<span class="font-bold text-forest-ink tabular-nums dark:text-lime-voltage">
												{formatRupiah((totalIncome * Number(cat.percentage)) / 100)}
											</span>
										</li>
									{/each}
								</ul>
							</div>
						</div>
					{/if}
				</div>

				<!-- Footer Controls -->
				<div
					class="flex items-center justify-between gap-3 border-t border-fog bg-paper p-4 sm:p-5 dark:border-dark-border dark:bg-dark-surface"
				>
					{#if step > 1}
						<Button
							type="button"
							variant="secondary"
							size="md"
							onclick={goPrev}
							disabled={isSubmitting}
						>
							<HugeiconsIcon icon={ArrowLeft02Icon} size={16} />
							<span>{t('onboarding.prevButton')}</span>
						</Button>
					{:else}
						<Button
							type="button"
							variant="secondary"
							size="md"
							onclick={closeModal}
							disabled={isSubmitting}
						>
							{t('common.cancel')}
						</Button>
					{/if}

					{#if step < 4}
						<Button
							type="button"
							variant="primary"
							size="md"
							onclick={goNext}
							disabled={step === 3 && !isExactly100}
						>
							<span>{t('onboarding.tutorial.next')}</span>
							<HugeiconsIcon icon={ArrowRight02Icon} size={16} />
						</Button>
					{:else}
						<Button
							type="submit"
							variant="primary"
							size="md"
							disabled={isSubmitting}
							data-testid="activate-income-submit-btn"
						>
							<HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} />
							<span>
								{isSubmitting ? t('incomes.saving') : t('incomes.activateWizard.confirmButton')}
							</span>
						</Button>
					{/if}
				</div>
			</form>
		</div>
	</div>
{/if}
