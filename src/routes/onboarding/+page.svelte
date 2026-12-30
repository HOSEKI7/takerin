<script lang="ts">
	import { untrack } from 'svelte';
	import type { PageProps } from './$types.js';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { t, getLocale } from '#lib/i18n/index.js';
	import Button from '#lib/components/Button.svelte';
	import Input from '#lib/components/Input.svelte';
	import Card from '#lib/components/Card.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import BrandLogo from '#lib/components/BrandLogo.svelte';
	import OnboardingTutorial from '#lib/components/OnboardingTutorial.svelte';
	import {
		validatePayDay,
		validateIncomeSources,
		validateCategories,
		calculateTotalIncome,
		formatRupiah,
		formatDate
	} from '#lib/validation/onboarding.js';
	import {
		getDefaultNoIncomeCategories,
		previewModeSwitchDates,
		validateNoIncomeCategories,
		type IncomeMode
	} from '#lib/validation/income-mode.js';
	import { formatDateISOInTimeZone, DEFAULT_TIMEZONE } from '#lib/validation/period.js';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Calendar01Icon,
		Add01Icon,
		Delete02Icon,
		ArrowRight02Icon,
		ArrowLeft02Icon,
		CheckmarkCircle02Icon,
		MoneySavingJarIcon,
		Layers01Icon,
		PieChart01Icon,
		PiggyBankIcon,
		InformationCircleIcon
	} from '@hugeicons/core-free-icons';

	let { data, form }: PageProps = $props();

	let incomeMode = $state<IncomeMode>('with_income');
	const isNoIncome = $derived(incomeMode === 'no_income');
	const todayISO = formatDateISOInTimeZone(new Date(), DEFAULT_TIMEZONE);
	const noIncomePreview = $derived(previewModeSwitchDates(todayISO, 1));

	// Step tracking: 1 = Tanggal Gajian / Status, 2 = Sumber Pemasukan, 3 = Template Kategori, 4 = Customize Kategori
	let currentStep = $state<1 | 2 | 3 | 4>(1);

	// Step 1: Tanggal Gajian
	let payDay = $state<number | string>(untrack(() => data.userSettings?.payDay ?? 25));
	let step1Error = $state<string>('');

	// Step 2: Sumber Pemasukan
	interface IncomeSourceState {
		id: string;
		name: string;
		amount: number | string;
	}

	let incomeSources = $state<IncomeSourceState[]>(
		untrack(() =>
			data.incomeSources && data.incomeSources.length > 0
				? data.incomeSources.map((s) => ({
						id: s.id,
						name: s.name,
						amount: s.amount
					}))
				: [{ id: 'src-1', name: t('onboarding.defaultIncomeName'), amount: '' }]
		)
	);
	let step2Error = $state<string>('');

	// Step 3 & 4: Template Kategori & Customization
	interface CategoryItemState {
		id: string;
		name: string;
		percentage: number | string;
		isSavings: boolean;
	}

	let selectedTemplate = $state<string>('50/30/20');
	let lastLoadedTemplate = $state<string>('');

	// System presets fallback
	const fallbackPresets: Record<
		string,
		Array<{ name: string; percentage: number; isSavings: boolean }>
	> = {
		'50/30/20': [
			{ name: 'Kebutuhan', percentage: 50, isSavings: false },
			{ name: 'Keinginan', percentage: 30, isSavings: false },
			{ name: 'Tabungan & Investasi', percentage: 20, isSavings: true }
		],
		'6 Toples': [
			{ name: 'Kebutuhan Hidup', percentage: 55, isSavings: false },
			{ name: 'Tabungan Jangka Panjang', percentage: 10, isSavings: true },
			{ name: 'Investasi Finansial', percentage: 10, isSavings: true },
			{ name: 'Pendidikan', percentage: 10, isSavings: false },
			{ name: 'Hiburan', percentage: 10, isSavings: false },
			{ name: 'Berbagi / Donasi', percentage: 5, isSavings: false }
		],
		Custom: [
			{ name: 'Kebutuhan', percentage: 70, isSavings: false },
			{ name: 'Tabungan & Investasi', percentage: 30, isSavings: true }
		]
	};

	let categories = $state<CategoryItemState[]>(
		fallbackPresets['50/30/20'].map((c, i) => ({
			id: `cat-${i + 1}`,
			name: c.name,
			percentage: c.percentage,
			isSavings: c.isSavings
		}))
	);

	let step4Error = $state<string>('');
	let isSubmitting = $state(false);
	let showTutorial = $state(false);

	function handleExitTutorial() {
		goto(resolve('/(app)/dashboard'));
	}

	// Derived calculations
	const totalIncome = $derived(calculateTotalIncome(incomeSources));

	const totalPercentage = $derived(
		categories.reduce((acc, cat) => {
			const p = Number(cat.percentage);
			return acc + (Number.isNaN(p) ? 0 : p);
		}, 0)
	);

	const serializedIncomeSources = $derived(
		JSON.stringify(
			incomeSources.map((s) => ({
				name: s.name.trim(),
				amount: Number(s.amount)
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

	const popularPayDays = [1, 15, 25, 28, 30];

	function handleSelectQuickPayDay(day: number) {
		payDay = day;
		step1Error = '';
	}

	function handleNextToStep2() {
		step1Error = '';
		const error = validatePayDay(payDay, getLocale());
		if (error) {
			step1Error = error;
			return;
		}
		currentStep = 2;
	}

	function handleBackToStep1() {
		step2Error = '';
		currentStep = 1;
	}

	function handleAddSource() {
		step2Error = '';
		incomeSources = [
			...incomeSources,
			{
				id: 'src-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
				name: '',
				amount: ''
			}
		];
	}

	function handleRemoveSource(index: number) {
		if (incomeSources.length <= 1) {
			step2Error = t('onboarding.minOneSource');
			return;
		}
		step2Error = '';
		incomeSources = incomeSources.filter((_, i) => i !== index);
	}

	function handleNextToStep3() {
		step2Error = '';
		const error = validateIncomeSources(incomeSources, getLocale());
		if (error) {
			step2Error = error;
			return;
		}
		currentStep = 3;
	}

	function handleBackToStep2() {
		currentStep = 2;
	}

	function getTemplateCategories(templateKey: string) {
		const dbTemplate = data.categoryTemplates?.find(
			(t) => t.name.toLowerCase() === templateKey.toLowerCase()
		);
		if (dbTemplate && dbTemplate.categories && dbTemplate.categories.length > 0) {
			return dbTemplate.categories;
		}
		return fallbackPresets[templateKey] ?? fallbackPresets['50/30/20'];
	}

	function handleSelectTemplate(key: string) {
		selectedTemplate = key;
	}

	function handleNextToStep4() {
		if (lastLoadedTemplate !== selectedTemplate) {
			const preset = getTemplateCategories(selectedTemplate);
			categories = preset.map((c, i) => ({
				id: `cat-${Date.now()}-${i + 1}`,
				name: c.name,
				percentage: c.percentage,
				isSavings: Boolean(c.isSavings)
			}));
			lastLoadedTemplate = selectedTemplate;
		}
		step4Error = '';
		currentStep = 4;
	}

	function handleSelectNoIncomeMode() {
		incomeMode = 'no_income';
		step1Error = '';
		step2Error = '';
		step4Error = '';
		const defaults = getDefaultNoIncomeCategories(getLocale());
		categories = defaults.map((c, i) => ({
			id: `cat-ni-${Date.now()}-${i + 1}`,
			name: c.name,
			percentage: 0,
			isSavings: false
		}));
	}

	function handleSelectWithIncomeMode() {
		incomeMode = 'with_income';
		step1Error = '';
		step4Error = '';
		currentStep = 1;
	}

	function handleApplyTemplateNamesNoIncome(templateName: string) {
		const preset = getTemplateCategories(templateName);
		categories = preset.map((c, i) => ({
			id: `cat-ni-${Date.now()}-${i + 1}`,
			name: c.name,
			percentage: 0,
			isSavings: false
		}));
		step4Error = '';
	}

	function handleNextFromNoIncomeStep1() {
		step1Error = '';
		step4Error = '';
		currentStep = 4;
	}

	function handleBackToStep3() {
		step4Error = '';
		currentStep = isNoIncome ? 1 : 3;
	}

	function handleAddCategory() {
		step4Error = '';
		categories = [
			...categories,
			{
				id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
				name: '',
				percentage: '',
				isSavings: false
			}
		];
	}

	function handleRemoveCategory(index: number) {
		if (categories.length <= 1) {
			step4Error = t('onboarding.minOneCategory');
			return;
		}
		step4Error = '';
		categories = categories.filter((_, i) => i !== index);
	}

	function handleToggleSavings(index: number) {
		categories = categories.map((cat, i) =>
			i === index ? { ...cat, isSavings: !cat.isSavings } : cat
		);
	}

	function validateAndPrepareSubmit(event: { cancel: () => void }) {
		step4Error = '';

		if (isNoIncome) {
			const noIncomeError = validateNoIncomeCategories(categories, getLocale());
			if (noIncomeError) {
				step4Error = noIncomeError;
				event.cancel();
				return;
			}
			isSubmitting = true;
			return;
		}

		const payError = validatePayDay(payDay, getLocale());
		if (payError) {
			currentStep = 1;
			step1Error = payError;
			event.cancel();
			return;
		}

		const sourcesError = validateIncomeSources(incomeSources, getLocale());
		if (sourcesError) {
			currentStep = 2;
			step2Error = sourcesError;
			event.cancel();
			return;
		}

		const categoriesFormatted = categories.map((c) => ({
			name: c.name.trim(),
			percentage: Number(c.percentage),
			isSavings: c.isSavings
		}));

		const catError = validateCategories(categoriesFormatted, getLocale());
		if (catError) {
			step4Error = catError;
			event.cancel();
			return;
		}

		isSubmitting = true;
	}

	const progressInfo = $derived.by(() => {
		if (isNoIncome) {
			return currentStep === 1
				? { value: 50, label: t('onboarding.noIncome.progress1') }
				: { value: 100, label: t('onboarding.noIncome.progress2') };
		}
		switch (currentStep) {
			case 1:
				return { value: 25, label: t('onboarding.progress1') };
			case 2:
				return { value: 50, label: t('onboarding.progress2') };
			case 3:
				return { value: 75, label: t('onboarding.progress3') };
			case 4:
				return { value: 100, label: t('onboarding.progress4') };
		}
	});

	// Prepared template list for Step 3
	const availableTemplates = $derived.by(() => {
		const dbList =
			data.categoryTemplates && data.categoryTemplates.length > 0
				? data.categoryTemplates
				: [
						{
							id: 'tpl_50_30_20',
							name: '50/30/20',
							description: t('onboarding.tpl503020Desc'),
							categories: fallbackPresets['50/30/20']
						},
						{
							id: 'tpl_6_toples',
							name: '6 Toples',
							description: t('onboarding.tpl6ToplesDesc'),
							categories: fallbackPresets['6 Toples']
						}
					];

		return [
			...dbList,
			{
				id: 'tpl_custom',
				name: 'Custom',
				description: t('onboarding.tplCustomDesc'),
				categories: fallbackPresets['Custom']
			}
		];
	});
</script>

<div
	class="flex min-h-screen flex-col bg-paper font-sans text-charcoal transition-colors dark:bg-dark-surface dark:text-linen-mist"
>
	<!-- Header -->
	<header
		class="border-b border-fog bg-paper/80 px-6 py-4 backdrop-blur dark:border-dark-border dark:bg-dark-card/80"
	>
		<div class="mx-auto flex max-w-4xl items-center justify-between">
			<div class="flex items-center gap-3">
				<BrandLogo size="sm" />
				<span
					class="rounded-full bg-linen-mist px-2.5 py-0.5 text-xs font-semibold text-forest-ink dark:bg-spruce/60 dark:text-linen-mist"
				>
					Onboarding
				</span>
			</div>
			<ThemeToggle />
		</div>
	</header>

	<!-- Main Content -->
	<main class="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-8 sm:px-6">
		{#if showTutorial}
			<OnboardingTutorial {incomeMode} onfinish={handleExitTutorial} onskip={handleExitTutorial} />
		{:else}
			<!-- Progress Bar -->
			<div class="mb-6">
				<ProgressBar
					value={progressInfo.value}
					max={100}
					variant="lime"
					label={progressInfo.label}
					showValue={true}
				/>
			</div>

			<!-- Error alert from server if any -->
			{#if form?.errorMessage}
				<div
					role="alert"
					class="mb-6 rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-4 text-sm font-medium text-alarm-red"
				>
					{form.errorMessage}
				</div>
			{/if}

			<Card variant="default" padding="lg" class="shadow-md">
				{#if currentStep === 1}
					{#if isNoIncome}
						<!-- Step 1 (No-Income Mode): Confirmation & Reset Day 1 info -->
						<div class="space-y-6" data-testid="onboarding-no-income-step1">
							<div>
								<div
									class="mb-2 inline-flex items-center gap-2 rounded-full bg-linen-mist px-3 py-1 text-xs font-bold text-forest-ink dark:bg-spruce/50 dark:text-lime-voltage"
								>
									<HugeiconsIcon icon={Calendar01Icon} size={16} />
									<span>{t('onboarding.noIncome.step1Badge')}</span>
								</div>
								<h1 class="text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper">
									{t('onboarding.noIncome.step1Title')}
								</h1>
								<p class="mt-2 text-sm leading-relaxed text-slate dark:text-pebble">
									{t('onboarding.noIncome.step1Desc')}
								</p>
							</div>

							<div
								class="space-y-3 rounded-[10px] border border-forest-ink/15 bg-linen-mist/40 p-4 text-xs leading-relaxed text-charcoal sm:p-5 sm:text-sm dark:border-lime-voltage/25 dark:bg-spruce/25 dark:text-linen-mist"
							>
								<div
									class="flex items-center gap-2 font-bold text-forest-ink dark:text-lime-voltage"
								>
									<HugeiconsIcon icon={InformationCircleIcon} size={18} />
									<span>{t('onboarding.noIncome.howItWorksTitle')}</span>
								</div>
								<ul class="list-disc space-y-1.5 pl-5">
									<li>{t('onboarding.noIncome.howItWorks1')}</li>
									<li>
										{t('onboarding.noIncome.howItWorks2', {
											start: formatDate(noIncomePreview.newStartDate, getLocale()),
											end: formatDate(noIncomePreview.newEndDate, getLocale())
										})}
									</li>
									<li>{t('onboarding.noIncome.howItWorks3')}</li>
								</ul>
							</div>

							<div class="flex flex-col gap-3 pt-2">
								<Button
									type="button"
									variant="primary"
									size="md"
									class="w-full"
									data-testid="onboarding-no-income-next-btn"
									onclick={handleNextFromNoIncomeStep1}
								>
									<span>{t('onboarding.noIncome.nextToCategories')}</span>
									<HugeiconsIcon icon={ArrowRight02Icon} size={18} />
								</Button>

								<button
									type="button"
									onclick={handleSelectWithIncomeMode}
									class="w-full cursor-pointer text-center text-xs font-semibold text-forest-ink underline underline-offset-4 hover:opacity-80 dark:text-lime-voltage"
								>
									{t('onboarding.noIncome.switchBackToWithIncome')}
								</button>
							</div>
						</div>
					{:else}
						<!-- Step 1: Set Tanggal Gajian -->
						<div class="space-y-6">
							<div>
								<div
									class="mb-2 inline-flex items-center gap-2 rounded-full bg-linen-mist px-3 py-1 text-xs font-bold text-forest-ink dark:bg-spruce/50 dark:text-lime-voltage"
								>
									<HugeiconsIcon icon={Calendar01Icon} size={16} />
									<span>{t('onboarding.step1Badge')}</span>
								</div>
								<h1 class="text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper">
									{t('onboarding.step1Title')}
								</h1>
								<p class="mt-2 text-sm leading-relaxed text-slate dark:text-pebble">
									{t('onboarding.step1Desc')}
								</p>
							</div>

							{#if step1Error}
								<div
									role="alert"
									class="rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-3.5 text-sm font-medium text-alarm-red"
								>
									{step1Error}
								</div>
							{/if}

							<!-- Quick Selection Buttons -->
							<div class="space-y-2">
								<p class="text-xs font-semibold text-slate dark:text-pebble">
									{t('onboarding.quickPayDayLabel')}
								</p>
								<div class="flex flex-wrap gap-2">
									{#each popularPayDays as day (day)}
										<button
											type="button"
											onclick={() => handleSelectQuickPayDay(day)}
											class="cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold transition {Number(
												payDay
											) === day
												? 'border-forest-ink bg-forest-ink text-paper dark:border-lime-voltage dark:bg-lime-voltage dark:text-forest-ink'
												: 'border-pebble bg-paper text-charcoal hover:border-forest-ink dark:border-dark-border dark:bg-dark-surface dark:text-linen-mist dark:hover:border-lime-voltage'}"
										>
											{t('onboarding.payDayButton', { day })}
										</button>
									{/each}
								</div>
							</div>

							<!-- Manual Input -->
							<form
								onsubmit={(e) => {
									e.preventDefault();
									handleNextToStep2();
								}}
								class="space-y-2"
							>
								<Input
									id="onboarding-payday"
									label={t('onboarding.payDayInputLabel')}
									type="number"
									min="1"
									max="31"
									placeholder="25"
									required
									bind:value={payDay}
								/>
								<p class="text-xs text-slate dark:text-pebble">
									{t('onboarding.payDayInputHelp')}
								</p>
							</form>

							<div class="space-y-4 pt-2">
								<Button
									type="button"
									variant="primary"
									size="md"
									class="w-full"
									onclick={handleNextToStep2}
								>
									<span>{t('onboarding.nextToIncome')}</span>
									<HugeiconsIcon icon={ArrowRight02Icon} size={18} />
								</Button>

								<div class="flex items-center gap-3">
									<div class="h-px flex-1 bg-fog dark:bg-dark-border"></div>
									<span class="text-xs font-medium text-slate dark:text-pebble">
										{t('common.or')}
									</span>
									<div class="h-px flex-1 bg-fog dark:bg-dark-border"></div>
								</div>

								<button
									type="button"
									data-testid="onboarding-choose-no-income-btn"
									onclick={handleSelectNoIncomeMode}
									class="w-full cursor-pointer rounded-[10px] border border-pebble/80 bg-fog/30 p-4 text-left transition hover:border-forest-ink hover:bg-linen-mist/30 dark:border-dark-border dark:bg-dark-card/50 dark:hover:border-lime-voltage dark:hover:bg-spruce/20"
								>
									<div class="flex items-center justify-between gap-2">
										<span class="text-sm font-bold text-obsidian dark:text-paper">
											{t('onboarding.noIncome.optionTitle')}
										</span>
										<HugeiconsIcon
											icon={ArrowRight02Icon}
											size={16}
											class="shrink-0 text-forest-ink dark:text-lime-voltage"
										/>
									</div>
									<p class="mt-1 text-xs leading-relaxed text-slate dark:text-pebble">
										{t('onboarding.noIncome.optionHelper')}
									</p>
								</button>
							</div>
						</div>
					{/if}
				{:else if currentStep === 2}
					<!-- Step 2: Input Sumber Pemasukan -->
					<div class="space-y-6">
						<div>
							<div
								class="mb-2 inline-flex items-center gap-2 rounded-full bg-linen-mist px-3 py-1 text-xs font-bold text-forest-ink dark:bg-spruce/50 dark:text-lime-voltage"
							>
								<span>{t('onboarding.step2Badge')}</span>
							</div>
							<h1 class="text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper">
								{t('onboarding.step2Title')}
							</h1>
							<p class="mt-2 text-sm leading-relaxed text-slate dark:text-pebble">
								{t('onboarding.step2Desc')}
							</p>
						</div>

						{#if step2Error}
							<div
								role="alert"
								class="rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-3.5 text-sm font-medium text-alarm-red"
							>
								{step2Error}
							</div>
						{/if}

						<!-- Income Sources List -->
						<div class="space-y-4">
							{#each incomeSources as source, index (source.id)}
								<div
									class="relative rounded-[10px] border border-fog bg-paper/60 p-4 transition dark:border-dark-border dark:bg-dark-card/60"
								>
									<div class="flex items-center justify-between pb-2">
										<span
											class="text-xs font-bold tracking-wide text-forest-ink uppercase dark:text-lime-voltage"
										>
											{t('onboarding.sourceItemLabel', { index: index + 1 })}
										</span>
										{#if incomeSources.length > 1}
											<button
												type="button"
												onclick={() => handleRemoveSource(index)}
												aria-label={t('onboarding.deleteSourceAria', {
													name: source.name || t('onboarding.incomeNameLabel')
												})}
												class="cursor-pointer text-xs font-semibold text-alarm-red hover:underline"
											>
												<HugeiconsIcon icon={Delete02Icon} size={16} />
											</button>
										{/if}
									</div>

									<div class="grid gap-3 sm:grid-cols-2">
										<Input
											id={`source-name-${index}`}
											label={t('onboarding.incomeNameLabel')}
											type="text"
											placeholder={t('onboarding.incomeNamePlaceholder')}
											required
											bind:value={source.name}
										/>

										<Input
											id={`source-amount-${index}`}
											label={t('onboarding.incomeAmountLabel')}
											type="number"
											min="1"
											placeholder={t('onboarding.incomeAmountPlaceholder')}
											required
											bind:value={source.amount}
											hint={source.amount && Number(source.amount) > 0
												? formatRupiah(source.amount)
												: undefined}
										/>
									</div>
								</div>
							{/each}

							<button
								type="button"
								onclick={handleAddSource}
								class="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-dashed border-forest-ink/30 bg-paper py-3 font-sans text-sm font-semibold text-forest-ink transition hover:border-forest-ink hover:bg-fog dark:border-lime-voltage/30 dark:bg-dark-surface dark:text-lime-voltage dark:hover:border-lime-voltage dark:hover:bg-dark-card"
							>
								<HugeiconsIcon icon={Add01Icon} size={18} />
								<span>{t('onboarding.addSourceButton')}</span>
							</button>
						</div>

						<!-- Total Monthly Income Display Card -->
						<div
							class="rounded-[10px] border border-lime-voltage/50 bg-linen-mist/60 p-5 dark:border-lime-voltage/40 dark:bg-spruce/30"
						>
							<span
								class="text-xs font-bold tracking-wider text-forest-ink uppercase dark:text-lime-voltage"
							>
								{t('onboarding.totalIncomeLabel')}
							</span>
							<div class="mt-1 flex items-baseline justify-between gap-2">
								<span
									class="text-2xl font-black text-forest-ink sm:text-3xl dark:text-lime-voltage"
								>
									{formatRupiah(totalIncome)}
								</span>
								<span class="text-xs text-slate dark:text-pebble">
									{t('onboarding.totalIncomeSourcesCount', { count: incomeSources.length })}
								</span>
							</div>
							<p class="mt-2 text-xs text-charcoal/80 dark:text-linen-mist/80">
								{t('onboarding.totalIncomeHelp')}
							</p>
						</div>

						<!-- Navigation Actions -->
						<div class="flex flex-col gap-3 pt-2 sm:flex-row">
							<Button
								type="button"
								variant="secondary"
								size="md"
								class="flex-1"
								onclick={handleBackToStep1}
							>
								<HugeiconsIcon icon={ArrowLeft02Icon} size={18} />
								<span>{t('onboarding.prevButton')}</span>
							</Button>

							<Button
								type="button"
								variant="primary"
								size="md"
								class="flex-1"
								onclick={handleNextToStep3}
								disabled={totalIncome <= 0}
							>
								<span>{t('onboarding.nextToTemplate')}</span>
								<HugeiconsIcon icon={ArrowRight02Icon} size={18} />
							</Button>
						</div>
					</div>
				{:else if currentStep === 3}
					<!-- Step 3: Pilih Template Kategori -->
					<div class="space-y-6">
						<div>
							<div
								class="mb-2 inline-flex items-center gap-2 rounded-full bg-linen-mist px-3 py-1 text-xs font-bold text-forest-ink dark:bg-spruce/50 dark:text-lime-voltage"
							>
								<HugeiconsIcon icon={PieChart01Icon} size={16} />
								<span>{t('onboarding.step3Badge')}</span>
							</div>
							<h1 class="text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper">
								{t('onboarding.step3Title')}
							</h1>
							<p class="mt-2 text-sm leading-relaxed text-slate dark:text-pebble">
								{t('onboarding.step3Desc')}
							</p>
						</div>

						<!-- Dynamic Template Options from D1 / Presets -->
						<div class="grid gap-4">
							{#each availableTemplates as tpl (tpl.id)}
								<button
									type="button"
									onclick={() => handleSelectTemplate(tpl.name)}
									class="group flex w-full cursor-pointer flex-col rounded-[10px] border p-5 text-left transition {selectedTemplate.toLowerCase() ===
									tpl.name.toLowerCase()
										? 'border-forest-ink bg-linen-mist/40 shadow-sm dark:border-lime-voltage dark:bg-spruce/30'
										: 'border-fog bg-paper hover:border-pebble dark:border-dark-border dark:bg-dark-card/60'}"
								>
									<div class="flex items-center justify-between">
										<div class="flex items-center gap-3">
											<div
												class="rounded-full bg-linen-mist p-2 text-forest-ink dark:bg-spruce dark:text-lime-voltage"
											>
												{#if tpl.name === '6 Toples'}
													<HugeiconsIcon icon={MoneySavingJarIcon} size={22} />
												{:else if tpl.name === 'Custom'}
													<HugeiconsIcon icon={Layers01Icon} size={22} />
												{:else}
													<HugeiconsIcon icon={PieChart01Icon} size={22} />
												{/if}
											</div>
											<div>
												<h2 class="text-lg font-black text-obsidian dark:text-paper">
													{tpl.name === 'Custom'
														? t('onboarding.customTemplateTitle')
														: t('onboarding.templateNamed', { name: tpl.name })}
												</h2>
												{#if tpl.description}
													<p class="text-xs text-slate dark:text-pebble">
														{tpl.description}
													</p>
												{/if}
											</div>
										</div>
										{#if selectedTemplate.toLowerCase() === tpl.name.toLowerCase()}
											<div class="text-forest-ink dark:text-lime-voltage">
												<HugeiconsIcon icon={CheckmarkCircle02Icon} size={24} />
											</div>
										{/if}
									</div>

									{#if tpl.categories && tpl.categories.length > 0}
										<div class="mt-4 flex flex-wrap gap-2">
											{#each tpl.categories as cat (cat.name)}
												<span
													class="rounded-full bg-forest-ink/10 px-2.5 py-1 text-xs font-semibold text-forest-ink dark:bg-lime-voltage/20 dark:text-lime-voltage"
												>
													{cat.name} ({cat.percentage}%)
												</span>
											{/each}
										</div>
									{/if}
								</button>
							{/each}
						</div>

						<!-- Navigation Actions -->
						<div class="flex flex-col gap-3 pt-2 sm:flex-row">
							<Button
								type="button"
								variant="secondary"
								size="md"
								class="flex-1"
								onclick={handleBackToStep2}
							>
								<HugeiconsIcon icon={ArrowLeft02Icon} size={18} />
								<span>{t('onboarding.prevButton')}</span>
							</Button>

							<Button
								type="button"
								variant="primary"
								size="md"
								class="flex-1"
								onclick={handleNextToStep4}
							>
								<span>{t('onboarding.nextToCategories')}</span>
								<HugeiconsIcon icon={ArrowRight02Icon} size={18} />
							</Button>
						</div>
					</div>
				{:else}
					<!-- Step 4: Customize Kategori & Submit -->
					<form
						method="POST"
						use:enhance={({ formData, cancel }) => {
							validateAndPrepareSubmit({ cancel });
							if (isSubmitting) {
								formData.set('incomeMode', incomeMode);
								formData.set('payDay', isNoIncome ? '1' : String(payDay));
								formData.set('incomeSources', isNoIncome ? '[]' : serializedIncomeSources);
								formData.set(
									'categories',
									isNoIncome
										? JSON.stringify(
												categories.map((c) => ({
													name: c.name.trim(),
													percentage: 0,
													isSavings: false
												}))
											)
										: serializedCategories
								);
							}
							return async ({ result, update }) => {
								isSubmitting = false;
								if (result.type === 'redirect') {
									showTutorial = true;
								} else {
									await update();
								}
							};
						}}
						class="space-y-6"
					>
						<input type="hidden" name="incomeMode" value={incomeMode} />
						<input type="hidden" name="payDay" value={isNoIncome ? 1 : payDay} />
						<input
							type="hidden"
							name="incomeSources"
							value={isNoIncome ? '[]' : serializedIncomeSources}
						/>
						<input
							type="hidden"
							name="categories"
							value={isNoIncome
								? JSON.stringify(
										categories.map((c) => ({
											name: c.name.trim(),
											percentage: 0,
											isSavings: false
										}))
									)
								: serializedCategories}
						/>

						<div>
							<div
								class="mb-2 inline-flex items-center gap-2 rounded-full bg-linen-mist px-3 py-1 text-xs font-bold text-forest-ink dark:bg-spruce/50 dark:text-lime-voltage"
							>
								<HugeiconsIcon icon={Layers01Icon} size={16} />
								<span>
									{isNoIncome ? t('onboarding.noIncome.step2Badge') : t('onboarding.step4Badge')}
								</span>
							</div>
							<h1 class="text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper">
								{isNoIncome ? t('onboarding.noIncome.step2Title') : t('onboarding.step4Title')}
							</h1>
							<p class="mt-2 text-sm leading-relaxed text-slate dark:text-pebble">
								{isNoIncome ? t('onboarding.noIncome.step2Desc') : t('onboarding.step4Desc')}
							</p>
						</div>

						{#if step4Error}
							<div
								role="alert"
								class="rounded-[10px] border border-alarm-red/30 bg-alarm-red/10 p-3.5 text-sm font-medium text-alarm-red"
							>
								{step4Error}
							</div>
						{/if}

						{#if isNoIncome}
							<div
								class="space-y-2 rounded-[10px] border border-fog bg-fog/30 p-3.5 dark:border-dark-border dark:bg-dark-card/50"
							>
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span class="text-xs font-semibold text-charcoal dark:text-linen-mist">
										{t('onboarding.noIncome.quickPresetsLabel')}
									</span>
									<span
										class="rounded-full bg-linen-mist px-2.5 py-0.5 text-[11px] font-bold text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
									>
										{t('incomeMode.resetDayOneBadge')}
									</span>
								</div>
								<div class="flex flex-wrap gap-2">
									<button
										type="button"
										onclick={handleSelectNoIncomeMode}
										class="cursor-pointer rounded-full border border-pebble bg-paper px-3 py-1 text-xs font-semibold text-charcoal hover:border-forest-ink dark:border-dark-border dark:bg-dark-surface dark:text-linen-mist"
									>
										{t('onboarding.noIncome.defaultPresetBtn')}
									</button>
									{#each availableTemplates.filter((tpl) => tpl.name !== 'Custom') as tpl (tpl.id)}
										<button
											type="button"
											onclick={() => handleApplyTemplateNamesNoIncome(tpl.name)}
											class="cursor-pointer rounded-full border border-pebble bg-paper px-3 py-1 text-xs font-semibold text-charcoal hover:border-forest-ink dark:border-dark-border dark:bg-dark-surface dark:text-linen-mist"
										>
											{tpl.name}
										</button>
									{/each}
								</div>
							</div>
						{:else}
							<!-- Income Summary Bar -->
							<div
								class="flex items-center justify-between rounded-[10px] border border-fog bg-paper/80 px-4 py-3 dark:border-dark-border dark:bg-dark-card/60"
							>
								<div>
									<span class="text-xs font-medium text-slate dark:text-pebble">
										{t('onboarding.totalIncomeLabel')}:
									</span>
									<p class="text-base font-extrabold text-forest-ink dark:text-lime-voltage">
										{formatRupiah(totalIncome)}
									</p>
								</div>
								<span
									class="rounded-full bg-linen-mist px-3 py-1 text-xs font-bold text-forest-ink dark:bg-spruce/60 dark:text-linen-mist"
								>
									{t('onboarding.payDayBadge', { day: payDay })}
								</span>
							</div>
						{/if}

						<!-- Categories List -->
						<div class="space-y-4">
							{#each categories as category, index (category.id)}
								<div
									class="relative rounded-[10px] border border-fog bg-paper/60 p-4 transition dark:border-dark-border dark:bg-dark-card/60"
								>
									<div class="flex items-center justify-between pb-2">
										<div class="flex items-center gap-2">
											<span
												class="text-xs font-bold tracking-wide text-forest-ink uppercase dark:text-lime-voltage"
											>
												{t('onboarding.categoryItemLabel', { index: index + 1 })}
											</span>
											{#if !isNoIncome && category.isSavings}
												<span
													class="inline-flex items-center gap-1 rounded-full bg-spruce/10 px-2 py-0.5 text-xs font-semibold text-spruce dark:bg-lime-voltage/20 dark:text-lime-voltage"
												>
													<HugeiconsIcon icon={PiggyBankIcon} size={12} />
													<span>{t('onboarding.savingsBadge')}</span>
												</span>
											{/if}
										</div>

										{#if categories.length > 1}
											<button
												type="button"
												onclick={() => handleRemoveCategory(index)}
												aria-label={t('onboarding.deleteCategoryAria', {
													name: category.name || t('onboarding.categoryNameLabel')
												})}
												class="cursor-pointer text-xs font-semibold text-alarm-red hover:underline"
											>
												<HugeiconsIcon icon={Delete02Icon} size={16} />
											</button>
										{/if}
									</div>

									<div class={isNoIncome ? '' : 'grid gap-3 sm:grid-cols-2'}>
										<Input
											id={`category-name-${index}`}
											label={t('onboarding.categoryNameLabel')}
											type="text"
											placeholder={t('onboarding.categoryNamePlaceholder')}
											required
											bind:value={category.name}
											disabled={isSubmitting}
										/>

										{#if !isNoIncome}
											<Input
												id={`category-percentage-${index}`}
												label={t('onboarding.categoryPercentageLabel')}
												type="number"
												step="any"
												min="0.1"
												max="100"
												placeholder="50"
												required
												bind:value={category.percentage}
												hint={category.percentage && Number(category.percentage) > 0
													? t('onboarding.estimatedAmount', {
															amount: formatRupiah(
																(totalIncome * Number(category.percentage)) / 100
															)
														})
													: undefined}
												disabled={isSubmitting}
											/>
										{/if}
									</div>

									{#if !isNoIncome}
										<!-- Savings Flag Toggle -->
										<div
											class="mt-3 flex items-center justify-between border-t border-fog/60 pt-3 dark:border-dark-border/60"
										>
											<label
												for={`category-savings-${index}`}
												class="flex cursor-pointer items-center gap-2 text-xs font-semibold text-charcoal select-none dark:text-linen-mist"
											>
												<input
													id={`category-savings-${index}`}
													type="checkbox"
													checked={category.isSavings}
													onchange={() => handleToggleSavings(index)}
													disabled={isSubmitting}
													class="h-4 w-4 rounded border-pebble text-forest-ink focus:ring-forest-ink dark:border-dark-border dark:focus:ring-lime-voltage"
												/>
												<span>{t('onboarding.markSavingsLabel')}</span>
											</label>
											<span class="text-xs text-slate dark:text-pebble">
												{category.isSavings
													? t('onboarding.savingsHint')
													: t('onboarding.expenseHint')}
											</span>
										</div>
									{/if}
								</div>
							{/each}

							<button
								type="button"
								onclick={handleAddCategory}
								disabled={isSubmitting}
								class="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-dashed border-forest-ink/30 bg-paper py-3 font-sans text-sm font-semibold text-forest-ink transition hover:border-forest-ink hover:bg-fog dark:border-lime-voltage/30 dark:bg-dark-surface dark:text-lime-voltage dark:hover:border-lime-voltage dark:hover:bg-dark-card"
							>
								<HugeiconsIcon icon={Add01Icon} size={18} />
								<span>{t('onboarding.addCategoryButton')}</span>
							</button>
						</div>

						{#if !isNoIncome}
							<!-- Total Percentage Meter Card -->
							<div
								class="rounded-[10px] border p-5 transition {Math.abs(totalPercentage - 100) < 0.001
									? 'border-lime-voltage/60 bg-linen-mist/60 dark:border-lime-voltage/40 dark:bg-spruce/30'
									: 'border-alarm-red/40 bg-alarm-red/10'}"
							>
								<div class="flex items-center justify-between pb-2">
									<span
										class="text-xs font-bold tracking-wider uppercase {Math.abs(
											totalPercentage - 100
										) < 0.001
											? 'text-forest-ink dark:text-lime-voltage'
											: 'text-alarm-red'}"
									>
										{t('onboarding.totalAllocationLabel')}
									</span>
									<span
										class="text-lg font-black {Math.abs(totalPercentage - 100) < 0.001
											? 'text-forest-ink dark:text-lime-voltage'
											: 'text-alarm-red'}"
									>
										{totalPercentage}% / 100%
									</span>
								</div>

								<ProgressBar
									value={totalPercentage}
									max={100}
									variant={Math.abs(totalPercentage - 100) < 0.001 ? 'lime' : 'danger'}
									class="my-1"
								/>

								<div class="mt-2 text-xs">
									{#if Math.abs(totalPercentage - 100) < 0.001}
										<p class="font-semibold text-forest-ink dark:text-lime-voltage">
											{t('onboarding.allocationExact')}
										</p>
									{:else if totalPercentage < 100}
										<p class="font-medium text-alarm-red">
											{t('onboarding.allocationUnder', {
												percent: Math.round((100 - totalPercentage) * 100) / 100
											})}
										</p>
									{:else}
										<p class="font-medium text-alarm-red">
											{t('onboarding.allocationOver', {
												percent: Math.round((totalPercentage - 100) * 100) / 100
											})}
										</p>
									{/if}
								</div>
							</div>
						{/if}

						<!-- Navigation Actions -->
						<div class="flex flex-col gap-3 pt-2 sm:flex-row">
							<Button
								type="button"
								variant="secondary"
								size="md"
								class="flex-1"
								onclick={handleBackToStep3}
								disabled={isSubmitting}
							>
								<HugeiconsIcon icon={ArrowLeft02Icon} size={18} />
								<span>{t('onboarding.prevButton')}</span>
							</Button>

							<Button
								type="submit"
								variant="primary"
								size="md"
								class="flex-1"
								data-testid="onboarding-finish-btn"
								disabled={isSubmitting ||
									(!isNoIncome && Math.abs(totalPercentage - 100) >= 0.001) ||
									(isNoIncome && categories.length === 0)}
							>
								{isSubmitting ? t('onboarding.savingAndPreparing') : t('onboarding.finishAndStart')}
							</Button>
						</div>
					</form>
				{/if}
			</Card>
		{/if}
	</main>
</div>
