<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import PublicNavbar from '#lib/components/PublicNavbar.svelte';
	import PublicFooter from '#lib/components/PublicFooter.svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		SparklesIcon,
		Shield01Icon,
		ArrowRight01Icon,
		GithubIcon,
		CheckmarkCircle02Icon
	} from '@hugeicons/core-free-icons';

	const aboutSchema = {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'AboutPage',
				'@id': 'https://takerin.my.id/tentang#webpage',
				url: 'https://takerin.my.id/tentang',
				name: 'Tentang Takerin — Filosofi & Aplikasi Pembagi Gaji Gratis',
				description:
					'Kenali filosofi Sistem Takaran Takerin, arti nama, pengembang open-source, dan komitmen aplikasi pengatur keuangan gratis tanpa iklan.',
				inLanguage: 'id',
				isPartOf: { '@id': 'https://takerin.my.id/#website' },
				about: { '@id': 'https://takerin.my.id/#organization' }
			},
			{
				'@type': 'Organization',
				'@id': 'https://takerin.my.id/#organization',
				name: 'Takerin',
				url: 'https://takerin.my.id',
				logo: {
					'@type': 'ImageObject',
					url: 'https://takerin.my.id/brand/takerin-logo.webp'
				},
				founder: {
					'@type': 'Person',
					name: 'Farid Zahran',
					alternateName: 'HOSEKI7',
					url: 'https://github.com/HOSEKI7'
				},
				sameAs: ['https://github.com/HOSEKI7/takerin']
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
						name: 'Tentang Takerin',
						item: 'https://takerin.my.id/tentang'
					}
				]
			}
		]
	};

	const jsonLdAbout =
		`<script type="application/ld+json">${JSON.stringify(aboutSchema)}` + '</' + 'script>';

	const pillars = [
		{
			title: 'Pembagian di Awal Periode Bulan',
			desc: 'Setiap Pemasukan Bulanan dibagi ke dalam Kategori berbasis persentase sejak Tanggal Gajian, dengan total alokasi wajib pas 100%.'
		},
		{
			title: 'Tanpa Menghakimi Pilihanmu',
			desc: 'Pengeluaran yang melampaui batas tetap dicatat. Takerin hanya memberi pengingat ramah agar kamu sadar batas Saldo Kategori.'
		},
		{
			title: 'Gratis Selamanya & Sumber Terbuka',
			desc: 'Tidak ada biaya langganan, iklan, atau fitur terkunci. Kode sumber Takerin terbuka di GitHub di bawah lisensi MIT.'
		},
		{
			title: 'Privasi Finansial Tanpa Akses Bank',
			desc: 'Takerin tidak meminta PIN, kata sandi m-Banking, atau menghubungkan rekening bank pihak ketiga. Semua data dikontrol penuh olehmu.'
		}
	];
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -->

<svelte:head>
	<title>Tentang Takerin — Filosofi &amp; Aplikasi Pembagi Gaji Gratis</title>
	<meta
		name="description"
		content="Kenali filosofi Sistem Takaran Takerin, arti nama, pengembang open-source, dan komitmen aplikasi pengatur keuangan gratis tanpa iklan."
	/>
	<link rel="canonical" href="https://takerin.my.id/tentang" />

	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://takerin.my.id/tentang" />
	<meta
		property="og:title"
		content="Tentang Takerin — Filosofi &amp; Aplikasi Pembagi Gaji Gratis"
	/>
	<meta
		property="og:description"
		content="Kenali filosofi Sistem Takaran Takerin, arti nama, dan komitmen aplikasi keuangan gratis tanpa iklan."
	/>
	<meta property="og:image" content="https://takerin.my.id/brand/og-image.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:site_name" content="Takerin" />

	<meta name="twitter:card" content="summary_large_image" />
	<meta
		name="twitter:title"
		content="Tentang Takerin — Filosofi &amp; Aplikasi Pembagi Gaji Gratis"
	/>
	<meta
		name="twitter:description"
		content="Kenali filosofi Sistem Takaran Takerin, arti nama, dan komitmen aplikasi keuangan gratis tanpa iklan."
	/>
	<meta name="twitter:image" content="https://takerin.my.id/brand/og-image.png" />

	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html jsonLdAbout}
</svelte:head>

<div
	class="min-h-screen bg-paper font-sans text-charcoal transition-colors dark:bg-dark-canvas dark:text-fog"
>
	<PublicNavbar currentPath="/tentang" />

	<main class="py-12 sm:py-16">
		<div class="mx-auto max-w-4xl px-4 sm:px-6">
			<!-- Breadcrumb -->
			<nav
				class="mb-8 flex items-center gap-2 text-xs text-slate dark:text-pebble"
				aria-label="Breadcrumb"
			>
				<a href={resolve('/')} class="hover:text-forest-ink dark:hover:text-lime-voltage">Beranda</a
				>
				<span>/</span>
				<span class="text-charcoal dark:text-fog">Tentang Takerin</span>
			</nav>

			<!-- Header -->
			<header class="space-y-4 border-b border-fog pb-10 dark:border-dark-border">
				<Badge variant="lime">
					<HugeiconsIcon icon={SparklesIcon} size={14} />
					<span>Tentang Takerin</span>
				</Badge>
				<h1
					class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-5xl dark:text-paper"
				>
					Takerin: Aplikasi Pembagi Gaji Berbasis Takaran Persentase
				</h1>
				<p class="max-w-2xl text-base leading-relaxed text-slate sm:text-lg dark:text-pebble">
					<strong>Takerin</strong> adalah aplikasi web dan Progressive Web App (PWA) gratis yang membantu
					pekerja, mahasiswa, dan anak kos menakar Pemasukan Bulanan ke dalam Kategori yang jelas sejak
					hari pertama gajian.
				</p>
			</header>

			<!-- Arti Nama & Filosofi -->
			<section class="mt-10 space-y-6">
				<h2 class="font-display text-2xl font-extrabold text-obsidian dark:text-paper">
					Mengapa Dinamakan &ldquo;Takerin&rdquo;?
				</h2>
				<div
					class="rounded-2xl border border-fog bg-linen-mist/30 p-6 dark:border-dark-border dark:bg-dark-surface"
				>
					<p class="text-base leading-relaxed text-charcoal dark:text-fog">
						Kata <strong>Takerin</strong> berasal dari kata dasar <em>&ldquo;takar&rdquo;</em>
						(mengukur porsi agar pas) ditambah akhiran santai <em>&ldquo;-in&rdquo;</em> yang
						berarti
						<strong>&ldquo;tolong takarkan&rdquo;</strong>. Seperti menakar beras atau bumbu masakan
						agar tidak berlebihan dan tidak kurang, Takerin hadir sebagai teman digital yang
						membantu menakar uangmu ke dalam porsi yang tenang dan terukur.
					</p>
				</div>
				<p class="text-base leading-relaxed text-charcoal dark:text-fog">
					Banyak aplikasi pencatat pengeluaran hanya bekerja secara reaktif: mencatat setelah uang
					habis. Takerin membalik cara itu melalui <strong>budgeting proaktif</strong>. Begitu dana
					masuk pada Tanggal Gajian, seluruh Sumber Pemasukan dijumlahkan menjadi Pemasukan Bulanan
					lalu dialokasikan ke Kategori seperti kebutuhan pokok, Kategori Tabungan, transportasi,
					hingga hiburan dengan total tepat 100%.
				</p>
			</section>

			<!-- 4 Pilar Utama -->
			<section class="mt-12">
				<h2 class="font-display text-2xl font-extrabold text-obsidian dark:text-paper">
					Prinsip Kerja Takerin
				</h2>
				<div class="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
					{#each pillars as pillar (pillar.title)}
						<div
							class="rounded-2xl border border-fog bg-paper p-6 dark:border-dark-border dark:bg-dark-card"
						>
							<div class="flex items-center gap-2.5 text-spruce dark:text-lime-voltage">
								<HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} />
								<h3 class="font-display text-lg font-bold text-forest-ink dark:text-paper">
									{pillar.title}
								</h3>
							</div>
							<p class="mt-2.5 text-sm leading-relaxed text-charcoal dark:text-fog">
								{pillar.desc}
							</p>
						</div>
					{/each}
				</div>
			</section>

			<!-- Pengembang & Transparansi -->
			<section class="mt-12 space-y-5">
				<h2 class="font-display text-2xl font-extrabold text-obsidian dark:text-paper">
					Pengembang, Keamanan &amp; Keterbukaan Kode
				</h2>
				<p class="text-base leading-relaxed text-charcoal dark:text-fog">
					Takerin dikembangkan dan dipelihara secara independen oleh <strong>Farid Zahran</strong>
					(<a
						href="https://github.com/HOSEKI7/takerin"
						target="_blank"
						rel="noopener noreferrer"
						class="font-semibold text-forest-ink underline dark:text-lime-voltage"
						>HOSEKI7 di GitHub</a
					>) menggunakan infrastruktur modern <strong>SvelteKit</strong>,
					<strong>Cloudflare Pages</strong>, dan <strong>Cloudflare D1</strong>.
				</p>
				<div
					class="flex flex-col gap-4 rounded-2xl border border-fog bg-fog/30 p-6 sm:flex-row sm:items-center sm:justify-between dark:border-dark-border dark:bg-dark-surface"
				>
					<div class="flex items-start gap-3">
						<HugeiconsIcon
							icon={Shield01Icon}
							size={22}
							class="mt-0.5 shrink-0 text-spruce dark:text-lime-voltage"
						/>
						<div class="text-sm leading-relaxed">
							<p class="font-bold text-obsidian dark:text-paper">Komitmen Layanan</p>
							<p class="mt-1 text-slate dark:text-pebble">
								Takerin tidak menjual data pengguna, tidak menampilkan iklan, dan menyediakan ekspor
								laporan CSV/PDF serta fitur Hapus Akun permanen kapan pun.
							</p>
						</div>
					</div>
					<a
						href="https://github.com/HOSEKI7/takerin"
						target="_blank"
						rel="noopener noreferrer"
						class="shrink-0"
					>
						<Button variant="secondary" size="sm">
							<HugeiconsIcon icon={GithubIcon} size={16} />
							<span>Lihat Repositori</span>
						</Button>
					</a>
				</div>
			</section>

			<!-- CTA -->
			<section
				class="mt-14 rounded-3xl bg-forest-ink px-6 py-10 text-center text-paper sm:px-10 dark:border dark:border-dark-border dark:bg-dark-surface"
			>
				<h2 class="font-display text-2xl font-extrabold sm:text-3xl">
					Coba Simulasi Takaran Gaji Sekarang
				</h2>
				<p class="mx-auto mt-3 max-w-xl text-sm text-linen-mist sm:text-base dark:text-fog">
					Hitung porsi gajimu secara langsung lewat kalkulator publik atau buat akun gratis untuk
					mencatat pengeluaran harian.
				</p>
				<div class="mt-6 flex flex-wrap justify-center gap-3">
					<a href={resolve('/kalkulator')}>
						<Button variant="primary" size="md">
							<span>Buka Kalkulator Gaji</span>
							<HugeiconsIcon icon={ArrowRight01Icon} size={18} />
						</Button>
					</a>
					<a href={resolve('/auth/register')}>
						<Button variant="secondary" size="md">Daftar Gratis</Button>
					</a>
				</div>
			</section>
		</div>
	</main>

	<PublicFooter currentPath="/tentang" />
</div>
