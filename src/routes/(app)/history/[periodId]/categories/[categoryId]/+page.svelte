<script lang="ts">
	import type { PageProps } from './$types.js';
	import Card from '#lib/components/Card.svelte';
	import Button from '#lib/components/Button.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import ExpenseFilterBar from '#lib/components/ExpenseFilterBar.svelte';
	import { resolve } from '$app/paths';
	import { formatRupiah, formatDate } from '#lib/validation/onboarding.js';
	import type { ExpenseSort } from '#lib/validation/expense.js';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { goto } from '$app/navigation';
	import { page, navigating } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		ArrowLeft01Icon,
		PiggyBankIcon,
		Coins01Icon,
		Calendar01Icon,
		Clock01Icon,
		Invoice01Icon,
		Search01Icon
	} from '@hugeicons/core-free-icons';

	let { data }: PageProps = $props();
	const isNoIncome = $derived(data.period.incomeMode === 'no_income');

	const INITIAL_EXPENSES_LIMIT = 50;

	const searchQuery = $derived(data.searchQuery ?? '');
	const currentSort = $derived<ExpenseSort>(data.sort ?? 'newest');
	const filterKey = $derived(`${searchQuery}|${currentSort}`);
	const hasActiveNarrowingFilters = $derived(searchQuery.trim().length > 0);
	const isNavigating = $derived(
		Boolean(navigating.to && navigating.to.url.pathname === page.url.pathname)
	);

	let pagedState = $state<{
		key: string;
		items: typeof data.expenses;
		hasMore: boolean | null;
		error: string | null;
	}>({
		key: '',
		items: [],
		hasMore: null,
		error: null
	});
	let isLoadingMore = $state(false);

	let extraExpenses = $derived(pagedState.key === filterKey ? pagedState.items : []);
	let serverHasMore = $derived(pagedState.key === filterKey ? pagedState.hasMore : null);
	let loadMoreError = $derived(pagedState.key === filterKey ? pagedState.error : null);

	let displayedExpenses = $derived([...(data.expenses ?? []), ...extraExpenses]);
	let currentTotalCount = $derived(data.totalCount ?? 0);
	let hasMore = $derived(
		serverHasMore !== null ? serverHasMore : displayedExpenses.length < currentTotalCount
	);

	function handleFilterChange(next: { search: string; categories: string[]; sort: ExpenseSort }) {
		pagedState = { key: `${next.search}|${next.sort}`, items: [], hasMore: null, error: null };

		const url = new URL(page.url.href);
		if (next.search) {
			url.searchParams.set('q', next.search);
		} else {
			url.searchParams.delete('q');
		}
		if (next.sort && next.sort !== 'newest') {
			url.searchParams.set('sort', next.sort);
		} else {
			url.searchParams.delete('sort');
		}

		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.toString(), { replace: true, reset: false });
	}

	function resetFilters() {
		handleFilterChange({ search: '', categories: [], sort: 'newest' });
	}

	async function handleLoadMore() {
		if (isLoadingMore || !hasMore) return;
		const requestKey = filterKey;
		isLoadingMore = true;
		pagedState = {
			key: requestKey,
			items: extraExpenses,
			hasMore: serverHasMore,
			error: null
		};

		try {
			const queryParams = new SvelteURLSearchParams({
				periodId: data.period.id,
				categoryId: data.category.id,
				limit: String(INITIAL_EXPENSES_LIMIT),
				offset: String(displayedExpenses.length)
			});
			if (searchQuery) {
				queryParams.set('q', searchQuery);
			}
			if (currentSort !== 'newest') {
				queryParams.set('sort', currentSort);
			}

			const res = await fetch(`/api/expenses?${queryParams.toString()}`);
			if (!res.ok) {
				throw new Error('Failed to load more expenses');
			}
			const json = (await res.json()) as {
				expenses: typeof data.expenses;
				totalCount?: number;
				hasMore: boolean;
			};

			if (requestKey === filterKey) {
				pagedState = {
					key: requestKey,
					items: [...extraExpenses, ...json.expenses],
					hasMore: json.hasMore,
					error: null
				};
			}
		} catch (err) {
			console.error(err);
			if (requestKey === filterKey) {
				pagedState = {
					key: requestKey,
					items: extraExpenses,
					hasMore: serverHasMore,
					error: t('history.loadMoreError')
				};
			}
		} finally {
			isLoadingMore = false;
		}
	}
</script>

<main class="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
	<!-- Back Button & Header -->
	<div class="mb-6">
		<a
			href={resolve('/(app)/history/[periodId]', { periodId: data.period.id })}
			class="inline-flex items-center gap-2 text-sm font-semibold text-slate transition-colors hover:text-forest-ink focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-pebble dark:hover:text-lime-voltage dark:focus-visible:ring-lime-voltage"
		>
			<HugeiconsIcon icon={ArrowLeft01Icon} class="h-4 w-4" />
			<span>{t('history.backToPeriodDetail')}</span>
		</a>

		<div class="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
			<div>
				<div class="flex flex-wrap items-center gap-2">
					<h1 class="text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper">
						{data.category.name}
					</h1>
					{#if !isNoIncome && data.category.isSavings}
						<span
							class="flex items-center gap-1 rounded-full bg-lime-voltage/20 px-2.5 py-0.5 text-xs font-bold text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
						>
							<HugeiconsIcon icon={PiggyBankIcon} class="h-3.5 w-3.5" />
							{t('categories.savingsBadge')}
						</span>
					{/if}
					{#if data.category.status === 'frozen'}
						<span
							class="rounded-full bg-fog px-2.5 py-0.5 text-xs font-bold text-slate dark:bg-dark-surface dark:text-pebble"
						>
							{t('common.frozen')}
						</span>
					{/if}
				</div>
				<p class="mt-1 text-sm text-slate dark:text-pebble">
					{isNoIncome
						? t('history.noIncomeCategoryDetailSubtitle')
						: t('history.categoryDetailSubtitle')}
				</p>
				<p class="mt-0.5 text-xs text-slate/80 dark:text-pebble/80">
					{formatDate(data.period.startDate, getLocale())} – {formatDate(
						data.period.endDate,
						getLocale()
					)}
				</p>
			</div>
		</div>
	</div>

	<!-- Category Summary Card -->
	<div class="mb-8">
		<Card class="p-5 sm:p-6">
			{#if isNoIncome}
				<div class="flex items-center justify-between gap-4">
					<div class="flex items-center gap-3.5">
						<div
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-linen-mist/80 text-forest-ink dark:bg-dark-surface dark:text-lime-voltage"
						>
							<HugeiconsIcon icon={Coins01Icon} class="h-6 w-6" />
						</div>
						<div>
							<p class="text-xs font-semibold text-slate dark:text-pebble">
								{t('dashboard.noIncomeCategorySpentLabel')}
							</p>
							<p class="text-xl font-extrabold text-forest-ink sm:text-2xl dark:text-lime-voltage">
								{formatRupiah(data.category.spent)}
							</p>
						</div>
					</div>
					<span
						class="rounded-full bg-linen-mist px-2.5 py-0.5 text-xs font-bold text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
					>
						{t('incomeMode.badgeNoIncome')}
					</span>
				</div>
			{:else}
				<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div class="flex items-center gap-3.5">
						<div
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl {data.category
								.isSavings
								? 'bg-spruce/15 text-spruce dark:bg-spruce/40 dark:text-lime-voltage'
								: 'bg-linen-mist/80 text-forest-ink dark:bg-dark-surface dark:text-lime-voltage'}"
						>
							{#if data.category.isSavings}
								<HugeiconsIcon icon={PiggyBankIcon} class="h-6 w-6" />
							{:else}
								<HugeiconsIcon icon={Coins01Icon} class="h-6 w-6" />
							{/if}
						</div>
						<div>
							<p class="text-xs font-semibold text-slate dark:text-pebble">
								{t('dashboard.allocationLabel', {
									amount: formatRupiah(data.category.allocation),
									percent: data.category.percentage
								})}
							</p>
							<p class="text-xl font-extrabold text-obsidian sm:text-2xl dark:text-paper">
								{formatRupiah(data.category.allocation)}
							</p>
						</div>
					</div>

					<div class="flex items-center gap-6 border-t border-fog pt-3 sm:border-0 sm:pt-0">
						<div>
							<p class="text-xs font-semibold text-slate dark:text-pebble">
								{t('dashboard.totalSpent')}
							</p>
							<p class="text-base font-bold text-obsidian dark:text-paper">
								{formatRupiah(data.category.spent)}
								<span class="text-xs font-semibold text-slate dark:text-pebble">
									({data.category.spentPercentage}%)
								</span>
							</p>
						</div>
						<div class="text-right">
							<p class="text-xs font-semibold text-slate dark:text-pebble">
								{t('dashboard.balanceRemaining')}
							</p>
							<p
								class={`text-base font-bold ${
									data.category.balance >= 0
										? 'text-forest-ink dark:text-lime-voltage'
										: 'text-alarm-red'
								}`}
							>
								{formatRupiah(data.category.balance)}
							</p>
						</div>
					</div>
				</div>

				<div class="mt-5">
					<div class="mb-1.5 flex justify-between text-xs font-semibold">
						<span class="text-slate dark:text-pebble">
							{t('dashboard.spentLabel', { amount: formatRupiah(data.category.spent) })}
						</span>
						<span
							class={data.category.spentPercentage > 100
								? 'font-bold text-alarm-red'
								: 'text-slate dark:text-pebble'}
						>
							{data.category.spentPercentage}%
						</span>
					</div>
					<ProgressBar
						value={Math.min(100, data.category.spentPercentage)}
						color={data.category.spentPercentage > 100
							? 'alarm'
							: data.category.isSavings
								? 'spruce'
								: 'forest'}
					/>
				</div>
			{/if}
		</Card>
	</div>

	<!-- Expenses Section -->
	<div>
		<div class="mb-4 flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
			<div>
				<h2 class="text-lg font-bold text-obsidian sm:text-xl dark:text-paper">
					{t('history.categoryExpensesSectionTitle')}
				</h2>
				<p class="text-xs text-slate dark:text-pebble">
					{t('history.categoryExpensesSectionSubtitle')}
				</p>
			</div>
			{#if currentTotalCount > 0}
				<div class="self-start sm:self-auto">
					<span
						class="rounded-full bg-fog px-3 py-1 text-xs font-semibold text-charcoal dark:bg-dark-surface dark:text-linen-mist"
					>
						{t('history.totalExpensesCount', { count: currentTotalCount })}
					</span>
				</div>
			{/if}
		</div>

		<ExpenseFilterBar
			showCategoryFilter={false}
			{searchQuery}
			sort={currentSort}
			totalCount={currentTotalCount}
			{isNavigating}
			onChange={handleFilterChange}
		/>

		{#if displayedExpenses.length === 0}
			<!-- Empty State -->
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
						: t('history.noCategoryExpensesTitle')}
				</h3>
				<p class="mx-auto mt-2 max-w-md text-xs text-charcoal sm:text-sm dark:text-pebble">
					{hasActiveNarrowingFilters
						? t('expenses.noFilterResultsDesc')
						: t('history.noCategoryExpensesDesc')}
				</p>
				{#if hasActiveNarrowingFilters}
					<div class="mt-5">
						<Button variant="secondary" size="sm" onclick={resetFilters}>
							{t('expenses.resetFilters')}
						</Button>
					</div>
				{/if}
			</Card>
		{:else}
			<div class="space-y-3">
				{#each displayedExpenses as expense (expense.id)}
					<div
						class="flex flex-col justify-between gap-3 rounded-xl border border-fog bg-paper p-4 transition-colors sm:flex-row sm:items-center dark:border-dark-border dark:bg-dark-card"
					>
						<!-- Left: Details -->
						<div class="flex items-start gap-3.5">
							<div
								class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl {!isNoIncome &&
								expense.isSavings
									? 'bg-spruce/15 text-spruce dark:bg-spruce/40 dark:text-lime-voltage'
									: 'bg-linen-mist/80 text-forest-ink dark:bg-dark-surface dark:text-lime-voltage'}"
							>
								{#if !isNoIncome && expense.isSavings}
									<HugeiconsIcon icon={PiggyBankIcon} class="h-5 w-5" />
								{:else}
									<HugeiconsIcon icon={Coins01Icon} class="h-5 w-5" />
								{/if}
							</div>

							<div>
								<div class="flex flex-wrap items-center gap-2">
									<h3 class="text-base font-bold text-obsidian dark:text-paper">
										{expense.name}
									</h3>
									<span
										class="rounded-full bg-fog px-2.5 py-0.5 text-[11px] font-semibold text-charcoal dark:bg-dark-surface dark:text-linen-mist"
									>
										{expense.categoryName}
									</span>
									{#if !isNoIncome && expense.isSavings}
										<span
											class="rounded-full bg-spruce/10 px-2 py-0.5 text-[10px] font-bold text-spruce dark:bg-spruce/30 dark:text-lime-voltage"
										>
											{t('categories.savingsBadge')}
										</span>
									{/if}
								</div>

								<div
									class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate dark:text-pebble"
								>
									<span class="flex items-center gap-1">
										<HugeiconsIcon icon={Calendar01Icon} class="h-3.5 w-3.5" />
										<span>{formatDate(expense.date, getLocale())}</span>
									</span>
									{#if expense.time}
										<span>•</span>
										<span class="flex items-center gap-1">
											<HugeiconsIcon icon={Clock01Icon} class="h-3.5 w-3.5" />
											<span>{expense.time}</span>
										</span>
									{/if}
									{#if expense.notes}
										<span>•</span>
										<span class="text-charcoal/80 italic dark:text-linen-mist/80"
											>"{expense.notes}"</span
										>
									{/if}
								</div>
							</div>
						</div>

						<!-- Right: Amount (View-only, strictly no Edit or Delete buttons) -->
						<div
							class="flex items-center justify-between gap-4 border-t border-fog pt-3 sm:border-0 sm:pt-0"
						>
							<p
								class="text-lg font-black tracking-tight text-forest-ink tabular-nums sm:text-xl dark:text-lime-voltage"
							>
								{formatRupiah(expense.amount)}
							</p>
						</div>
					</div>
				{/each}
			</div>

			{#if hasMore}
				<div class="flex flex-col items-center justify-center pt-6 pb-2">
					<Button
						type="button"
						variant="secondary"
						size="md"
						disabled={isLoadingMore}
						class="font-bold shadow-subtle hover:border-forest-ink dark:hover:border-lime-voltage"
						onclick={handleLoadMore}
					>
						{#if isLoadingMore}
							<div
								class="h-4 w-4 animate-spin rounded-full border-2 border-forest-ink border-t-transparent dark:border-lime-voltage"
								aria-hidden="true"
							></div>
							<span>{t('history.loadingMore')}</span>
						{:else}
							<span>{t('history.loadMore')}</span>
						{/if}
					</Button>

					{#if loadMoreError}
						<p role="alert" class="mt-2 text-xs font-medium text-alarm-red">
							{loadMoreError}
						</p>
					{/if}
				</div>
			{/if}
		{/if}
	</div>
</main>
