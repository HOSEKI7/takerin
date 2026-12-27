<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { fade, fly } from 'svelte/transition';
	import { t } from '#lib/i18n/index.js';
	import { lockScroll, unlockScroll } from '#lib/scroll-lock.js';
	import { EXPENSE_SORT_OPTIONS, type ExpenseSort } from '#lib/validation/expense.js';
	import Button from './Button.svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Search01Icon,
		FilterHorizontalIcon,
		Sorting05Icon,
		ArrowDown01Icon,
		Cancel01Icon,
		Tick02Icon,
		PiggyBankIcon
	} from '@hugeicons/core-free-icons';

	export interface ExpenseFilterCategory {
		id: string;
		name: string;
		isSavings?: boolean;
		status?: string;
	}

	interface Props {
		categories?: ExpenseFilterCategory[];
		selectedCategories?: string[];
		searchQuery?: string;
		sort?: ExpenseSort;
		showCategoryFilter?: boolean;
		totalCount?: number;
		isNavigating?: boolean;
		onChange: (next: { search: string; categories: string[]; sort: ExpenseSort }) => void;
	}

	let {
		categories = [],
		selectedCategories = [],
		searchQuery = '',
		sort = 'newest',
		showCategoryFilter = true,
		totalCount = 0,
		isNavigating = false,
		onChange
	}: Props = $props();

	const uid = $props.id();
	const searchInputId = $derived(`${uid}-expense-search`);
	const categoryPanelId = $derived(`${uid}-category-panel`);
	const sortPanelId = $derived(`${uid}-sort-panel`);
	const categoryTitleId = $derived(`${uid}-category-title`);
	const sortTitleId = $derived(`${uid}-sort-title`);

	const SEARCH_DEBOUNCE_MS = 400;

	let searchDraft = $state<string | null>(null);
	let localSearch = $derived(searchDraft !== null ? searchDraft : searchQuery);
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;

	let openPanel = $state<'category' | 'sort' | null>(null);
	let isMobileViewport = $state(false);
	let draftCategories = $state<string[]>([]);

	let searchInputEl = $state<HTMLInputElement | null>(null);
	let categoryWrapperEl = $state<HTMLDivElement | null>(null);
	let sortWrapperEl = $state<HTMLDivElement | null>(null);
	let categoryTriggerEl = $state<HTMLButtonElement | null>(null);
	let sortTriggerEl = $state<HTMLButtonElement | null>(null);

	// Sync search draft after browser back/forward or completed filter navigation
	afterNavigate(() => {
		const isFocused =
			typeof document !== 'undefined' && searchInputEl && document.activeElement === searchInputEl;
		if (!isFocused || (searchDraft !== null && searchDraft.trim() === searchQuery.trim())) {
			searchDraft = null;
		}
	});

	// Clean up pending debounce timer on unmount
	$effect(() => {
		return () => {
			if (debounceTimer) {
				clearTimeout(debounceTimer);
				debounceTimer = null;
			}
		};
	});

	// Lock background scroll only when mobile bottom sheet is open
	$effect(() => {
		if (openPanel !== null && isMobileViewport) {
			lockScroll();
			return () => {
				unlockScroll();
			};
		}
	});

	const sortLabels = $derived<Record<ExpenseSort, string>>({
		newest: t('expenses.sortNewest'),
		oldest: t('expenses.sortOldest'),
		highest: t('expenses.sortHighest'),
		lowest: t('expenses.sortLowest')
	});

	const selectedCategoryObjects = $derived(
		categories.filter((c) => selectedCategories.includes(c.id))
	);

	const hasActiveFilters = $derived(
		searchQuery.trim().length > 0 ||
			(showCategoryFilter && selectedCategories.length > 0) ||
			sort !== 'newest'
	);

	const allDraftSelected = $derived(
		categories.length > 0 && draftCategories.length === categories.length
	);

	function detectMobile(): boolean {
		if (typeof window === 'undefined') return false;
		return window.innerWidth < 640;
	}

	function portalToBody(node: HTMLElement) {
		if (typeof document === 'undefined') return;
		document.body.appendChild(node);
		return () => {
			node.remove();
		};
	}

	function cancelDebounce() {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
	}

	function commitChange(next: { search?: string; categories?: string[]; sort?: ExpenseSort }) {
		const finalSearch = (next.search ?? localSearch).trim();
		const finalCategories = next.categories ?? selectedCategories;
		const finalSort = next.sort ?? sort;
		onChange({
			search: finalSearch,
			categories: finalCategories,
			sort: finalSort
		});
	}

	function handleSearchInput(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		searchDraft = value;
		cancelDebounce();
		debounceTimer = setTimeout(() => {
			debounceTimer = null;
			if (value.trim() !== searchQuery.trim()) {
				commitChange({ search: value });
			}
		}, SEARCH_DEBOUNCE_MS);
	}

	function handleSearchKeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		// Guard IME composition so Enter confirms candidate text without firing premature search
		if (event.isComposing || event.keyCode === 229) return;
		event.preventDefault();
		cancelDebounce();
		commitChange({ search: localSearch });
	}

	function clearSearch() {
		cancelDebounce();
		searchDraft = '';
		if (searchQuery !== '') {
			commitChange({ search: '' });
		} else {
			searchDraft = null;
		}
		searchInputEl?.focus();
	}

	function togglePanel(panel: 'category' | 'sort') {
		if (openPanel === panel) {
			openPanel = null;
			return;
		}
		isMobileViewport = detectMobile();
		if (panel === 'category') {
			draftCategories = [...selectedCategories];
		}
		openPanel = panel;
	}

	function closePanel(restoreFocus = false) {
		const previous = openPanel;
		openPanel = null;
		if (restoreFocus) {
			if (previous === 'category') {
				categoryTriggerEl?.focus();
			} else if (previous === 'sort') {
				sortTriggerEl?.focus();
			}
		}
	}

	function toggleDraftCategory(categoryId: string) {
		if (draftCategories.includes(categoryId)) {
			draftCategories = draftCategories.filter((id) => id !== categoryId);
		} else {
			draftCategories = [...draftCategories, categoryId];
		}
	}

	function toggleSelectAllDraft() {
		if (allDraftSelected) {
			draftCategories = [];
		} else {
			draftCategories = categories.map((c) => c.id);
		}
	}

	function clearDraft() {
		draftCategories = [];
	}

	function applyDraftCategories() {
		const nextCategories = [...draftCategories];
		closePanel(true);
		commitChange({ categories: nextCategories });
	}

	function removeCategory(categoryId: string) {
		const nextCategories = selectedCategories.filter((id) => id !== categoryId);
		commitChange({ categories: nextCategories });
	}

	function selectSort(option: ExpenseSort) {
		closePanel(true);
		if (option !== sort) {
			commitChange({ sort: option });
		}
	}

	function resetAllFilters() {
		cancelDebounce();
		searchDraft = null;
		closePanel(false);
		commitChange({ search: '', categories: [], sort: 'newest' });
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && openPanel !== null) {
			event.preventDefault();
			closePanel(true);
		}
	}

	function handleWindowPointerDown(event: PointerEvent) {
		if (openPanel === null || isMobileViewport) return;
		const target = event.target as Node | null;
		if (!target) return;
		if (openPanel === 'category' && categoryWrapperEl && !categoryWrapperEl.contains(target)) {
			closePanel(false);
		}
		if (openPanel === 'sort' && sortWrapperEl && !sortWrapperEl.contains(target)) {
			closePanel(false);
		}
	}

	function handleWindowResize() {
		if (openPanel !== null) {
			const nowMobile = detectMobile();
			if (nowMobile !== isMobileViewport) {
				isMobileViewport = nowMobile;
			}
		}
	}

	const resultsLabel = $derived(
		totalCount === 1
			? t('expenses.resultsCountOne')
			: t('expenses.resultsCount', { count: totalCount })
	);
</script>

<svelte:window
	onkeydown={handleWindowKeydown}
	onpointerdown={handleWindowPointerDown}
	onresize={handleWindowResize}
/>

{#snippet categoryChecklistContent(isSheet: boolean)}
	<div
		class="flex items-center justify-between gap-4 border-b border-fog px-4 py-3 dark:border-dark-border"
	>
		<h2
			id={categoryTitleId}
			class="shrink-0 text-sm font-bold whitespace-nowrap text-obsidian dark:text-paper"
		>
			{t('expenses.categoryFilterTitle')}
		</h2>
		<div class="flex shrink-0 items-center gap-2">
			{#if categories.length > 0}
				<button
					type="button"
					onclick={toggleSelectAllDraft}
					class="cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-forest-ink transition hover:bg-linen-mist focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-lime-voltage dark:hover:bg-dark-border dark:focus-visible:ring-lime-voltage"
				>
					{allDraftSelected ? t('expenses.clearCategories') : t('expenses.selectAllCategories')}
				</button>
			{/if}
			{#if isSheet}
				<button
					type="button"
					onclick={() => closePanel(true)}
					aria-label={t('common.close')}
					class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate transition hover:bg-fog hover:text-obsidian focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-pebble dark:hover:bg-dark-border dark:hover:text-paper dark:focus-visible:ring-lime-voltage"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={16} />
				</button>
			{/if}
		</div>
	</div>

	<fieldset
		class="w-full min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain p-2 {isSheet
			? 'max-h-[52vh]'
			: 'max-h-72'}"
	>
		<legend class="sr-only">{t('expenses.categoryFilterTitle')}</legend>
		{#if categories.length === 0}
			<p class="px-3 py-6 text-center text-xs text-slate dark:text-pebble">
				{t('expenses.noCategories')}
			</p>
		{:else}
			<div class="w-full min-w-0 space-y-0.5">
				{#each categories as cat (cat.id)}
					{@const checked = draftCategories.includes(cat.id)}
					{@const inputId = `${uid}-cat-${cat.id}`}
					<label
						for={inputId}
						class="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-[10px] px-3 transition-colors select-none {isSheet
							? 'min-h-[44px] py-2'
							: 'min-h-[38px] py-2'} {checked
							? 'bg-linen-mist/70 text-forest-ink dark:bg-spruce/35 dark:text-lime-voltage'
							: 'text-charcoal hover:bg-fog/70 dark:text-linen-mist dark:hover:bg-dark-surface/70'}"
					>
						<input
							id={inputId}
							type="checkbox"
							{checked}
							onchange={() => toggleDraftCategory(cat.id)}
							class="h-4 w-4 shrink-0 cursor-pointer rounded border-pebble accent-forest-ink focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:border-dark-border dark:accent-lime-voltage dark:focus-visible:ring-lime-voltage"
						/>
						<span class="min-w-0 flex-1 text-sm leading-snug font-medium break-words">
							{cat.name}
						</span>
						{#if cat.isSavings || cat.status === 'frozen'}
							<span class="flex shrink-0 items-center gap-1.5 pl-1">
								{#if cat.isSavings}
									<span
										class="inline-flex shrink-0 items-center gap-1 rounded-full bg-spruce/10 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-spruce dark:bg-spruce/40 dark:text-lime-voltage"
									>
										<HugeiconsIcon icon={PiggyBankIcon} size={11} />
										{t('categories.savingsBadge')}
									</span>
								{/if}
								{#if cat.status === 'frozen'}
									<span
										class="shrink-0 rounded-full bg-fog px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-slate dark:bg-dark-surface dark:text-pebble"
									>
										{t('common.frozen')}
									</span>
								{/if}
							</span>
						{/if}
					</label>
				{/each}
			</div>
		{/if}
	</fieldset>

	<div
		class="flex items-center justify-between gap-4 border-t border-fog px-4 py-3 dark:border-dark-border"
	>
		<button
			type="button"
			onclick={clearDraft}
			disabled={draftCategories.length === 0}
			class="shrink-0 cursor-pointer text-xs font-semibold whitespace-nowrap text-slate underline underline-offset-4 transition hover:text-obsidian focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none disabled:cursor-not-allowed disabled:no-underline disabled:opacity-40 dark:text-pebble dark:hover:text-paper dark:focus-visible:ring-lime-voltage"
		>
			{t('expenses.clearCategories')}
		</button>
		<Button
			type="button"
			variant="dark"
			size="sm"
			onclick={applyDraftCategories}
			class="shrink-0 px-5 py-2 text-xs font-bold whitespace-nowrap"
		>
			{draftCategories.length > 0
				? t('expenses.applyFilterCount', { count: draftCategories.length })
				: t('expenses.applyFilter')}
		</Button>
	</div>
{/snippet}

{#snippet sortOptionsContent(isSheet: boolean)}
	<div
		class="flex items-center justify-between border-b border-fog px-4 py-3 dark:border-dark-border"
	>
		<h2 id={sortTitleId} class="text-sm font-bold text-obsidian dark:text-paper">
			{t('expenses.sortBy')}
		</h2>
		{#if isSheet}
			<button
				type="button"
				onclick={() => closePanel(true)}
				aria-label={t('common.close')}
				class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate transition hover:bg-fog hover:text-obsidian focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-pebble dark:hover:bg-dark-border dark:hover:text-paper dark:focus-visible:ring-lime-voltage"
			>
				<HugeiconsIcon icon={Cancel01Icon} size={16} />
			</button>
		{/if}
	</div>

	<div role="radiogroup" aria-labelledby={sortTitleId} class="space-y-0.5 p-2">
		{#each EXPENSE_SORT_OPTIONS as option (option)}
			{@const isSelected = sort === option}
			<button
				type="button"
				role="radio"
				aria-checked={isSelected}
				onclick={() => selectSort(option)}
				class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:focus-visible:ring-lime-voltage {isSheet
					? 'min-h-[44px] py-2'
					: 'min-h-[38px] py-1.5'} {isSelected
					? 'bg-linen-mist/75 font-bold text-forest-ink dark:bg-spruce/40 dark:text-lime-voltage'
					: 'font-medium text-charcoal hover:bg-fog/70 dark:text-linen-mist dark:hover:bg-dark-surface/70'}"
			>
				<span>{sortLabels[option]}</span>
				{#if isSelected}
					<HugeiconsIcon
						icon={Tick02Icon}
						size={16}
						class="shrink-0 text-forest-ink dark:text-lime-voltage"
					/>
				{/if}
			</button>
		{/each}
	</div>
{/snippet}

<div class="mb-5 space-y-2.5" data-testid="expense-filter-bar">
	<!-- Primary Controls Row -->
	<div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
		<!-- Search Input -->
		<div class="relative flex-1">
			<label for={searchInputId} class="sr-only">{t('expenses.searchLabel')}</label>
			<div
				class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate dark:text-pebble"
			>
				{#if isNavigating}
					<span
						class="h-4 w-4 animate-spin rounded-full border-2 border-forest-ink/30 border-t-forest-ink dark:border-lime-voltage/30 dark:border-t-lime-voltage"
						aria-hidden="true"
					></span>
				{:else}
					<HugeiconsIcon icon={Search01Icon} size={17} />
				{/if}
			</div>
			<input
				bind:this={searchInputEl}
				id={searchInputId}
				type="search"
				inputmode="search"
				enterkeyhint="search"
				autocomplete="off"
				maxlength={100}
				placeholder={t('expenses.searchPlaceholder')}
				value={localSearch}
				oninput={handleSearchInput}
				onkeydown={handleSearchKeydown}
				class="h-10 w-full rounded-[10px] border border-fog bg-paper pl-9 text-base text-obsidian transition-colors placeholder:text-pebble focus:border-forest-ink focus:ring-1 focus:ring-forest-ink focus:outline-none sm:text-sm dark:border-dark-border dark:bg-dark-card dark:text-paper dark:placeholder:text-pebble dark:focus:border-lime-voltage dark:focus:ring-lime-voltage [&::-webkit-search-cancel-button]:hidden {localSearch.length >
				0
					? 'pr-9'
					: 'pr-3'}"
			/>
			{#if localSearch.length > 0}
				<button
					type="button"
					onclick={clearSearch}
					aria-label={t('expenses.clearSearch')}
					class="absolute inset-y-0 right-0 flex w-9 cursor-pointer items-center justify-center rounded-r-[10px] text-slate transition hover:text-obsidian focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-pebble dark:hover:text-paper dark:focus-visible:ring-lime-voltage"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={15} />
				</button>
			{/if}
		</div>

		<!-- Filter & Sort Triggers -->
		<div
			class={showCategoryFilter
				? 'grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-2'
				: 'flex items-center justify-between gap-2 sm:shrink-0'}
		>
			{#if showCategoryFilter}
				<div bind:this={categoryWrapperEl} class="relative">
					<button
						bind:this={categoryTriggerEl}
						type="button"
						onclick={() => togglePanel('category')}
						aria-expanded={openPanel === 'category'}
						aria-controls={categoryPanelId}
						data-testid="expense-category-filter-trigger"
						class="inline-flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none sm:w-auto sm:justify-center dark:focus-visible:ring-lime-voltage {selectedCategories.length >
						0
							? 'border-forest-ink bg-linen-mist/70 text-forest-ink dark:border-lime-voltage dark:bg-spruce/40 dark:text-lime-voltage'
							: 'border-fog bg-paper text-charcoal hover:border-pebble/70 hover:bg-fog/50 dark:border-dark-border dark:bg-dark-card dark:text-linen-mist dark:hover:border-slate/70'}"
					>
						<span class="flex min-w-0 items-center gap-1.5">
							<HugeiconsIcon icon={FilterHorizontalIcon} size={15} class="shrink-0" />
							<span class="truncate">{t('expenses.categoryFilterLabel')}</span>
							{#if selectedCategories.length > 0}
								<span
									class="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-forest-ink px-1.5 text-[11px] leading-none font-bold text-paper tabular-nums dark:bg-lime-voltage dark:text-forest-ink"
								>
									{selectedCategories.length}
								</span>
							{/if}
						</span>
						<HugeiconsIcon
							icon={ArrowDown01Icon}
							size={14}
							class="shrink-0 transition-transform {openPanel === 'category' ? 'rotate-180' : ''}"
						/>
					</button>

					{#if openPanel === 'category' && !isMobileViewport}
						<div
							id={categoryPanelId}
							role="dialog"
							aria-modal="false"
							aria-labelledby={categoryTitleId}
							transition:fly={{ y: -6, duration: 150 }}
							data-testid="expense-category-popover"
							class="absolute top-full right-0 z-40 mt-2 w-max max-w-[min(30rem,calc(100vw-9.5rem))] min-w-72 overflow-hidden rounded-[10px] border border-fog bg-paper shadow-xl lg:max-w-[min(34rem,calc(100vw-22rem))] dark:border-dark-border dark:bg-dark-card"
						>
							{@render categoryChecklistContent(false)}
						</div>
					{/if}
				</div>
			{/if}

			<div bind:this={sortWrapperEl} class="relative {showCategoryFilter ? '' : 'shrink-0'}">
				<button
					bind:this={sortTriggerEl}
					type="button"
					onclick={() => togglePanel('sort')}
					aria-expanded={openPanel === 'sort'}
					aria-controls={sortPanelId}
					aria-label="{t('expenses.sortLabel')}: {sortLabels[sort]}"
					data-testid="expense-sort-trigger"
					class="inline-flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none sm:w-auto sm:justify-center dark:focus-visible:ring-lime-voltage {sort !==
					'newest'
						? 'border-forest-ink bg-linen-mist/70 text-forest-ink dark:border-lime-voltage dark:bg-spruce/40 dark:text-lime-voltage'
						: 'border-fog bg-paper text-charcoal hover:border-pebble/70 hover:bg-fog/50 dark:border-dark-border dark:bg-dark-card dark:text-linen-mist dark:hover:border-slate/70'}"
				>
					<span class="flex min-w-0 items-center gap-1.5">
						<HugeiconsIcon icon={Sorting05Icon} size={15} class="shrink-0" />
						<span class="truncate">{sortLabels[sort]}</span>
					</span>
					<HugeiconsIcon
						icon={ArrowDown01Icon}
						size={14}
						class="shrink-0 transition-transform {openPanel === 'sort' ? 'rotate-180' : ''}"
					/>
				</button>

				{#if openPanel === 'sort' && !isMobileViewport}
					<div
						id={sortPanelId}
						role="dialog"
						aria-modal="false"
						aria-labelledby={sortTitleId}
						transition:fly={{ y: -6, duration: 150 }}
						data-testid="expense-sort-popover"
						class="absolute top-full right-0 z-40 mt-2 w-52 overflow-hidden rounded-[10px] border border-fog bg-paper shadow-xl dark:border-dark-border dark:bg-dark-card"
					>
						{@render sortOptionsContent(false)}
					</div>
				{/if}
			</div>

			{#if !showCategoryFilter && hasActiveFilters}
				<div class="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1 sm:hidden">
					<button
						type="button"
						onclick={resetAllFilters}
						class="cursor-pointer rounded-md py-1 text-xs font-semibold text-forest-ink underline underline-offset-4 transition hover:opacity-75 focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-lime-voltage dark:focus-visible:ring-lime-voltage"
					>
						{t('expenses.resetFilters')}
					</button>
					<span
						aria-live="polite"
						class="text-xs font-medium text-slate tabular-nums dark:text-pebble"
					>
						{resultsLabel}
					</span>
				</div>
			{/if}
		</div>
	</div>

	<!-- Active Filters & Result Count Strip (only shown when a filter or sort is active) -->
	{#if hasActiveFilters}
		<div
			class="flex-wrap items-center justify-between gap-2 {showCategoryFilter
				? 'flex'
				: 'hidden sm:flex'}"
		>
			<div class="flex flex-wrap items-center gap-1.5">
				{#if showCategoryFilter}
					{#each selectedCategoryObjects as cat (cat.id)}
						<button
							type="button"
							onclick={() => removeCategory(cat.id)}
							aria-label={t('expenses.removeCategoryFilter', { name: cat.name })}
							class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-linen-mist px-2.5 py-1 text-xs font-semibold text-forest-ink transition hover:bg-lime-voltage/50 focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:bg-spruce/45 dark:text-lime-voltage dark:hover:bg-spruce/70 dark:focus-visible:ring-lime-voltage"
						>
							<span class="max-w-[140px] truncate">{cat.name}</span>
							<HugeiconsIcon icon={Cancel01Icon} size={12} class="shrink-0" />
						</button>
					{/each}
				{/if}

				<button
					type="button"
					onclick={resetAllFilters}
					data-testid="expense-reset-filters"
					class="cursor-pointer rounded-md px-1.5 py-1 text-xs font-semibold text-forest-ink underline underline-offset-4 transition hover:opacity-75 focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:text-lime-voltage dark:focus-visible:ring-lime-voltage"
				>
					{t('expenses.resetFilters')}
				</button>
			</div>

			<p
				aria-live="polite"
				class="text-xs font-medium text-slate tabular-nums dark:text-pebble {showCategoryFilter
					? ''
					: 'hidden sm:block'}"
			>
				{resultsLabel}
			</p>
		</div>
	{/if}
</div>

<!-- Mobile Bottom Sheets (portaled to body for safe top-layer stacking) -->
{#if openPanel !== null && isMobileViewport}
	<div {@attach portalToBody} class="fixed inset-0 z-50 sm:hidden">
		<button
			type="button"
			transition:fade={{ duration: 160 }}
			onclick={() => closePanel(true)}
			aria-label={t('common.close')}
			tabindex="-1"
			class="fixed inset-0 h-full w-full cursor-default border-none bg-obsidian/45 backdrop-blur-[1px]"
		></button>

		<div
			id={openPanel === 'category' ? categoryPanelId : sortPanelId}
			role="dialog"
			aria-modal="true"
			aria-labelledby={openPanel === 'category' ? categoryTitleId : sortTitleId}
			transition:fly={{ y: 260, duration: 220 }}
			data-testid={openPanel === 'category' ? 'expense-category-sheet' : 'expense-sort-sheet'}
			class="fixed inset-x-0 bottom-0 z-10 overflow-hidden rounded-t-3xl border-t border-fog bg-paper pb-[env(safe-area-inset-bottom,0px)] shadow-xl dark:border-dark-border dark:bg-dark-card"
		>
			<div class="flex justify-center pt-2.5 pb-1" aria-hidden="true">
				<div class="h-1 w-10 rounded-full bg-fog dark:bg-dark-border"></div>
			</div>

			{#if openPanel === 'category'}
				{@render categoryChecklistContent(true)}
			{:else}
				{@render sortOptionsContent(true)}
			{/if}
		</div>
	</div>
{/if}
