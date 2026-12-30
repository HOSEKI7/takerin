<script lang="ts">
	import type { PageProps } from './$types.js';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import ExpenseFilterBar from '#lib/components/ExpenseFilterBar.svelte';
	import { resolve } from '$app/paths';
	import { formatRupiah, formatDate } from '#lib/validation/onboarding.js';
	import { serializeCategoryIds, type ExpenseSort } from '#lib/validation/expense.js';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { notifySuccess } from '#lib/notifications/toast.js';
	import { goto } from '$app/navigation';
	import { page, navigating } from '$app/state';
	import { enhance } from '$app/forms';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		PlusSignIcon,
		Delete02Icon,
		Coins01Icon,
		PiggyBankIcon,
		ArrowLeft01Icon,
		ArrowRight01Icon,
		Search01Icon
	} from '@hugeicons/core-free-icons';

	let { data }: PageProps = $props();
	const isNoIncome = $derived(data.period?.incomeMode === 'no_income');

	let deleteCandidateId = $state<string | null>(null);
	let isDeleting = $state(false);
	let deleteError = $state<string | null>(null);

	const selectedCategories = $derived(
		data.selectedCategories ??
			(data.selectedCategory ? data.selectedCategory.split(',').filter(Boolean) : [])
	);
	const searchQuery = $derived(data.searchQuery ?? '');
	const currentSort = $derived<ExpenseSort>(data.sort ?? 'newest');
	const hasActiveNarrowingFilters = $derived(
		searchQuery.trim().length > 0 || selectedCategories.length > 0
	);
	const isNavigating = $derived(
		Boolean(navigating.to && navigating.to.url.pathname === page.url.pathname)
	);

	function goToPage(targetPage: number) {
		if (targetPage < 1 || targetPage > data.totalPages || targetPage === data.page) return;
		const url = new URL(page.url.href);
		url.searchParams.set('page', String(targetPage));
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.toString());
	}

	function handleFilterChange(next: { search: string; categories: string[]; sort: ExpenseSort }) {
		const url = new URL(page.url.href);

		if (next.search) {
			url.searchParams.set('q', next.search);
		} else {
			url.searchParams.delete('q');
		}

		const serializedCategories = serializeCategoryIds(next.categories);
		if (serializedCategories) {
			url.searchParams.set('category', serializedCategories);
		} else {
			url.searchParams.delete('category');
		}

		if (next.sort && next.sort !== 'newest') {
			url.searchParams.set('sort', next.sort);
		} else {
			url.searchParams.delete('sort');
		}

		// Reset pagination back to page 1 when filters or sort order change
		url.searchParams.delete('page');

		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.toString(), { replace: true, reset: false });
	}

	function resetFilters() {
		handleFilterChange({ search: '', categories: [], sort: 'newest' });
	}
</script>

<main class="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
	<!-- Page Header & Period Summary -->
	<div class="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-end">
		<div>
			<h1 class="text-2xl font-black text-obsidian sm:text-3xl dark:text-paper">
				{t('expenses.title')}
			</h1>
			<p class="mt-1 text-xs text-slate sm:text-sm dark:text-pebble">
				{t('expenses.subtitle')}
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-3">
			{#if data.period && data.summary}
				<div class="flex flex-wrap items-center gap-3 text-xs">
					<div
						class="rounded-xl border border-fog bg-fog/40 px-3.5 py-2 dark:border-dark-border dark:bg-dark-card"
					>
						<span class="text-slate dark:text-pebble">{t('dashboard.totalSpent')}: </span>
						<span class="font-extrabold text-obsidian tabular-nums dark:text-paper"
							>{formatRupiah(data.summary.totalSpent)}</span
						>
					</div>
					{#if !isNoIncome}
						<div
							class="rounded-xl border border-fog bg-fog/40 px-3.5 py-2 dark:border-dark-border dark:bg-dark-card"
						>
							<span class="text-slate dark:text-pebble">{t('dashboard.remainingBudget')}: </span>
							<span
								class="font-extrabold tabular-nums {data.summary.remaining < 0
									? 'text-alarm-red'
									: 'text-forest-ink dark:text-lime-voltage'}"
							>
								{formatRupiah(data.summary.remaining)}
							</span>
						</div>
					{/if}
				</div>
			{/if}
			<a href={resolve('/(app)/expenses/new')}>
				<Button variant="primary" size="sm" class="flex items-center gap-1.5 font-bold shadow-sm">
					<HugeiconsIcon icon={PlusSignIcon} class="h-4 w-4" />
					<span>{t('expenses.newExpenseButton')}</span>
				</Button>
			</a>
		</div>
	</div>

	<!-- COMPACT SEARCH, MULTI-CATEGORY & SORT BAR -->
	<ExpenseFilterBar
		categories={data.categories}
		{selectedCategories}
		{searchQuery}
		sort={currentSort}
		totalCount={data.totalCount}
		{isNavigating}
		onChange={handleFilterChange}
	/>

	<!-- EXPENSES LIST -->
	{#if data.expenses.length === 0}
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
						icon={Coins01Icon}
						class="h-6 w-6 text-forest-ink dark:text-lime-voltage"
					/>
				{/if}
			</div>
			<h2 class="mt-4 text-lg font-bold text-forest-ink dark:text-linen-mist">
				{hasActiveNarrowingFilters ? t('expenses.noFilterResultsTitle') : t('expenses.noExpenses')}
			</h2>
			<p class="mx-auto mt-2 max-w-md text-xs text-charcoal sm:text-sm dark:text-pebble">
				{hasActiveNarrowingFilters
					? t('expenses.noFilterResultsDesc')
					: isNoIncome
						? t('dashboard.noIncomeNoExpensesHelp')
						: t('dashboard.noExpensesHelp')}
			</p>
			<div class="mt-5 flex flex-wrap items-center justify-center gap-3">
				{#if hasActiveNarrowingFilters}
					<Button variant="secondary" size="md" onclick={resetFilters}>
						{t('expenses.resetFilters')}
					</Button>
				{:else}
					<a href={resolve('/(app)/expenses/new')}>
						<Button variant="primary" size="md">{t('expenses.newExpenseButton')}</Button>
					</a>
				{/if}
			</div>
		</Card>
	{:else}
		<!-- Compact 2-Line List Rows (~56–64px) -->
		<div class="space-y-2">
			{#each data.expenses as exp (exp.id)}
				<div
					class="group relative flex flex-col justify-between rounded-xl border border-fog bg-paper p-3 transition hover:border-forest-ink/40 hover:bg-fog/20 sm:px-4 sm:py-2.5 dark:border-dark-border dark:bg-dark-card dark:hover:border-lime-voltage/40 dark:hover:bg-dark-surface/40"
				>
					<!-- Stretched clickable area to edit expense -->
					<a
						href={resolve('/(app)/expenses/[id]/edit', { id: exp.id })}
						class="absolute inset-0 z-0 rounded-xl focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none dark:focus-visible:ring-lime-voltage"
						aria-label="{t('common.edit')} {exp.name}"
					></a>

					<!-- Baris Atas: Nama Pengeluaran di kiri, Nominal Rupiah tebal di kanan -->
					<div class="pointer-events-none z-10 flex items-center justify-between gap-3">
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
							<h2 class="truncate text-sm font-bold text-obsidian sm:text-base dark:text-paper">
								{exp.name}
							</h2>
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

					<!-- Baris Bawah: Badge kategori & tanggal/jam di kiri, Tombol hapus cepat di kanan -->
					<div class="pointer-events-none z-10 mt-1 flex items-center justify-between gap-2">
						<div class="flex min-w-0 items-center gap-1.5 text-xs text-slate dark:text-pebble">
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

						<!-- Quick Delete Button (Interactive with generous tap target) -->
						<button
							type="button"
							class="pointer-events-auto relative z-20 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate transition hover:bg-alarm-red/10 hover:text-alarm-red focus-visible:ring-2 focus-visible:ring-alarm-red focus-visible:outline-none dark:text-pebble dark:hover:bg-alarm-red/20 dark:hover:text-alarm-red"
							aria-label="{t('common.delete')} {exp.name}"
							onclick={(e) => {
								e.stopPropagation();
								deleteCandidateId = exp.id;
								deleteError = null;
							}}
						>
							<HugeiconsIcon icon={Delete02Icon} size={17} />
						</button>
					</div>
				</div>
			{/each}
		</div>

		<!-- Bounded Pagination Bar -->
		<nav
			class="mt-6 flex items-center justify-between border-t border-fog/80 pt-4 dark:border-dark-border"
			aria-label={t('expenses.pagination.ariaNav')}
		>
			<!-- Tombol Sebelumnya -->
			<Button
				type="button"
				variant="secondary"
				size="sm"
				disabled={data.page <= 1}
				onclick={() => goToPage(data.page - 1)}
				class="flex items-center gap-1.5 text-xs font-semibold"
				aria-label={t('expenses.pagination.previous')}
			>
				<HugeiconsIcon icon={ArrowLeft01Icon} size={15} />
				<span>{t('expenses.pagination.previous')}</span>
			</Button>

			<!-- Status Halaman -->
			<span class="text-xs font-medium text-slate tabular-nums dark:text-pebble">
				{t('expenses.pagination.pageOf', { current: data.page, total: data.totalPages })}
			</span>

			<!-- Tombol Berikutnya -->
			<Button
				type="button"
				variant="secondary"
				size="sm"
				disabled={data.page >= data.totalPages}
				onclick={() => goToPage(data.page + 1)}
				class="flex items-center gap-1.5 text-xs font-semibold"
				aria-label={t('expenses.pagination.next')}
			>
				<span>{t('expenses.pagination.next')}</span>
				<HugeiconsIcon icon={ArrowRight01Icon} size={15} />
			</Button>
		</nav>
	{/if}
</main>

<!-- DELETE CONFIRMATION MODAL -->
{#if deleteCandidateId}
	{@const targetExp = data.expenses.find((e) => e.id === deleteCandidateId)}
	<div
		role="dialog"
		aria-modal="true"
		aria-labelledby="modal-delete-title"
		class="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/60 p-4"
	>
		<div
			class="w-full max-w-md rounded-2xl border border-fog bg-paper p-6 shadow-lg dark:border-dark-border dark:bg-dark-card"
		>
			<div class="flex items-center gap-3 text-alarm-red">
				<div class="flex h-10 w-10 items-center justify-center rounded-full bg-alarm-red/10">
					<HugeiconsIcon icon={Delete02Icon} class="h-5 w-5" />
				</div>
				<h3 id="modal-delete-title" class="text-lg font-bold text-obsidian dark:text-paper">
					{t('expenses.deleteConfirmTitle')}
				</h3>
			</div>

			<p class="mt-3 text-xs text-charcoal sm:text-sm dark:text-pebble">
				{t('expenses.deleteConfirmDesc')}
				<strong class="text-obsidian dark:text-paper">"{targetExp?.name}"</strong> ({targetExp
					? formatRupiah(targetExp.amount)
					: ''})
			</p>

			{#if deleteError}
				<div
					role="alert"
					class="mt-3 rounded-lg border border-alarm-red/40 bg-alarm-red/10 p-2.5 text-xs text-alarm-red dark:border-alarm-red/50 dark:bg-alarm-red/20"
				>
					{deleteError}
				</div>
			{/if}

			<form
				method="POST"
				action="?/delete"
				use:enhance={() => {
					isDeleting = true;
					deleteError = null;
					return async ({ result, update }) => {
						isDeleting = false;
						if (result.type === 'success') {
							deleteCandidateId = null;
							notifySuccess(
								t('notifications.toast.expenseDeletedTitle'),
								t('notifications.toast.expenseDeletedDesc')
							);
							await update();
						} else if (result.type === 'failure') {
							deleteError = (result.data?.error as string) ?? t('expenses.deleteFailed');
						} else {
							await update();
						}
					};
				}}
				class="mt-6 flex items-center justify-end gap-3"
			>
				<input type="hidden" name="id" value={deleteCandidateId} />

				<Button
					type="button"
					variant="secondary"
					size="sm"
					disabled={isDeleting}
					onclick={() => {
						deleteCandidateId = null;
						deleteError = null;
					}}
				>
					{t('common.cancel')}
				</Button>

				<button
					type="submit"
					disabled={isDeleting}
					class="inline-flex cursor-pointer items-center justify-center rounded-full bg-alarm-red px-4 py-1.5 text-xs font-semibold text-paper transition hover:brightness-95 active:brightness-90 disabled:opacity-50"
				>
					{isDeleting ? t('common.deleting') : t('common.delete')}
				</button>
			</form>
		</div>
	</div>
{/if}
