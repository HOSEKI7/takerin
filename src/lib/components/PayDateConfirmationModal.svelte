<script lang="ts">
	import { fade, scale } from 'svelte/transition';
	import { enhance } from '$app/forms';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Calendar01Icon,
		CheckmarkCircle02Icon,
		ArrowLeft01Icon,
		Clock01Icon
	} from '@hugeicons/core-free-icons';
	import { t, getLocale } from '#lib/i18n/index.js';
	import { lockScroll, unlockScroll } from '#lib/scroll-lock.js';
	import { formatDate } from '#lib/validation/onboarding.js';
	import {
		addDaysISO,
		getFirstPayDateOnOrAfter,
		isValidISODate,
		type PayDateConfirmationGateState
	} from '#lib/validation/period.js';
	import { notifySuccess } from '#lib/notifications/toast.js';

	interface Props {
		isOpen?: boolean;
		gate: PayDateConfirmationGateState | null;
		actionUrl?: string;
		isSubmitting?: boolean;
		onComplete?: () => void;
	}

	let {
		isOpen = false,
		gate,
		actionUrl = '/dashboard?/confirmPayDate',
		isSubmitting: externalSubmitting = false,
		onComplete
	}: Props = $props();

	let step = $state<'confirm' | 'adjust'>('confirm');
	let scope = $state<'once' | 'forever'>('once');
	let selectedDate = $state('');
	let selectedDay = $state('');
	let formError = $state<string | null>(null);
	let internalSubmitting = $state(false);
	let modalContainer = $state<HTMLElement | null>(null);

	let wasOpen = false;
	$effect(() => {
		if (isOpen && !wasOpen) {
			step = 'confirm';
			scope = 'once';
			selectedDate = gate?.minOneTimeDate ?? '';
			selectedDay = gate ? String(gate.routinePayDay) : '';
			formError = null;
		}
		wasOpen = isOpen;
	});

	const isBusy = $derived(externalSubmitting || internalSubmitting);

	const effectiveMode = $derived(
		step === 'confirm' ? 'keep' : scope === 'once' ? 'delay_once' : 'delay_forever'
	);

	const adjustmentPreview = $derived.by(() => {
		if (!gate || step !== 'adjust') return null;

		if (scope === 'once') {
			if (!isValidISODate(selectedDate)) return null;
			if (selectedDate < gate.minOneTimeDate || selectedDate > gate.maxOneTimeDate) return null;
			return {
				endDate: addDaysISO(selectedDate, -1),
				nextStartDate: selectedDate
			};
		}

		const parsed = /^\d+$/.test(selectedDay.trim()) ? parseInt(selectedDay.trim(), 10) : NaN;
		if (Number.isNaN(parsed) || parsed < 1 || parsed > 31 || parsed === gate.routinePayDay) {
			return null;
		}
		const nextStartDate = getFirstPayDateOnOrAfter(addDaysISO(gate.upcomingPayDate, 1), parsed);
		return {
			endDate: addDaysISO(nextStartDate, -1),
			nextStartDate,
			newDay: parsed
		};
	});

	function validateAdjustment(): boolean {
		if (!gate) return false;
		formError = null;

		if (scope === 'once') {
			if (!selectedDate || !isValidISODate(selectedDate)) {
				formError = t('payDateConfirmation.errorDateRequired');
				return false;
			}
			if (selectedDate < gate.minOneTimeDate || selectedDate > gate.maxOneTimeDate) {
				formError = t('payDateConfirmation.newDateHelp', {
					min: formatDate(gate.minOneTimeDate, getLocale()),
					max: formatDate(gate.maxOneTimeDate, getLocale())
				});
				return false;
			}
			return true;
		}

		const parsed = /^\d+$/.test(selectedDay.trim()) ? parseInt(selectedDay.trim(), 10) : NaN;
		if (Number.isNaN(parsed) || parsed < 1 || parsed > 31) {
			formError = t('payDateConfirmation.errorDayInvalid');
			return false;
		}
		if (parsed === gate.routinePayDay) {
			formError = t('payDateConfirmation.errorDaySame');
			return false;
		}
		return true;
	}

	function handleOpenAdjust() {
		formError = null;
		step = 'adjust';
		if (gate) {
			selectedDate = gate.minOneTimeDate;
			selectedDay = String(gate.routinePayDay);
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!isOpen) return;

		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			return;
		}

		if (e.key === 'Tab' && modalContainer) {
			const focusable = modalContainer.querySelectorAll<HTMLElement>(
				'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
			);
			if (focusable.length === 0) return;

			const first = focusable[0];
			const last = focusable[focusable.length - 1];

			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		}
	}

	$effect(() => {
		if (isOpen) {
			lockScroll();
			requestAnimationFrame(() => {
				const firstFocusable = modalContainer?.querySelector<HTMLElement>(
					'button:not([disabled]), input:not([disabled])'
				);
				firstFocusable?.focus();
			});
			return () => {
				unlockScroll();
			};
		}
	});
</script>

<svelte:window onkeydown={handleKeydown} />

{#if isOpen && gate}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
		role="presentation"
		data-testid="pay-date-confirmation-gate"
	>
		<!-- Non-dismissible Backdrop Overlay -->
		<div
			data-testid="pay-date-confirmation-backdrop"
			transition:fade={{ duration: 200 }}
			class="fixed inset-0 h-full w-full bg-obsidian/75 backdrop-blur-sm"
			aria-hidden="true"
		></div>

		<!-- Accessible Alert Dialog Container -->
		<div
			bind:this={modalContainer}
			role="alertdialog"
			aria-modal="true"
			aria-labelledby="pay-date-confirmation-title"
			aria-describedby="pay-date-confirmation-desc"
			transition:scale={{ start: 0.95, duration: 200 }}
			class="relative z-10 flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-fog bg-paper shadow-2xl sm:rounded-[28px] dark:border-dark-border dark:bg-dark-surface"
		>
			<!-- Header Block (Flat design matching DESIGN.md) -->
			<div
				class="border-b border-fog/80 bg-linen-mist/30 p-5 text-center sm:p-6 dark:border-dark-border/80 dark:bg-dark-card/50"
			>
				<div
					class="mb-3 inline-flex items-center gap-1.5 rounded-full bg-linen-mist px-3 py-1 text-xs font-bold text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
				>
					<HugeiconsIcon
						icon={Clock01Icon}
						size={14}
						class="text-forest-ink dark:text-lime-voltage"
					/>
					<span>{t('payDateConfirmation.badge', { days: gate.daysUntilPayDate })}</span>
				</div>

				<h2
					id="pay-date-confirmation-title"
					class="font-display text-2xl font-black tracking-tight text-obsidian sm:text-3xl dark:text-paper"
				>
					{step === 'confirm'
						? t('payDateConfirmation.title')
						: t('payDateConfirmation.adjustTitle')}
				</h2>
				<p
					id="pay-date-confirmation-desc"
					class="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate sm:text-sm dark:text-pebble"
				>
					{step === 'confirm'
						? t('payDateConfirmation.subtitle', {
								date: formatDate(gate.upcomingPayDate, getLocale())
							})
						: t('payDateConfirmation.adjustSubtitle')}
				</p>
			</div>

			<form
				method="POST"
				action={actionUrl}
				use:enhance={({ cancel }) => {
					formError = null;
					if (step === 'adjust' && !validateAdjustment()) {
						cancel();
						return;
					}

					internalSubmitting = true;

					return async ({ result, update }) => {
						internalSubmitting = false;
						if (result.type === 'failure') {
							formError =
								((result.data as Record<string, unknown> | undefined)?.error as string) ??
								t('settings.systemError');
							return;
						}
						if (result.type === 'success') {
							const data = result.data as
								{ mode?: string; targetPayDate?: string; payDay?: number } | undefined;
							const targetDateLabel = formatDate(
								data?.targetPayDate ?? gate.upcomingPayDate,
								getLocale()
							);

							if (data?.mode === 'delay_once') {
								notifySuccess(
									t('payDateConfirmation.toastAdjustedOnceTitle'),
									t('payDateConfirmation.toastAdjustedOnceDesc', { date: targetDateLabel })
								);
							} else if (data?.mode === 'delay_forever') {
								notifySuccess(
									t('payDateConfirmation.toastAdjustedForeverTitle'),
									t('payDateConfirmation.toastAdjustedForeverDesc', {
										day: data.payDay ?? Number(selectedDay),
										date: targetDateLabel
									})
								);
							} else {
								notifySuccess(
									t('payDateConfirmation.toastKeptTitle'),
									t('payDateConfirmation.toastKeptDesc', { date: targetDateLabel })
								);
							}

							onComplete?.();
						}
						await update({ reset: false });
					};
				}}
				class="flex flex-1 flex-col overflow-hidden"
			>
				<input type="hidden" name="mode" value={effectiveMode} />

				<div class="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
					{#if formError}
						<div
							role="alert"
							class="rounded-[10px] border border-alarm-red/25 bg-alarm-red/10 p-3.5 text-xs font-semibold text-alarm-red dark:bg-alarm-red/15"
						>
							{formError}
						</div>
					{/if}

					{#if step === 'confirm'}
						<div
							class="flex items-center justify-between gap-4 rounded-[10px] border border-fog bg-fog/35 p-4 dark:border-dark-border dark:bg-dark-card/50"
						>
							<div class="flex items-center gap-3">
								<div
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-linen-mist text-forest-ink dark:bg-spruce/60 dark:text-lime-voltage"
								>
									<HugeiconsIcon icon={Calendar01Icon} size={18} />
								</div>
								<div>
									<p
										class="text-[11px] font-bold tracking-wider text-slate uppercase dark:text-pebble"
									>
										{t('payDateConfirmation.scheduledLabel')}
									</p>
									<p
										data-testid="pay-date-scheduled-display"
										class="font-display text-lg font-black text-obsidian tabular-nums dark:text-paper"
									>
										{formatDate(gate.upcomingPayDate, getLocale())}
									</p>
									<p class="text-xs text-slate dark:text-pebble">
										{t('payDateConfirmation.routineLabel', { day: gate.routinePayDay })}
									</p>
								</div>
							</div>
						</div>
					{:else}
						<!-- Scope selection -->
						<fieldset class="space-y-2">
							<legend
								class="text-xs font-bold tracking-wider text-slate uppercase dark:text-pebble"
							>
								{t('payDateConfirmation.scopeLabel')}
							</legend>

							<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
								<label
									class="flex cursor-pointer flex-col gap-1 rounded-[10px] border p-3.5 transition {scope ===
									'once'
										? 'border-forest-ink bg-linen-mist/45 dark:border-lime-voltage dark:bg-spruce/40'
										: 'border-fog bg-paper hover:bg-fog/30 dark:border-dark-border dark:bg-dark-card/40'}"
								>
									<div class="flex items-center gap-2">
										<input
											type="radio"
											name="scopeChoice"
											value="once"
											bind:group={scope}
											onchange={() => (formError = null)}
											disabled={isBusy}
											class="accent-forest-ink dark:accent-lime-voltage"
										/>
										<span class="text-xs font-bold text-obsidian dark:text-paper">
											{t('payDateConfirmation.scopeOnce')}
										</span>
									</div>
									<span class="pl-5 text-[11px] leading-snug text-slate dark:text-pebble">
										{t('payDateConfirmation.scopeOnceHint', { day: gate.routinePayDay })}
									</span>
								</label>

								<label
									class="flex cursor-pointer flex-col gap-1 rounded-[10px] border p-3.5 transition {scope ===
									'forever'
										? 'border-forest-ink bg-linen-mist/45 dark:border-lime-voltage dark:bg-spruce/40'
										: 'border-fog bg-paper hover:bg-fog/30 dark:border-dark-border dark:bg-dark-card/40'}"
								>
									<div class="flex items-center gap-2">
										<input
											type="radio"
											name="scopeChoice"
											value="forever"
											bind:group={scope}
											onchange={() => (formError = null)}
											disabled={isBusy}
											class="accent-forest-ink dark:accent-lime-voltage"
										/>
										<span class="text-xs font-bold text-obsidian dark:text-paper">
											{t('payDateConfirmation.scopeForever')}
										</span>
									</div>
									<span class="pl-5 text-[11px] leading-snug text-slate dark:text-pebble">
										{t('payDateConfirmation.scopeForeverHint')}
									</span>
								</label>
							</div>
						</fieldset>

						{#if scope === 'once'}
							<div class="flex flex-col gap-1.5">
								<label
									for="pay-date-override-input"
									class="text-xs font-semibold text-charcoal dark:text-linen-mist"
								>
									{t('payDateConfirmation.newDateLabel')}
								</label>
								<input
									id="pay-date-override-input"
									name="newPayDate"
									type="date"
									min={gate.minOneTimeDate}
									max={gate.maxOneTimeDate}
									bind:value={selectedDate}
									oninput={() => (formError = null)}
									disabled={isBusy}
									required
									class="w-full rounded-[10px] border border-pebble bg-paper px-3.5 py-2.5 text-sm text-obsidian tabular-nums transition focus:border-forest-ink focus:ring-1 focus:ring-forest-ink focus:outline-none disabled:opacity-50 dark:border-dark-border dark:bg-dark-card dark:text-paper dark:focus:border-lime-voltage dark:focus:ring-lime-voltage"
								/>
								<p class="text-[11px] text-slate dark:text-pebble">
									{t('payDateConfirmation.newDateHelp', {
										min: formatDate(gate.minOneTimeDate, getLocale()),
										max: formatDate(gate.maxOneTimeDate, getLocale())
									})}
								</p>
							</div>
						{:else}
							<div class="flex flex-col gap-1.5">
								<label
									for="pay-day-forever-input"
									class="text-xs font-semibold text-charcoal dark:text-linen-mist"
								>
									{t('payDateConfirmation.newDayLabel')}
								</label>
								<input
									id="pay-day-forever-input"
									name="newPayDay"
									type="number"
									min="1"
									max="31"
									step="1"
									bind:value={selectedDay}
									oninput={() => (formError = null)}
									disabled={isBusy}
									required
									class="w-full rounded-[10px] border border-pebble bg-paper px-3.5 py-2.5 text-sm text-obsidian tabular-nums transition focus:border-forest-ink focus:ring-1 focus:ring-forest-ink focus:outline-none disabled:opacity-50 dark:border-dark-border dark:bg-dark-card dark:text-paper dark:focus:border-lime-voltage dark:focus:ring-lime-voltage"
								/>
								<p class="text-[11px] text-slate dark:text-pebble">
									{t('payDateConfirmation.newDayHelp')}
								</p>
							</div>
						{/if}

						{#if adjustmentPreview}
							<div
								data-testid="pay-date-adjust-preview"
								class="space-y-1 rounded-[10px] border border-forest-ink/15 bg-linen-mist/40 p-3.5 text-xs text-forest-ink dark:border-lime-voltage/25 dark:bg-spruce/35 dark:text-lime-voltage"
							>
								<p class="font-bold">{t('payDateConfirmation.previewTitle')}</p>
								<p>
									{t('payDateConfirmation.previewExtend', {
										end: formatDate(adjustmentPreview.endDate, getLocale())
									})}
								</p>
								<p>
									{#if scope === 'once'}
										{t('payDateConfirmation.previewNextOnce', {
											nextStart: formatDate(adjustmentPreview.nextStartDate, getLocale()),
											routineDay: gate.routinePayDay
										})}
									{:else}
										{t('payDateConfirmation.previewNextForever', {
											nextStart: formatDate(adjustmentPreview.nextStartDate, getLocale()),
											newDay: adjustmentPreview.newDay ?? Number(selectedDay)
										})}
									{/if}
								</p>
							</div>
						{/if}
					{/if}
				</div>

				<!-- Footer Actions (Flat pill buttons matching DESIGN.md) -->
				<div
					class="border-t border-fog bg-paper p-4 sm:p-5 dark:border-dark-border dark:bg-dark-surface"
				>
					{#if step === 'confirm'}
						<div class="flex flex-col gap-2.5">
							<button
								type="submit"
								disabled={isBusy}
								class="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-ink px-6 py-3 text-sm font-bold text-paper transition hover:bg-spruce focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-lime-voltage dark:text-forest-ink dark:hover:brightness-95 dark:focus-visible:ring-lime-voltage"
							>
								{#if isBusy}
									<span
										class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
									></span>
									<span>{t('payDateConfirmation.confirming')}</span>
								{:else}
									<HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} />
									<span>{t('payDateConfirmation.confirmKeep')}</span>
								{/if}
							</button>

							<button
								type="button"
								onclick={handleOpenAdjust}
								disabled={isBusy}
								data-testid="btn-open-pay-date-adjust"
								class="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-fog bg-fog/40 px-6 py-2.5 text-xs font-bold text-obsidian transition hover:bg-fog focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:border-dark-border dark:bg-dark-card dark:text-paper dark:hover:bg-dark-border dark:focus-visible:ring-lime-voltage"
							>
								<span>{t('payDateConfirmation.openAdjust')}</span>
							</button>
						</div>
					{:else}
						<div class="flex items-center gap-2.5">
							<button
								type="button"
								onclick={() => {
									formError = null;
									step = 'confirm';
								}}
								disabled={isBusy}
								class="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-fog bg-transparent px-4 py-2.5 text-xs font-bold text-obsidian transition hover:bg-fog/60 focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none disabled:opacity-50 sm:text-sm dark:border-dark-border dark:text-paper dark:hover:bg-dark-card dark:focus-visible:ring-lime-voltage"
							>
								<HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
								<span>{t('payDateConfirmation.back')}</span>
							</button>

							<button
								type="submit"
								disabled={isBusy}
								data-testid="btn-submit-pay-date-adjust"
								class="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-ink px-5 py-2.5 text-xs font-bold text-paper transition hover:bg-spruce focus-visible:ring-2 focus-visible:ring-forest-ink focus-visible:outline-none active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:bg-lime-voltage dark:text-forest-ink dark:hover:brightness-95 dark:focus-visible:ring-lime-voltage"
							>
								{#if isBusy}
									<span
										class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
									></span>
									<span>{t('payDateConfirmation.confirming')}</span>
								{:else}
									<HugeiconsIcon icon={CheckmarkCircle02Icon} size={17} />
									<span>{t('payDateConfirmation.submitAdjust')}</span>
								{/if}
							</button>
						</div>
					{/if}
				</div>
			</form>
		</div>
	</div>
{/if}
