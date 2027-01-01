<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ViewIcon, ViewOffSlashIcon } from '@hugeicons/core-free-icons';
	import { t } from '#lib/i18n/index.js';

	interface Props extends Omit<HTMLInputAttributes, 'value'> {
		label?: string;
		error?: string;
		hint?: string;
		value?: string | number;
		class?: string;
		maxlength?: number;
		showCharCount?: boolean;
	}

	let {
		label,
		error,
		hint,
		value = $bindable(''),
		class: className = '',
		id,
		type = 'text',
		disabled = false,
		maxlength,
		showCharCount = false,
		...restProps
	}: Props = $props();

	let isPasswordVisible = $state(false);

	const inputId = $derived(
		id || (label ? `input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)
	);

	const isPassword = $derived(type === 'password');
	const effectiveType = $derived(isPassword ? (isPasswordVisible ? 'text' : 'password') : type);
	const toggleLabel = $derived(
		isPasswordVisible ? t('common.hidePassword') : t('common.showPassword')
	);

	const charCount = $derived(value !== undefined && value !== null ? String(value).length : 0);
	const displayCounter = $derived(Boolean(showCharCount && maxlength !== undefined));

	function attachFormListeners(node: HTMLInputElement) {
		const form = node.form;
		if (!form) return;

		const hidePassword = () => {
			isPasswordVisible = false;
		};

		form.addEventListener('submit', hidePassword);
		form.addEventListener('reset', hidePassword);

		return () => {
			form.removeEventListener('submit', hidePassword);
			form.removeEventListener('reset', hidePassword);
		};
	}
</script>

{#snippet inputField(paddingClass: string)}
	<input
		id={inputId}
		type={effectiveType}
		{disabled}
		{maxlength}
		bind:value
		spellcheck={isPassword ? false : undefined}
		autocapitalize={isPassword ? 'none' : undefined}
		autocorrect={isPassword ? 'off' : undefined}
		{@attach isPassword ? attachFormListeners : undefined}
		class={[
			'w-full rounded-lg border py-3 text-base text-obsidian transition-colors placeholder:text-pebble focus:ring-1 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-dark-surface dark:text-paper dark:placeholder:text-pebble',
			paddingClass,
			error
				? 'border-alarm-red focus:border-alarm-red focus:ring-alarm-red'
				: 'border-pebble focus:border-forest-ink focus:ring-forest-ink dark:border-dark-border dark:focus:border-lime-voltage dark:focus:ring-lime-voltage',
			className
		]}
		{...restProps}
	/>
{/snippet}

<div class="flex w-full flex-col gap-1.5 font-sans">
	{#if label}
		<label for={inputId} class="text-sm font-medium text-charcoal dark:text-stone-200">
			{label}
		</label>
	{/if}

	{#if isPassword}
		<div class="relative w-full">
			{@render inputField('pr-12 pl-4')}
			<button
				type="button"
				{disabled}
				aria-label={toggleLabel}
				title={toggleLabel}
				aria-pressed={isPasswordVisible}
				aria-controls={inputId}
				onmousedown={(e) => {
					if (!disabled) e.preventDefault();
				}}
				onclick={() => {
					isPasswordVisible = !isPasswordVisible;
				}}
				class="group absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-lg focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
			>
				<span
					class={[
						'flex h-8 w-8 items-center justify-center rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-forest-ink dark:group-focus-visible:ring-lime-voltage',
						isPasswordVisible
							? 'text-forest-ink dark:text-lime-voltage'
							: 'text-slate dark:text-pebble',
						!disabled &&
							'group-hover:bg-fog group-hover:text-forest-ink dark:group-hover:bg-dark-muted dark:group-hover:text-lime-voltage'
					]}
				>
					<HugeiconsIcon
						icon={ViewIcon}
						altIcon={ViewOffSlashIcon}
						showAlt={isPasswordVisible}
						size={18}
					/>
				</span>
			</button>
		</div>
	{:else}
		{@render inputField('px-4')}
	{/if}

	{#if error || hint || displayCounter}
		<div class="flex items-center justify-between gap-2 text-xs">
			<div>
				{#if error}
					<p class="font-medium text-alarm-red dark:text-red-400">{error}</p>
				{:else if hint}
					<p class="text-slate dark:text-stone-400">{hint}</p>
				{/if}
			</div>
			{#if displayCounter}
				<span
					data-testid="input-char-count"
					class="ml-auto shrink-0 text-[11px] font-medium text-slate/75 tabular-nums dark:text-pebble/75"
					aria-live="polite"
				>
					{charCount}/{maxlength}
				</span>
			{/if}
		</div>
	{/if}
</div>
