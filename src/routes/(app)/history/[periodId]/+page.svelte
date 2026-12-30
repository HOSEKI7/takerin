<script lang="ts">
	import type { PageProps } from './$types.js';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import ExpenseFilterBar from '#lib/components/ExpenseFilterBar.svelte';
	import { resolve } from '$app/paths';
	import { formatRupiah, formatDate } from '#lib/validation/onboarding.js';
	import { serializeCategoryIds, type ExpenseSort } from '#lib/validation/expense.js';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { goto } from '$app/navigation';
	import { page, navigating } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Wallet01Icon,
		Coins01Icon,
		PiggyBankIcon,
		AiChat02Icon,
		Alert02Icon,
		ArrowRight02Icon,
		ArrowLeft01Icon,
		ArrowRight01Icon,
		Search01Icon,
		Invoice01Icon
	} from '@hugeicons/core-free-icons';

	let { data }: PageProps = $props();
	const isNoIncome = $derived(data.period.incomeMode === 'no_income');

	const periodExpenses = $derived(data.expenses ?? []);
	const totalExpensesCount = $derived(data.totalCount ?? periodExpenses.length);
	const currentPage = $derived(data.page ?? 1);
	const totalPages = $derived(data.totalPages ?? 1);
	const selectedCategories = $derived(data.selectedCategories ?? []);
	const searchQuery = $derived(data.searchQuery ?? '');
	const currentSort = $derived<ExpenseSort>(data.sort ?? 'newest');
	const hasActiveNarrowingFilters = $derived(
		searchQuery.trim().length > 0 || selectedCategories.length > 0
	);
	const isNavigating = $derived(
		Boolean(navigating.to && navigating.to.url.pathname === page.url.pathname)
	);

	function handleExpenseFilterChange(next: {
		search: string;
		categories: string[];
		sort: ExpenseSort;
	}) {
		const url = new URL(page.url.href);
		if (next.search) {
			url.searchParams.set('q', next.search);
		} else {
			url.searchParams.delete('q');
		}

		const serialized = serializeCategoryIds(next.categories);
		if (serialized) {
			url.searchParams.set('category', serialized);
		} else {
			url.searchParams.delete('category');
		}

		if (next.sort && next.sort !== 'newest') {
			url.searchParams.set('sort', next.sort);
		} else {
			url.searchParams.delete('sort');
		}

		url.searchParams.delete('page');
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.toString(), { replace: true, reset: false });
	}

	function resetExpenseFilters() {
		handleExpenseFilterChange({ search: '', categories: [], sort: 'newest' });
	}

	function goToPage(targetPage: number) {
		if (targetPage < 1 || targetPage > totalPages || targetPage === currentPage) return;
		const url = new URL(page.url.href);
		url.searchParams.set('page', String(targetPage));
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.toString(), { reset: false }).then(() => {
			if (typeof document !== 'undefined') {
				document.getElementById('period-expenses')?.scrollIntoView({ behavior: 'smooth' });
			}
		});
	}

	// AI summary state
	let aiSummary = $state<string | null>(untrack(() => data.period.aiSummary));
	let isLoadingAi = $state<boolean>(untrack(() => !data.period.aiSummary));
	let aiError = $state<string>('');

	// Reactive bilingual display for AI summary
	const displayAiSummary = $derived.by(() => {
		if (!aiSummary) return null;
		try {
			const parsed = JSON.parse(aiSummary);
			if (parsed && typeof parsed === 'object') {
				const currentLocale = getLocale();
				return parsed[currentLocale] || parsed.id || parsed.en || aiSummary;
			}
		} catch {
			// Plain text summary fallback
		}
		return aiSummary;
	});

	async function fetchAiSummary() {
		isLoadingAi = true;
		aiError = '';
		try {
			const res = await fetch(
				resolve('/api/periods/[periodId]/ai-summary', { periodId: data.period.id }),
				{
					method: 'POST'
				}
			);

			if (!res.ok) {
				aiError = t('history.aiFailed');
				return;
			}

			const result = (await res.json()) as { aiSummary: string; cached: boolean };
			aiSummary = result.aiSummary;
		} catch (err) {
			console.error('Error fetching AI summary:', err);
			aiError = t('history.aiNetworkError');
		} finally {
			isLoadingAi = false;
		}
	}

	onMount(() => {
		if (!aiSummary) {
			fetchAiSummary();
		}
	});
</script>

<main class="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
	<!-- Period Header -->
	<div class="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
		<div>
			<div class="flex flex-wrap items-center gap-2">
				<span
					class="rounded-full bg-fog px-2.5 py-0.5 text-xs font-semibold text-slate dark:bg-spruce/40 dark:text-linen-mist"
				>
					{t('history.periodCompleted')}
				</span>
				{#if isNoIncome}
					<span
						class="rounded-full bg-linen-mist px-2.5 py-0.5 text-xs font-bold text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
					>
						{t('incomeMode.badgeNoIncome')}
					</span>
				{/if}
				<span class="text-xs text-slate dark:text-pebble">
					{isNoIncome
						? t('incomeMode.resetDayOneBadge')
						: t('dashboard.payDayPrefix', { day: data.period.payDay })}
				</span>
			</div>
			<h1 class="mt-1 text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper">
				{formatDate(data.period.startDate, getLocale())} – {formatDate(
					data.period.endDate,
					getLocale()
				)}
			</h1>
		</div>
	</div>

	<!-- AI Summary Phrase Section -->
	<div class="mb-8">
		{#if isLoadingAi}
			<Card
				class="animate-pulse border-lime-voltage/40 bg-linen-mist/30 p-5 dark:border-lime-voltage/30 dark:bg-spruce/20"
			>
				<div class="flex items-center gap-3">
					<div
						class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime-voltage/30 text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={AiChat02Icon} class="h-5 w-5 animate-spin" />
					</div>
					<div class="flex-1">
						<p class="text-xs font-bold text-forest-ink dark:text-lime-voltage">
							{t('history.aiServiceLabel')}
						</p>
						<p class="mt-0.5 text-sm text-slate dark:text-linen-mist/80">
							{t('history.aiLoading')}
						</p>
					</div>
				</div>
			</Card>
		{:else if displayAiSummary}
			<Card
				class="border-lime-voltage/50 bg-linen-mist/50 p-5 shadow-sm dark:border-lime-voltage/40 dark:bg-spruce/30"
			>
				<div class="flex items-start gap-3">
					<div
						class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime-voltage text-forest-ink shadow-sm dark:bg-lime-voltage dark:text-forest-ink"
					>
						<HugeiconsIcon icon={AiChat02Icon} class="h-5 w-5" />
					</div>
					<div class="flex-1">
						<div class="flex items-center justify-between">
							<span
								class="rounded-full bg-forest-ink/10 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-forest-ink uppercase dark:bg-lime-voltage/20 dark:text-lime-voltage"
							>
								{t('history.aiNotes')}
							</span>
							<span class="text-[11px] text-slate dark:text-linen-mist/70">
								{t('history.saved')}
							</span>
						</div>
						<p class="mt-2 text-base font-bold text-obsidian sm:text-lg dark:text-paper">
							"{displayAiSummary}"
						</p>
					</div>
				</div>
			</Card>
		{:else if aiError}
			<Card
				class="border-alarm-red/30 bg-alarm-red/5 p-4 dark:border-alarm-red/40 dark:bg-alarm-red/10"
			>
				<div class="flex items-center justify-between">
					<div class="flex items-center gap-2 text-sm text-alarm-red">
						<HugeiconsIcon icon={Alert02Icon} class="h-4 w-4" />
						<span>{aiError}</span>
					</div>
					<Button variant="secondary" size="sm" onclick={fetchAiSummary}
						>{t('history.retry')}</Button
					>
				</div>
			</Card>
		{/if}
	</div>

	<!-- High-Level Financial Summary Cards -->
	{#if isNoIncome}
		<div class="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
			<Card class="p-4 sm:p-5">
				<div class="flex items-center gap-3">
					<div
						class="flex h-10 w-10 items-center justify-center rounded-xl bg-fog text-forest-ink dark:bg-spruce/40 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={Coins01Icon} class="h-5 w-5" />
					</div>
					<div>
						<p class="text-xs font-semibold text-slate dark:text-pebble">
							{t('dashboard.totalSpent')}
						</p>
						<p class="text-lg font-extrabold text-forest-ink sm:text-xl dark:text-lime-voltage">
							{formatRupiah(data.summary.totalSpent)}
						</p>
					</div>
				</div>
			</Card>

			<Card class="p-4 sm:p-5">
				<div class="flex items-center gap-3">
					<div
						class="flex h-10 w-10 items-center justify-center rounded-xl bg-fog text-forest-ink dark:bg-spruce/40 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={Wallet01Icon} class="h-5 w-5" />
					</div>
					<div>
						<p class="text-xs font-semibold text-slate dark:text-pebble">
							{t('history.noIncomeCategoriesCountLabel')}
						</p>
						<p class="text-lg font-extrabold text-obsidian sm:text-xl dark:text-paper">
							{t('dashboard.categoriesCount', { count: data.categories.length })}
						</p>
					</div>
				</div>
			</Card>
		</div>
	{:else}
		<div class="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
			<Card class="p-4 sm:p-5">
				<div class="flex items-center gap-3">
					<div
						class="flex h-10 w-10 items-center justify-center rounded-xl bg-fog text-forest-ink dark:bg-spruce/40 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={Wallet01Icon} class="h-5 w-5" />
					</div>
					<div>
						<p class="text-xs font-semibold text-slate dark:text-pebble">
							{t('dashboard.totalIncome')}
						</p>
						<p class="text-lg font-extrabold text-obsidian sm:text-xl dark:text-paper">
							{formatRupiah(data.summary.totalIncome)}
						</p>
					</div>
				</div>
			</Card>

			<Card class="p-4 sm:p-5">
				<div class="flex items-center gap-3">
					<div
						class="flex h-10 w-10 items-center justify-center rounded-xl bg-fog text-forest-ink dark:bg-spruce/40 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={Coins01Icon} class="h-5 w-5" />
					</div>
					<div>
						<p class="text-xs font-semibold text-slate dark:text-pebble">
							{t('dashboard.totalSpent')}
						</p>
						<p class="text-lg font-extrabold text-obsidian sm:text-xl dark:text-paper">
							{formatRupiah(data.summary.totalSpent)}
							<span class="text-xs font-semibold text-slate dark:text-pebble">
								({data.summary.spentPercentage}%)
							</span>
						</p>
					</div>
				</div>
			</Card>

			<Card class="p-4 sm:p-5">
				<div class="flex items-center gap-3">
					<div
						class="flex h-10 w-10 items-center justify-center rounded-xl bg-fog text-forest-ink dark:bg-spruce/40 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={PiggyBankIcon} class="h-5 w-5" />
					</div>
					<div>
						<p class="text-xs font-semibold text-slate dark:text-pebble">
							{t('dashboard.remainingBudget')}
						</p>
						<p
							class={`text-lg font-extrabold sm:text-xl ${
								data.summary.remaining >= 0
									? 'text-forest-ink dark:text-lime-voltage'
									: 'text-alarm-red'
							}`}
						>
							{formatRupiah(data.summary.remaining)}
						</p>
					</div>
				</div>
			</Card>
		</div>

		<!-- Income Sources Breakdown Section -->
		<div class="mb-8">
			<div class="mb-4">
				<h2 class="text-lg font-bold text-obsidian sm:text-xl dark:text-paper">
					{t('history.incomeBreakdown')}
				</h2>
				<p class="text-xs text-slate dark:text-pebble">
					{t('history.incomeBreakdownSubtitle')}
				</p>
			</div>

			<Card variant="default" class="p-5 sm:p-6">
				<div
					class="mb-4 flex items-center justify-between border-b border-fog pb-4 dark:border-dark-border"
				>
					<div class="flex items-center gap-2.5">
						<div
							class="flex h-8 w-8 items-center justify-center rounded-lg bg-lime-voltage/20 text-forest-ink dark:text-lime-voltage"
						>
							<HugeiconsIcon icon={Coins01Icon} class="h-4 w-4" />
						</div>
						<span class="text-sm font-bold text-obsidian dark:text-paper">
							{t('incomes.sourcesSectionTitle')}
						</span>
					</div>
					<Badge variant="neutral" class="text-xs">
						{t('incomes.totalSourcesCount', { count: data.incomeSources?.length ?? 0 })}
					</Badge>
				</div>

				{#if !data.incomeSources || data.incomeSources.length === 0}
					<p class="py-6 text-center text-sm text-slate dark:text-pebble">
						{t('history.noIncomeSources')}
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
		</div>
	{/if}

	<!-- Category Breakdown Section -->
	<div class="mb-8">
		<div class="mb-4">
			<h2 class="text-lg font-bold text-obsidian sm:text-xl dark:text-paper">
				{isNoIncome ? t('history.noIncomeCategoryBreakdown') : t('history.categoryBreakdown')}
			</h2>
			<p class="text-xs text-slate dark:text-pebble">
				{t('history.summaryTitle')}
			</p>
		</div>

		<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
			{#each data.categories as cat (cat.id)}
				<a
					href={resolve('/(app)/history/[periodId]/categories/[categoryId]', {
						periodId: data.period.id,
						categoryId: cat.id
					})}
					class="group block rounded-lg transition-transform focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:focus-visible:ring-lime-voltage"
					aria-label={t('history.viewCategoryExpenses', { category: cat.name })}
				>
					<Card
						class="p-4 transition-all group-hover:border-pebble/70 group-hover:shadow-xs sm:p-5 dark:group-hover:border-slate/60"
					>
						<div class="flex items-start justify-between">
							<div>
								<div class="flex flex-wrap items-center gap-2">
									<h3
										class="font-bold text-obsidian transition-colors group-hover:text-forest-ink dark:text-paper dark:group-hover:text-lime-voltage"
									>
										{cat.name}
									</h3>
									{#if !isNoIncome && cat.isSavings}
										<span
											class="flex items-center gap-1 rounded-full bg-lime-voltage/20 px-2 py-0.5 text-[10px] font-bold text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
										>
											<HugeiconsIcon icon={PiggyBankIcon} class="h-3 w-3" />
											{t('categories.savingsBadge')}
										</span>
									{/if}
									{#if cat.status === 'frozen'}
										<span
											class="rounded-full bg-fog px-2 py-0.5 text-[10px] font-bold text-slate dark:bg-dark-surface dark:text-pebble"
										>
											{t('common.frozen')}
										</span>
									{/if}
								</div>
								{#if !isNoIncome}
									<p class="mt-0.5 text-xs text-slate dark:text-pebble">
										{t('dashboard.allocationLabel', {
											amount: formatRupiah(cat.allocation),
											percent: cat.percentage
										})}
									</p>
								{/if}
							</div>

							<div class="flex items-center gap-2.5">
								<div class="text-right">
									{#if isNoIncome}
										<p class="text-xs font-semibold text-slate dark:text-pebble">
											{t('dashboard.noIncomeCategorySpentLabel')}
										</p>
										<p class="text-sm font-bold text-forest-ink dark:text-lime-voltage">
											{formatRupiah(cat.spent)}
										</p>
									{:else}
										<p class="text-xs font-semibold text-slate dark:text-pebble">
											{t('dashboard.balanceRemaining')}
										</p>
										<p
											class={`text-sm font-bold ${
												cat.balance >= 0
													? 'text-forest-ink dark:text-lime-voltage'
													: 'text-alarm-red'
											}`}
										>
											{formatRupiah(cat.balance)}
										</p>
									{/if}
								</div>
								<div
									class="text-slate transition-transform group-hover:translate-x-0.5 group-hover:text-forest-ink dark:text-pebble dark:group-hover:text-lime-voltage"
								>
									<HugeiconsIcon icon={ArrowRight02Icon} class="h-4 w-4" />
								</div>
							</div>
						</div>

						{#if !isNoIncome}
							<div class="mt-4">
								<div class="mb-1.5 flex justify-between text-xs font-semibold">
									<span class="text-slate dark:text-pebble">
										{t('dashboard.spentLabel', { amount: formatRupiah(cat.spent) })}
									</span>
									<span
										class={cat.spentPercentage > 100
											? 'font-bold text-alarm-red'
											: 'text-slate dark:text-pebble'}
									>
										{cat.spentPercentage}%
									</span>
								</div>
								<ProgressBar
									value={Math.min(100, cat.spentPercentage)}
									color={cat.spentPercentage > 100 ? 'alarm' : cat.isSavings ? 'spruce' : 'forest'}
								/>
							</div>
						{/if}
					</Card>
				</a>
			{/each}
		</div>
	</div>

	<!-- Period Expenses Section (View-only with search, multi-category filter & sort) -->
	<div id="period-expenses" class="scroll-mt-16 lg:scroll-mt-6">
		<div class="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
			<div>
				<h2 class="text-lg font-bold text-obsidian sm:text-xl dark:text-paper">
					{t('history.periodExpensesTitle')}
				</h2>
				<p class="text-xs text-slate dark:text-pebble">
					{t('history.periodExpensesSubtitle')}
				</p>
			</div>
			{#if (data.allExpensesCount ?? totalExpensesCount) > 0}
				<span
					class="self-start rounded-full bg-fog px-3 py-1 text-xs font-semibold text-charcoal tabular-nums sm:self-auto dark:bg-dark-surface dark:text-linen-mist"
				>
					{t('history.totalExpensesCount', {
						count: data.allExpensesCount ?? totalExpensesCount
					})}
				</span>
			{/if}
		</div>

		<ExpenseFilterBar
			categories={data.categories}
			{selectedCategories}
			{searchQuery}
			sort={currentSort}
			totalCount={totalExpensesCount}
			{isNavigating}
			onChange={handleExpenseFilterChange}
		/>

		{#if periodExpenses.length === 0}
			<Card variant="tinted" padding="lg" class="text-center">
				<div
					class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-linen-mist dark:bg-spruce/60"
				>
					{#if hasActiveNarrowingFilters}
						<HugeiconsIcon
							icon={Search01Icon}
							class="h-6 w-6 text-forest-ink dark:text-lime-voltage"
						/>
					{:else}
						<HugeiconsIcon
							icon={Invoice01Icon}
							class="h-6 w-6 text-forest-ink dark:text-lime-voltage"
						/>
					{/if}
				</div>
				<h3 class="mt-4 text-base font-bold text-forest-ink sm:text-lg dark:text-linen-mist">
					{hasActiveNarrowingFilters
						? t('expenses.noFilterResultsTitle')
						: t('history.noPeriodExpensesTitle')}
				</h3>
				<p class="mx-auto mt-2 max-w-md text-xs text-charcoal sm:text-sm dark:text-pebble">
					{hasActiveNarrowingFilters
						? t('expenses.noFilterResultsDesc')
						: t('history.noPeriodExpensesDesc')}
				</p>
				{#if hasActiveNarrowingFilters}
					<div class="mt-5">
						<Button variant="secondary" size="sm" onclick={resetExpenseFilters}>
							{t('expenses.resetFilters')}
						</Button>
					</div>
				{/if}
			</Card>
		{:else}
			<div class="space-y-2">
				{#each periodExpenses as exp (exp.id)}
					<div
						class="flex flex-col justify-between rounded-xl border border-fog bg-paper p-3 sm:px-4 sm:py-2.5 dark:border-dark-border dark:bg-dark-card"
					>
						<div class="flex items-center justify-between gap-3">
							<div class="flex min-w-0 items-center gap-2">
								<div
									class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md {!isNoIncome &&
									exp.isSavings
										? 'bg-spruce/15 text-spruce dark:bg-spruce/40 dark:text-lime-voltage'
										: 'bg-linen-mist text-forest-ink dark:bg-dark-surface dark:text-lime-voltage'}"
								>
									{#if !isNoIncome && exp.isSavings}
										<HugeiconsIcon icon={PiggyBankIcon} size={13} />
									{:else}
										<HugeiconsIcon icon={Coins01Icon} size={13} />
									{/if}
								</div>
								<h3 class="truncate text-sm font-bold text-obsidian sm:text-base dark:text-paper">
									{exp.name}
								</h3>
								{#if !isNoIncome && exp.isSavings}
									<span
										class="py-0.2 shrink-0 rounded-full bg-spruce/10 px-1.5 text-[10px] font-bold text-spruce dark:bg-spruce/30 dark:text-lime-voltage"
									>
										{t('categories.savingsBadge')}
									</span>
								{/if}
							</div>
							<p
								class="shrink-0 text-sm font-black tracking-tight text-forest-ink tabular-nums sm:text-base dark:text-lime-voltage"
							>
								{formatRupiah(exp.amount)}
							</p>
						</div>

						<div class="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-slate dark:text-pebble">
							<span
								class="shrink-0 rounded-md bg-fog px-2 py-0.5 text-[10px] font-semibold text-charcoal dark:bg-dark-surface dark:text-linen-mist"
							>
								{exp.categoryName}
							</span>
							<span>•</span>
							<span class="truncate">{formatDate(exp.date, getLocale())}</span>
							{#if exp.time}
								<span>{exp.time}</span>
							{/if}
							{#if exp.notes}
								<span class="hidden truncate italic sm:inline">"{exp.notes}"</span>
							{/if}
						</div>
					</div>
				{/each}
			</div>

			{#if totalPages > 1}
				<nav
					class="mt-6 flex items-center justify-between border-t border-fog/80 pt-4 dark:border-dark-border"
					aria-label={t('expenses.pagination.ariaNav')}
				>
					<Button
						type="button"
						variant="secondary"
						size="sm"
						disabled={currentPage <= 1}
						onclick={() => goToPage(currentPage - 1)}
						class="flex items-center gap-1.5 text-xs font-semibold"
						aria-label={t('expenses.pagination.previous')}
					>
						<HugeiconsIcon icon={ArrowLeft01Icon} size={15} />
						<span>{t('expenses.pagination.previous')}</span>
					</Button>

					<span class="text-xs font-medium text-slate tabular-nums dark:text-pebble">
						{t('expenses.pagination.pageOf', { current: currentPage, total: totalPages })}
					</span>

					<Button
						type="button"
						variant="secondary"
						size="sm"
						disabled={currentPage >= totalPages}
						onclick={() => goToPage(currentPage + 1)}
						class="flex items-center gap-1.5 text-xs font-semibold"
						aria-label={t('expenses.pagination.next')}
					>
						<span>{t('expenses.pagination.next')}</span>
						<HugeiconsIcon icon={ArrowRight01Icon} size={15} />
					</Button>
				</nav>
			{/if}
		{/if}
	</div>
</main>
