<script lang="ts">
	import { resolve } from '$app/paths';
	import PublicNavbar from '#lib/components/PublicNavbar.svelte';
	import PublicFooter from '#lib/components/PublicFooter.svelte';

	const termsSchema = {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'WebPage',
				url: 'https://takerin.my.id/terms',
				name: 'Syarat & Ketentuan Penggunaan Layanan | Takerin',
				description:
					'Ketentuan resmi penggunaan aplikasi web gratis Takerin untuk pencatatan pengeluaran dan perencanaan anggaran pribadi berbasis persentase.',
				inLanguage: 'id'
			},
			{
				'@type': 'BreadcrumbList',
				itemListElement: [
					{
						'@type': 'ListItem',
						position: 1,
						name: 'Beranda',
						item: 'https://takerin.my.id/'
					},
					{
						'@type': 'ListItem',
						position: 2,
						name: 'Syarat & Ketentuan',
						item: 'https://takerin.my.id/terms'
					}
				]
			}
		]
	};

	const jsonLdTerms =
		`<script type="application/ld+json">${JSON.stringify(termsSchema)}` + '</' + 'script>';
</script>

<svelte:head>
	<title>Syarat &amp; Ketentuan Penggunaan Layanan | Takerin</title>
	<meta
		name="description"
		content="Ketentuan resmi penggunaan aplikasi web gratis Takerin untuk pencatatan pengeluaran dan perencanaan anggaran pribadi berbasis persentase."
	/>
	<link rel="canonical" href="https://takerin.my.id/terms" />

	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://takerin.my.id/terms" />
	<meta property="og:title" content="Syarat &amp; Ketentuan Penggunaan Layanan | Takerin" />
	<meta
		property="og:description"
		content="Ketentuan resmi penggunaan aplikasi web gratis Takerin untuk pencatatan pengeluaran dan perencanaan anggaran pribadi."
	/>
	<meta property="og:image" content="https://takerin.my.id/brand/og-image.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:type" content="image/png" />

	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html jsonLdTerms}
</svelte:head>

<div
	class="min-h-screen bg-paper font-sans text-charcoal transition-colors dark:bg-dark-canvas dark:text-fog"
>
	<PublicNavbar currentPath="/terms" />

	<main class="py-12 sm:py-16">
		<article class="mx-auto max-w-3xl px-4 sm:px-6">
			<nav
				class="mb-8 flex items-center gap-2 text-xs text-slate dark:text-pebble"
				aria-label="Breadcrumb"
			>
				<a href={resolve('/')} class="hover:text-forest-ink dark:hover:text-lime-voltage">Beranda</a
				>
				<span>/</span>
				<span class="text-charcoal dark:text-fog">Syarat &amp; Ketentuan</span>
			</nav>

			<header class="border-b border-fog pb-8 dark:border-dark-border">
				<h1
					class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-4xl dark:text-paper"
				>
					Syarat &amp; Ketentuan Takerin
				</h1>
				<p class="mt-3 text-sm text-slate dark:text-pebble">Terakhir diperbarui: 8 Desember 2026</p>
			</header>

			<div class="mt-8 space-y-8 text-base leading-relaxed">
				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						1. Lingkup Layanan Gratis
					</h2>
					<p>
						Takerin adalah aplikasi web dan PWA gratis untuk membantu perencanaan anggaran berbasis
						persentase dan pencatatan pengeluaran pribadi. Seluruh fitur inti disediakan tanpa biaya
						langganan dan tanpa iklan.
					</p>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						2. Bukan Nasihat Keuangan Profesional
					</h2>
					<p>
						Seluruh simulasi takaran, Ringkasan Bulanan, maupun konten edukasi di blog dan
						kalkulator Takerin bersifat informatif sebagai alat bantu pengelolaan pribadi. Takerin
						bukan lembaga keuangan, penasihat investasi berizin, ataupun perencana pajak. Keputusan
						finansial sepenuhnya berada di tangan Anda.
					</p>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						3. Akun &amp; Tanggung Jawab Pengguna
					</h2>
					<ul class="list-disc space-y-2 pl-6">
						<li>
							Anda bertanggung jawab menjaga kerahasiaan kata sandi dan kode OTP yang dikirim ke
							email Anda.
						</li>
						<li>
							Anda dilarang menyalahgunakan layanan untuk aktivitas otomatis berlebihan yang
							mengganggu ketersediaan sistem bagi pengguna lain.
						</li>
						<li>
							Anda berhak mengekspor data atau menghapus akun secara permanen kapan saja melalui
							halaman Pengaturan.
						</li>
					</ul>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						4. Lisensi Sumber Terbuka &amp; Perubahan Ketentuan
					</h2>
					<p>
						Kode sumber aplikasi Takerin dirilis di bawah lisensi MIT di
						<a
							href="https://github.com/HOSEKI7/takerin"
							target="_blank"
							rel="noopener noreferrer"
							class="font-semibold text-forest-ink underline dark:text-lime-voltage"
						>
							GitHub HOSEKI7/takerin
						</a>. Ketentuan ini dapat diperbarui sewaktu-waktu seiring pengembangan fitur baru, dan
						informasi privasi lebih rinci tersedia di halaman
						<a
							href={resolve('/privacy')}
							class="font-semibold text-forest-ink underline dark:text-lime-voltage"
						>
							Kebijakan Privasi
						</a>.
					</p>
				</section>
			</div>
		</article>
	</main>

	<PublicFooter currentPath="/terms" />
</div>
