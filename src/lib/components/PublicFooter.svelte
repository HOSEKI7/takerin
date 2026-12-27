<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import BrandLogo from './BrandLogo.svelte';
	import {
		PUBLIC_FOOTER_NAV,
		PUBLIC_LEGAL_LINKS,
		PUBLIC_ACCOUNT_LINKS,
		normalizePublicPath,
		resolvePublicHref
	} from '../navigation/public.js';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Shield01Icon, GithubIcon } from '@hugeicons/core-free-icons';

	interface Props {
		currentPath?: string;
	}

	let { currentPath: propCurrentPath }: Props = $props();

	const currentPath = $derived(
		normalizePublicPath(
			propCurrentPath ?? (typeof page !== 'undefined' && page?.url ? page.url.pathname : '/')
		)
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -->

<footer
	class="border-t border-fog bg-fog/30 py-12 text-charcoal dark:border-dark-border dark:bg-dark-surface/60 dark:text-pebble"
>
	<div class="mx-auto max-w-6xl px-4 sm:px-6">
		<div class="grid grid-cols-1 gap-8 md:grid-cols-12">
			<!-- Brand Column -->
			<div class="space-y-4 md:col-span-5">
				<BrandLogo href="/" size="md" alt="Takerin" />
				<p class="text-sm text-slate dark:text-pebble">
					Takerin gajimu, tenangin bulanmu. Aplikasi web gratis untuk membagi pemasukan bulanan ke
					dalam jatah kategori berbasis persentase dan mencatat pengeluaran harian.
				</p>
				<div class="flex items-center gap-3 text-xs text-slate dark:text-pebble">
					<HugeiconsIcon
						icon={Shield01Icon}
						size={16}
						aria-hidden="true"
						class="text-spruce dark:text-lime-voltage"
					/>
					<span>Privasi terjaga · 100% gratis tanpa iklan</span>
				</div>
			</div>

			<!-- Navigation, Legal & Account Columns (consistent across all public routes) -->
			<div class="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
				<div>
					<h3 class="text-xs font-semibold tracking-wider text-obsidian uppercase dark:text-paper">
						Navigasi
					</h3>
					<ul class="mt-3 space-y-2 text-sm">
						{#each PUBLIC_FOOTER_NAV as link (link.id)}
							<li>
								<a
									href={resolvePublicHref(link, currentPath)}
									class="hover:text-forest-ink dark:hover:text-lime-voltage"
								>
									{link.label}
								</a>
							</li>
						{/each}
					</ul>
				</div>

				<div>
					<h3 class="text-xs font-semibold tracking-wider text-obsidian uppercase dark:text-paper">
						Legal & Privasi
					</h3>
					<ul class="mt-3 space-y-2 text-sm">
						{#each PUBLIC_LEGAL_LINKS as link (link.id)}
							<li>
								<a
									href={resolve(link.route)}
									class="hover:text-forest-ink dark:hover:text-lime-voltage"
								>
									{link.label}
								</a>
							</li>
						{/each}
					</ul>
				</div>

				<div>
					<h3 class="text-xs font-semibold tracking-wider text-obsidian uppercase dark:text-paper">
						Akun & Komunitas
					</h3>
					<ul class="mt-3 space-y-2 text-sm">
						{#each PUBLIC_ACCOUNT_LINKS as link (link.id)}
							<li>
								<a
									href={resolve(link.route)}
									class="hover:text-forest-ink dark:hover:text-lime-voltage"
								>
									{link.label}
								</a>
							</li>
						{/each}
						<li>
							<a
								href="https://github.com/HOSEKI7/takerin"
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1.5 hover:text-forest-ink dark:hover:text-lime-voltage"
							>
								<HugeiconsIcon icon={GithubIcon} size={16} aria-hidden="true" />
								<span>GitHub</span>
							</a>
						</li>
					</ul>
				</div>
			</div>
		</div>

		<div
			class="mt-12 flex flex-col items-center justify-between gap-4 border-t border-fog pt-8 text-xs text-slate sm:flex-row dark:border-dark-border dark:text-pebble"
		>
			<p>© 2026 Takerin. Setiap rupiah punya jatah.</p>
			<p>Dibuat untuk pengelolaan keuangan pribadi yang lebih tenang.</p>
		</div>
	</div>
</footer>
