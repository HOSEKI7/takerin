<script lang="ts">
	import { t } from '#lib/i18n/index.js';
</script>

<svelte:head>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="flex min-h-screen items-center justify-center p-4">
	<p class="text-sm text-slate dark:text-stone-300">
		{t('auth.resetPassword.redirecting') || 'Mengalihkan ke halaman lupa kata sandi...'}
	</p>
</div>
