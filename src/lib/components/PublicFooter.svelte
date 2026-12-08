<script lang="ts">
	import { resolve } from '$app/paths';
	import BrandLogo from './BrandLogo.svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Shield01Icon, GithubIcon } from '@hugeicons/core-free-icons';

	interface Props {
		currentPath?: string;
	}

	let { currentPath = '/' }: Props = $props();

	const isLanding = $derived(currentPath === '/');

	const navLinks = $derived(
		isLanding
			? [
					{ label: 'Masalah', href: '#masalah' },
					{ label: 'Fitur', href: '#fitur' },
					{ label: 'Cara Kerja', href: '#cara-kerja' },
					{ label: 'Kalkulator Gaji', href: resolve('/kalkulator') },
					{ label: 'Blog', href: resolve('/blog') },
					{ label: 'Tentang Takerin', href: resolve('/tentang') }
				]
			: [
					{ label: 'Beranda', href: resolve('/') },
					{ label: 'Kalkulator Gaji', href: resolve('/kalkulator') },
					{ label: 'Blog', href: resolve('/blog') },
					{ label: 'Tentang Takerin', href: resolve('/tentang') },
					{ label: 'Masuk', href: resolve('/auth/login') },
					{ label: 'Daftar Gratis', href: resolve('/auth/register') }
				]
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
					<HugeiconsIcon icon={Shield01Icon} size={16} class="text-spruce dark:text-lime-voltage" />
					<span>Privasi terjaga · 100% gratis tanpa iklan</span>
				</div>
			</div>

			<!-- Navigation & Legal Columns -->
			<div class="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
				<div>
					<h3 class="text-xs font-semibold tracking-wider text-obsidian uppercase dark:text-paper">
						Navigasi
					</h3>
					<ul class="mt-3 space-y-2 text-sm">
						{#each navLinks as link (link.href)}
							<li>
								<a href={link.href} class="hover:text-forest-ink dark:hover:text-lime-voltage">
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
						<li>
							<a
								href={resolve('/privacy')}
								class="hover:text-forest-ink dark:hover:text-lime-voltage"
							>
								Kebijakan Privasi
							</a>
						</li>
						<li>
							<a
								href={resolve('/terms')}
								class="hover:text-forest-ink dark:hover:text-lime-voltage"
							>
								Syarat & Ketentuan
							</a>
						</li>
					</ul>
				</div>

				<div>
					<h3 class="text-xs font-semibold tracking-wider text-obsidian uppercase dark:text-paper">
						Komunitas
					</h3>
					<ul class="mt-3 space-y-2 text-sm">
						<li>
							<a
								href="https://github.com/HOSEKI7/takerin"
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1.5 hover:text-forest-ink dark:hover:text-lime-voltage"
							>
								<HugeiconsIcon icon={GithubIcon} size={16} />
								<span>GitHub</span>
							</a>
						</li>
						<li>
							<a
								href={resolve('/tentang')}
								class="hover:text-forest-ink dark:hover:text-lime-voltage"
							>
								Profil Pengembang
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
