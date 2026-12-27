<script lang="ts">
	import { browser } from '$app/env';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { t } from '#lib/i18n/index.js';
	import Button from '#lib/components/Button.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import SupportMascot from '#lib/components/SupportMascot.svelte';
	import PublicNavbar from '#lib/components/PublicNavbar.svelte';
	import PublicFooter from '#lib/components/PublicFooter.svelte';
	import type { PageData } from './$types';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		SparklesIcon,
		ArrowRight01Icon,
		ArrowDown01Icon,
		CheckmarkCircle02Icon,
		Cancel01Icon,
		Wallet02Icon,
		PiggyBankIcon,
		AlertCircleIcon,
		BookOpen01Icon,
		Clock01Icon
	} from '@hugeicons/core-free-icons';

	let { data }: { data: PageData } = $props();

	let showDeletedBanner = $state(true);
	const isAccountDeleted = $derived(
		browser && page.url.searchParams.get('deleted') === 'true' && showDeletedBanner
	);

	const entityGraphSchema = {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Organization',
				'@id': 'https://takerin.my.id/#organization',
				name: 'Takerin',
				alternateName: ['Takerin App', 'Aplikasi Takerin', 'Takerin Finansial'],
				url: 'https://takerin.my.id',
				sameAs: ['https://github.com/HOSEKI7/takerin'],
				logo: {
					'@type': 'ImageObject',
					url: 'https://takerin.my.id/brand/takerin-logo.webp',
					width: 1024,
					height: 1024
				},
				founder: {
					'@type': 'Person',
					name: 'Farid Zahran',
					alternateName: 'HOSEKI7',
					url: 'https://github.com/HOSEKI7'
				}
			},
			{
				'@type': 'WebSite',
				'@id': 'https://takerin.my.id/#website',
				name: 'Takerin',
				alternateName: ['Takerin App', 'Aplikasi Takerin', 'Takerin Finansial'],
				url: 'https://takerin.my.id',
				description:
					'Aplikasi web gratis untuk membagi gaji bulanan ke dalam takaran jatah per kategori dan mencatat pengeluaran harian.',
				inLanguage: 'id',
				publisher: { '@id': 'https://takerin.my.id/#organization' }
			},
			{
				'@type': 'SoftwareApplication',
				'@id': 'https://takerin.my.id/#webapp',
				name: 'Takerin',
				alternateName: ['Takerin App', 'Aplikasi Takerin', 'Takerin Finansial'],
				applicationCategory: 'FinanceApplication',
				applicationSubCategory: 'Budgeting & Expense Tracking',
				operatingSystem: 'Web, Android, iOS',
				offers: {
					'@type': 'Offer',
					price: '0',
					priceCurrency: 'IDR'
				},
				screenshot: 'https://takerin.my.id/brand/og-image.png',
				description:
					'Aplikasi web gratis untuk membagi gaji bulanan ke dalam takaran jatah per kategori dan mencatat pengeluaran harian.',
				url: 'https://takerin.my.id',
				sameAs: ['https://github.com/HOSEKI7/takerin'],
				inLanguage: 'id',
				author: { '@id': 'https://takerin.my.id/#organization' },
				publisher: { '@id': 'https://takerin.my.id/#organization' }
			}
		]
	};

	const problemComparisons = [
		{
			before: 'Mencatat pengeluaran setelah uang habis, tanpa rencana awal.',
			after: 'Gaji langsung dibagi ke persentase kategori di awal bulan.'
		},
		{
			before: 'Satu kategori pengeluaran menyedot jatah tabungan tanpa disadari.',
			after: 'Batas jatah per kategori jelas, menjaga total tetap seimbang 100%.'
		},
		{
			before: 'Aplikasi pencatat lain rumit, berbayar langganan, dan penuh iklan.',
			after: 'Tampilan bersih, ringan, cepat, dan 100% gratis selamanya.'
		},
		{
			before: 'Rasa waswas dan rasa bersalah setiap kali membuka dompet.',
			after: 'Belanja dengan tenang tanpa rasa bersalah selama dalam takaran.'
		}
	];

	const steps = [
		{
			number: 1,
			title: 'Set Pemasukan',
			desc: 'Masukkan semua Sumber Pemasukan (gaji, freelance, atau usaha) hingga membentuk Pemasukan Bulanan pada Tanggal Gajianmu.'
		},
		{
			number: 2,
			title: 'Atur Kategori',
			desc: 'Alokasikan Pemasukan Bulanan ke dalam berbagai Kategori (makan, Kategori Tabungan, tempat tinggal, transportasi) dengan total pas 100%.'
		},
		{
			number: 3,
			title: 'Catat Pengeluaran',
			desc: 'Catat Pengeluaran harianmu dalam hitungan detik dan pantau Saldo Kategori tetap aman sepanjang Periode Bulan.'
		}
	];

	const faqItems = [
		{
			q: 'Mengapa dinamakan Takerin?',
			a: 'Berasal dari kata "takar" (menakar porsi) ditambah akhiran "-in" ("tolong takarkan"). Seperti menakar beras atau bumbu dapur agar pas, Takerin hadir untuk membantu menakar uangmu ke dalam jatah yang jelas dan proporsional.'
		},
		{
			q: 'Apa bedanya Takerin dengan aplikasi pencatat keuangan lain?',
			a: 'Banyak aplikasi keuangan hanya mencatat pengeluaran setelah terjadi, ketika uang sudah habis. Takerin mengajakmu merencanakan jatah gaji di awal bulan berbasis persentase, sehingga setiap rupiah punya alokasi sebelum dibelanjakan.'
		},
		{
			q: 'Apakah pengeluaran boleh melebihi jatah yang ditentukan?',
			a: 'Boleh. Takerin tidak pernah memblokir atau menghakimi pengeluaranmu. Kamu tetap bisa mencatat pengeluaran, dan Takerin akan mengingatkan dengan ramah bahwa batas takaran kategori tersebut telah terlampaui.'
		},
		{
			q: 'Bagaimana jika ingin menambah atau mengubah kategori di tengah bulan?',
			a: 'Kamu bebas mengubah nama dan persentase kapan pun. Jika menambah Kategori baru, persentase Kategori lain disesuaikan agar total selalu 100%. Bila Kategori dihapus di tengah Periode Bulan, Kategori tersebut berstatus Dibekukan (Frozen) sehingga saldo terpakai tetap tercatat aman hingga Periode Bulan berakhir.'
		},
		{
			q: 'Apakah Takerin benar-benar gratis dan aman?',
			a: 'Ya, Takerin 100% gratis digunakan. Keamanan data menjadi prioritas kami dengan koneksi HTTPS terenkripsi, autentikasi aman, dan opsi verifikasi dua langkah (OTP) via email untuk melindungi privasi finansialmu.'
		},
		{
			q: 'Bagaimana cara mulai atur pengeluaran dan catat keuangan dengan Takerin?',
			a: 'Cukup buat akun gratis, atur Tanggal Gajian dan Sumber Pemasukanmu saat Onboarding, pilih Template Kategori sesuai prioritas hidupmu, lalu catat Pengeluaran harian lewat ponsel atau laptop.'
		}
	];

	const faqPageSchema = {
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: faqItems.map((item) => ({
			'@type': 'Question',
			name: item.q,
			acceptedAnswer: {
				'@type': 'Answer',
				text: item.a
			}
		}))
	};

	const jsonLdEntityGraph =
		`<script type="application/ld+json">${JSON.stringify(entityGraphSchema)}` + '</' + 'script>';

	const jsonLdFaq =
		`<script type="application/ld+json">${JSON.stringify(faqPageSchema)}` + '</' + 'script>';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -->

<svelte:head>
	<title>Takerin — Aplikasi Pembagi Gaji & Atur Keuangan Gratis</title>
	<meta
		name="description"
		content="Aplikasi web gratis untuk membagi gaji bulanan ke dalam takaran jatah per kategori dan mencatat pengeluaran harian. Atur gaji dan keuanganmu dengan tenang."
	/>
	<meta
		name="keywords"
		content="atur pengeluaran, catat keuangan, atur gaji, aplikasi keuangan gratis, pengelolaan keuangan, budgeting indonesia, takerin"
	/>
	<link rel="canonical" href="https://takerin.my.id/" />

	<!-- Open Graph / Facebook -->
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://takerin.my.id/" />
	<meta property="og:title" content="Takerin - Takerin Gajimu, Tenangin Bulanmu" />
	<meta
		property="og:description"
		content="Aplikasi web gratis untuk membagi gaji bulanan ke dalam jatah per kategori dan mencatat pengeluaran harian. Atur pengeluaran, catat keuangan, atur gaji."
	/>
	<meta property="og:image" content="https://takerin.my.id/brand/og-image.png" />
	<meta property="og:image:secure_url" content="https://takerin.my.id/brand/og-image.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:alt" content="Takerin - Aplikasi Pengatur Keuangan dan Pengeluaran" />
	<meta property="og:locale" content="id_ID" />
	<meta property="og:site_name" content="Takerin" />

	<!-- Twitter Cards -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:url" content="https://takerin.my.id/" />
	<meta name="twitter:title" content="Takerin - Takerin Gajimu, Tenangin Bulanmu" />
	<meta
		name="twitter:description"
		content="Aplikasi web gratis untuk membagi gaji bulanan ke dalam jatah per kategori dan mencatat pengeluaran harian."
	/>
	<meta name="twitter:image" content="https://takerin.my.id/brand/og-image.png" />
	<meta name="twitter:image:alt" content="Takerin - Takerin Gajimu, Tenangin Bulanmu" />

	<!-- JSON-LD Structured Data -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html jsonLdEntityGraph}
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html jsonLdFaq}
</svelte:head>

<div
	class="min-h-screen bg-paper font-sans text-obsidian transition-colors dark:bg-dark-canvas dark:text-paper"
>
	<!-- Navigation Bar -->
	<PublicNavbar />

	<!-- Account Deletion Feedback Banner -->
	{#if isAccountDeleted}
		<aside role="status" aria-live="polite" class="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
			<div
				class="flex items-center justify-between gap-3 rounded-xl border border-lime-500/30 bg-lime-50 p-4 text-sm font-medium text-forest-ink shadow-sm dark:border-lime-500/20 dark:bg-lime-950/40 dark:text-lime-300"
			>
				<div class="flex items-center gap-3">
					<HugeiconsIcon
						icon={CheckmarkCircle02Icon}
						size={20}
						class="shrink-0 text-lime-600 dark:text-lime-400"
					/>
					<p>{t('settings.accountDeletedSuccess')}</p>
				</div>
				<button
					type="button"
					aria-label={t('common.close')}
					onclick={() => (showDeletedBanner = false)}
					class="cursor-pointer rounded-lg p-1 text-slate transition hover:bg-lime-200/50 hover:text-charcoal dark:text-stone-300 dark:hover:bg-lime-900/50 dark:hover:text-paper"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={18} />
				</button>
			</div>
		</aside>
	{/if}

	<main>
		<!-- Section 1: Hero Section -->
		<section class="relative overflow-hidden pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
			<div class="mx-auto max-w-6xl px-4 sm:px-6">
				<div class="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-8">
					<!-- Hero Text Stack (Strictly 4 text elements) -->
					<div class="space-y-6 lg:col-span-7">
						<!-- Element 1: Eyebrow badge -->
						<div class="inline-flex items-center gap-2">
							<Badge variant="lime">
								<HugeiconsIcon icon={SparklesIcon} size={14} />
								<span>Aplikasi Anggaran Pribadi 100% Gratis</span>
							</Badge>
						</div>

						<!-- Element 2: Headline -->
						<h1
							class="font-display text-4xl font-extrabold tracking-tight text-forest-ink sm:text-5xl lg:text-6xl lg:leading-[1.08] dark:text-paper"
						>
							Takerin gajimu, tenangin bulanmu.
						</h1>

						<!-- Element 3: Subtext -->
						<p class="max-w-xl text-lg text-charcoal sm:text-xl dark:text-fog">
							<strong>Takerin</strong> adalah aplikasi web gratis untuk membagi gaji ke jatah kategori
							berbasis persentase, mencatat pengeluaran harian, dan menjaga saldo tetap aman hingga akhir
							bulan.
						</p>

						<!-- Element 4: CTAs -->
						<div class="flex flex-wrap items-center gap-3 pt-2">
							<a href={resolve('/auth/register')}>
								<Button variant="primary" size="lg" class="w-full sm:w-auto">
									<span>Mulai Gratis</span>
									<HugeiconsIcon icon={ArrowRight01Icon} size={18} />
								</Button>
							</a>
							<a href={resolve('/kalkulator')}>
								<Button variant="secondary" size="lg" class="w-full sm:w-auto">
									Coba Kalkulator Gaji
								</Button>
							</a>
						</div>
					</div>

					<!-- Hero Visual Preview: Budgeting Simulation Card -->
					<div class="lg:col-span-5">
						<div
							class="relative rounded-2xl border border-fog bg-fog/30 p-5 sm:p-6 dark:border-dark-border dark:bg-dark-surface"
						>
							<!-- Header of Preview Card -->
							<div
								class="mb-4 flex items-center justify-between border-b border-fog pb-4 dark:border-dark-border"
							>
								<div>
									<div class="text-xs font-medium text-slate dark:text-pebble">Total Pemasukan</div>
									<div
										class="font-display text-2xl font-extrabold text-forest-ink dark:text-lime-voltage"
									>
										Rp 5.000.000
									</div>
								</div>
								<span
									class="inline-flex items-center rounded-full bg-forest-ink px-3 py-1 text-xs font-semibold text-paper dark:bg-lime-voltage dark:text-forest-ink"
								>
									Alokasi 100%
								</span>
							</div>

							<!-- Category Progress Visuals -->
							<div class="space-y-4">
								<div
									class="rounded-xl border border-fog bg-paper p-3 dark:border-dark-border dark:bg-dark-card"
								>
									<div class="flex items-center justify-between text-xs">
										<span class="font-semibold text-forest-ink dark:text-paper"
											>Makan & Minum (30%)</span
										>
										<span class="font-medium text-slate dark:text-pebble">Sisa Rp 650.000</span>
									</div>
									<div
										class="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-fog dark:bg-dark-border"
									>
										<div
											class="h-full rounded-full bg-forest-ink transition-all dark:bg-lime-voltage"
											style="width: 57%;"
										></div>
									</div>
									<div class="mt-1 flex justify-between text-[11px] text-slate dark:text-pebble">
										<span>Terpakai Rp 850.000</span>
										<span>Jatah Rp 1.500.000</span>
									</div>
								</div>

								<div
									class="rounded-xl border border-fog bg-paper p-3 dark:border-dark-border dark:bg-dark-card"
								>
									<div class="flex items-center justify-between text-xs">
										<span class="font-semibold text-forest-ink dark:text-paper"
											>Tabungan & Investasi (35%)</span
										>
										<span class="font-medium text-spruce dark:text-lime-voltage">Aman (100%)</span>
									</div>
									<div
										class="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-fog dark:bg-dark-border"
									>
										<div
											class="h-full rounded-full bg-spruce transition-all dark:bg-lime-voltage"
											style="width: 100%;"
										></div>
									</div>
									<div class="mt-1 flex justify-between text-[11px] text-slate dark:text-pebble">
										<span>Tersimpan utuh</span>
										<span>Jatah Rp 1.750.000</span>
									</div>
								</div>

								<div
									class="rounded-xl border border-fog bg-paper p-3 dark:border-dark-border dark:bg-dark-card"
								>
									<div class="flex items-center justify-between text-xs">
										<span class="font-semibold text-forest-ink dark:text-paper"
											>Transportasi (20%)</span
										>
										<span class="font-medium text-slate dark:text-pebble">Sisa Rp 680.000</span>
									</div>
									<div
										class="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-fog dark:bg-dark-border"
									>
										<div
											class="h-full rounded-full bg-forest-ink transition-all dark:bg-lime-voltage"
											style="width: 32%;"
										></div>
									</div>
									<div class="mt-1 flex justify-between text-[11px] text-slate dark:text-pebble">
										<span>Terpakai Rp 320.000</span>
										<span>Jatah Rp 1.000.000</span>
									</div>
								</div>
							</div>

							<!-- Friendly Reminder Toast -->
							<div
								class="mt-4 flex items-center gap-3 rounded-xl border border-linen-mist bg-linen-mist/60 px-3.5 py-2.5 text-xs text-forest-ink dark:border-lime-voltage/30 dark:bg-lime-voltage/10 dark:text-lime-voltage"
							>
								<HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} class="shrink-0" />
								<span><strong>Tercatat:</strong> Sisa jatah Makan & Minum aman di Rp 650.000.</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>

		<!-- Section 2: Problem Statement (Hook Relatable - NO EYEBROW) -->
		<section
			id="masalah"
			tabindex="-1"
			class="scroll-mt-16 border-t border-fog bg-fog/30 py-16 outline-none sm:py-20 dark:border-dark-border dark:bg-dark-surface/50"
		>
			<div class="mx-auto max-w-5xl px-4 sm:px-6">
				<div class="text-center">
					<h2
						class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-4xl dark:text-paper"
					>
						Gaji habis sebelum akhir bulan?
					</h2>
					<p class="mx-auto mt-4 max-w-2xl text-base text-charcoal sm:text-lg dark:text-fog">
						Banyak yang rajin mencatat setelah uang terlanjur habis. Masalahnya bukan di berapa
						banyak gaji yang masuk, tetapi ketiadaan takaran yang jelas sejak hari pertama gajian.
					</p>
				</div>

				<!-- Before vs After Comparison Grid -->
				<div class="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
					<!-- Cara Lama -->
					<div
						class="rounded-2xl border border-alarm-red/20 bg-paper p-6 dark:border-alarm-red/30 dark:bg-dark-card"
					>
						<div class="flex items-center gap-3">
							<div
								class="flex h-10 w-10 items-center justify-center rounded-full bg-alarm-red/10 text-alarm-red"
							>
								<HugeiconsIcon icon={Cancel01Icon} size={20} />
							</div>
							<h3 class="font-display text-lg font-bold text-obsidian dark:text-paper">
								Cara Lama (Tanpa Takaran)
							</h3>
						</div>
						<ul class="mt-6 space-y-3.5 text-sm text-charcoal dark:text-fog">
							{#each problemComparisons as item (item.before)}
								<li class="flex items-start gap-2.5">
									<span class="mt-0.5 font-bold text-alarm-red">✕</span>
									<span>{item.before}</span>
								</li>
							{/each}
						</ul>
					</div>

					<!-- Dengan Takerin -->
					<div
						class="rounded-2xl border border-forest-ink/20 bg-paper p-6 dark:border-lime-voltage/30 dark:bg-dark-card"
					>
						<div class="flex items-center gap-3">
							<div
								class="flex h-10 w-10 items-center justify-center rounded-full bg-lime-voltage/30 text-forest-ink dark:bg-lime-voltage/20 dark:text-lime-voltage"
							>
								<HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} />
							</div>
							<h3 class="font-display text-lg font-bold text-forest-ink dark:text-lime-voltage">
								Dengan Takerin (Setiap Rupiah Punya Jatah)
							</h3>
						</div>
						<ul class="mt-6 space-y-3.5 text-sm text-charcoal dark:text-fog">
							{#each problemComparisons as item (item.after)}
								<li class="flex items-start gap-2.5">
									<span class="mt-0.5 font-bold text-spruce dark:text-lime-voltage">✓</span>
									<span>{item.after}</span>
								</li>
							{/each}
						</ul>
					</div>
				</div>
			</div>
		</section>

		<!-- Section 3: Features Showcase (3 Fitur Utama - NO EYEBROW) -->
		<section id="fitur" tabindex="-1" class="scroll-mt-16 py-16 outline-none sm:py-20 lg:py-24">
			<div class="mx-auto max-w-6xl px-4 sm:px-6">
				<div class="text-center">
					<h2
						class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-4xl dark:text-paper"
					>
						Fitur utama untuk atur pengeluaran harian
					</h2>
					<p class="mx-auto mt-4 max-w-2xl text-base text-charcoal sm:text-lg dark:text-fog">
						Tiga pilar sederhana yang membuat pengelolaan keuangan pribadi terasa ringan dan
						teratur.
					</p>
				</div>

				<div class="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
					<!-- Feature 1 -->
					<div
						class="flex flex-col justify-between rounded-2xl border border-fog bg-fog/20 p-6 transition-all hover:border-forest-ink/30 dark:border-dark-border dark:bg-dark-card"
					>
						<div>
							<div
								class="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-forest-ink text-lime-voltage"
							>
								<HugeiconsIcon icon={Wallet02Icon} size={24} />
							</div>
							<h3 class="mt-5 font-display text-xl font-bold text-forest-ink dark:text-paper">
								Bagi Jatah di Awal
							</h3>
							<p class="mt-2.5 text-sm leading-relaxed text-charcoal dark:text-fog">
								Tentukan alokasi gaji bulanan berbasis persentase. Sistem memastikan distribusi
								jatah selalu genap 100% tanpa ada sisa uang liar yang hilang.
							</p>
						</div>

						<div
							class="mt-6 rounded-xl border border-fog bg-paper p-3 text-xs dark:border-dark-border dark:bg-dark-surface"
						>
							<div class="flex justify-between font-medium">
								<span class="text-slate dark:text-pebble">Total Alokasi</span>
								<span class="font-bold text-forest-ink dark:text-lime-voltage">100% Pas</span>
							</div>
							<div class="mt-2 flex h-2 gap-1 overflow-hidden rounded-full">
								<div class="bg-forest-ink dark:bg-lime-voltage" style="width: 30%"></div>
								<div class="bg-spruce dark:bg-linen-mist" style="width: 35%"></div>
								<div class="bg-slate" style="width: 20%"></div>
								<div class="bg-pebble" style="width: 15%"></div>
							</div>
						</div>
					</div>

					<!-- Feature 2 -->
					<div
						class="flex flex-col justify-between rounded-2xl border border-fog bg-fog/20 p-6 transition-all hover:border-forest-ink/30 dark:border-dark-border dark:bg-dark-card"
					>
						<div>
							<div
								class="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-lime-voltage text-forest-ink"
							>
								<HugeiconsIcon icon={PiggyBankIcon} size={24} />
							</div>
							<h3 class="mt-5 font-display text-xl font-bold text-forest-ink dark:text-paper">
								Pencatatan Cepat & Sederhana
							</h3>
							<p class="mt-2.5 text-sm leading-relaxed text-charcoal dark:text-fog">
								Catat Pengeluaran cukup dengan nama, nominal, dan Kategori. Saldo Kategori langsung
								terhitung secara otomatis tanpa navigasi rumit.
							</p>
						</div>

						<div
							class="mt-6 rounded-xl border border-fog bg-paper p-3 text-xs dark:border-dark-border dark:bg-dark-surface"
						>
							<div class="flex items-center justify-between text-slate dark:text-pebble">
								<span>Kopi Siang</span>
								<span class="font-bold text-alarm-red">-Rp 25.000</span>
							</div>
							<div
								class="mt-1 flex items-center justify-between text-[11px] text-slate dark:text-pebble"
							>
								<span>Jatah Makan</span>
								<span class="font-medium text-forest-ink dark:text-lime-voltage"
									>Sisa Rp 625.000</span
								>
							</div>
						</div>
					</div>

					<!-- Feature 3 -->
					<div
						class="flex flex-col justify-between rounded-2xl border border-fog bg-fog/20 p-6 transition-all hover:border-forest-ink/30 dark:border-dark-border dark:bg-dark-card"
					>
						<div>
							<div
								class="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-spruce text-paper dark:bg-dark-muted dark:text-lime-voltage"
							>
								<HugeiconsIcon icon={AlertCircleIcon} size={24} />
							</div>
							<h3 class="mt-5 font-display text-xl font-bold text-forest-ink dark:text-paper">
								Pengingat Ramah
							</h3>
							<p class="mt-2.5 text-sm leading-relaxed text-charcoal dark:text-fog">
								Pengeluaran boleh melampaui batas takaran. Takerin mengingatkan dengan santai dan
								ramah, tanpa menghakimi atau membatasi pilihanmu.
							</p>
						</div>

						<div
							class="mt-6 rounded-xl border border-linen-mist bg-linen-mist/50 p-3 text-xs text-forest-ink dark:border-dark-border dark:bg-dark-surface dark:text-lime-voltage"
						>
							<div class="font-semibold">Pesan Ramah Takerin:</div>
							<div class="mt-1 text-[11px] text-charcoal dark:text-fog">
								"Jatah Hiburan sudah lewat Rp 35.000. Mau dicatat tetap?"
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>

		<!-- Section 4: How it Works (3 Langkah Simpel - WITH EYEBROW) -->
		<section
			id="cara-kerja"
			tabindex="-1"
			class="scroll-mt-16 border-t border-fog bg-fog/30 py-16 outline-none sm:py-20 lg:py-24 dark:border-dark-border dark:bg-dark-surface/50"
		>
			<div class="mx-auto max-w-6xl px-4 sm:px-6">
				<div class="text-center">
					<span
						class="inline-block rounded-full bg-linen-mist px-3 py-1 text-xs font-semibold tracking-wider text-forest-ink uppercase dark:bg-dark-card dark:text-lime-voltage"
					>
						Langkah Mudah
					</span>
					<h2
						class="mt-3 font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-4xl dark:text-paper"
					>
						Tiga langkah simpel menata uang
					</h2>
					<p class="mx-auto mt-4 max-w-2xl text-base text-charcoal sm:text-lg dark:text-fog">
						Tanpa spreadsheet yang rumit. Kamu hanya butuh 2 menit untuk menata gaji bulanan.
					</p>
				</div>

				<div class="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
					{#each steps as step (step.number)}
						<div
							class="relative rounded-2xl border border-fog bg-paper p-6 dark:border-dark-border dark:bg-dark-card"
						>
							<div
								class="flex h-10 w-10 items-center justify-center rounded-full bg-forest-ink font-display text-base font-bold text-lime-voltage"
							>
								{step.number}
							</div>
							<h3 class="mt-5 font-display text-xl font-bold text-forest-ink dark:text-paper">
								{step.title}
							</h3>
							<p class="mt-2 text-sm leading-relaxed text-charcoal dark:text-fog">
								{step.desc}
							</p>
						</div>
					{/each}
				</div>

				<!-- Direct Entity Definition & Public Calculator Hook -->
				<div
					class="mt-12 flex flex-col items-start justify-between gap-6 rounded-2xl border border-forest-ink/15 bg-paper p-6 sm:flex-row sm:items-center sm:p-8 dark:border-dark-border dark:bg-dark-card"
				>
					<div class="max-w-2xl space-y-2">
						<h3 class="font-display text-xl font-bold text-forest-ink dark:text-paper">
							Apa itu Takerin?
						</h3>
						<p class="text-sm leading-relaxed text-charcoal dark:text-fog">
							<strong>Takerin</strong> (berasal dari kata <em>&ldquo;takarkan&rdquo;</em>) adalah
							aplikasi pengatur keuangan pribadi &amp; PWA gratis tanpa iklan dan tanpa
							menghubungkan rekening bank. Cocok untuk karyawan bergaji tetap, pekerja UMR, anak
							kos, maupun freelancer yang ingin setiap rupiah punya jatah sejak Tanggal Gajian.
						</p>
					</div>
					<div class="flex shrink-0 flex-wrap gap-3">
						<a href={resolve('/kalkulator')}>
							<Button variant="primary" size="md">Simulasi Gaji Sekarang</Button>
						</a>
						<a href={resolve('/tentang')}>
							<Button variant="secondary" size="md">Tentang Takerin</Button>
						</a>
					</div>
				</div>
			</div>
		</section>

		<!-- Section 4.5: Panduan & Artikel Finansial Terbaru (Internal Link Discovery) -->
		<section class="py-16 sm:py-20">
			<div class="mx-auto max-w-6xl px-4 sm:px-6">
				<div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
					<div>
						<h2
							class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-4xl dark:text-paper"
						>
							Panduan &amp; Strategi Mengatur Gaji
						</h2>
						<p class="mt-2 max-w-2xl text-base text-charcoal dark:text-fog">
							Pelajari cara membagi gaji 3–5 juta, tips hemat anak kos, hingga perbandingan metode
							50/30/20 bersama tim edukasi Takerin.
						</p>
					</div>
					<a
						href={resolve('/blog')}
						class="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-forest-ink underline underline-offset-4 hover:opacity-80 dark:text-lime-voltage"
					>
						<HugeiconsIcon icon={BookOpen01Icon} size={16} />
						<span>Lihat Semua Artikel</span>
					</a>
				</div>

				<div class="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
					{#each data.posts as post (post.slug)}
						<article
							class="flex flex-col justify-between rounded-2xl border border-fog bg-paper p-6 transition-colors hover:border-forest-ink/30 dark:border-dark-border dark:bg-dark-card dark:hover:border-lime-voltage/40"
						>
							<div>
								<div
									class="flex items-center justify-between gap-2 text-xs text-slate dark:text-pebble"
								>
									<span>{post.targetKeyword ?? 'Tips Finansial'}</span>
									<span class="inline-flex items-center gap-1">
										<HugeiconsIcon icon={Clock01Icon} size={12} />
										{post.readingTime}
									</span>
								</div>
								<h3
									class="mt-3 font-display text-lg leading-snug font-bold text-obsidian dark:text-paper"
								>
									<a
										href={resolve('/blog/[slug]', { slug: post.slug })}
										class="hover:text-forest-ink dark:hover:text-lime-voltage"
									>
										{post.title}
									</a>
								</h3>
								<p class="mt-2 line-clamp-3 text-sm leading-relaxed text-charcoal dark:text-fog">
									{post.excerpt}
								</p>
							</div>
							<div
								class="mt-5 flex items-center justify-between border-t border-fog pt-3 text-xs dark:border-dark-border"
							>
								<span class="text-slate dark:text-pebble">{post.formattedDate}</span>
								<a
									href={resolve('/blog/[slug]', { slug: post.slug })}
									class="inline-flex items-center gap-1 font-semibold text-forest-ink hover:underline dark:text-lime-voltage"
								>
									<span>Baca panduan</span>
									<HugeiconsIcon icon={ArrowRight01Icon} size={14} />
								</a>
							</div>
						</article>
					{/each}
				</div>
			</div>
		</section>

		<!-- Section 5: FAQ Section (Pertanyaan Umum - Open by default for full content visibility) -->
		<section
			id="faq"
			tabindex="-1"
			class="scroll-mt-16 border-t border-fog bg-fog/30 py-16 outline-none sm:py-20 lg:py-24 dark:border-dark-border dark:bg-dark-surface/50"
		>
			<div class="mx-auto max-w-4xl px-4 sm:px-6">
				<div class="text-center">
					<h2
						class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-4xl dark:text-paper"
					>
						Pertanyaan yang sering ditanyakan
					</h2>
					<p class="mx-auto mt-4 max-w-xl text-base text-charcoal sm:text-lg dark:text-fog">
						Segala hal tentang cara kerja takaran keuangan dan privasi akun di Takerin.
					</p>
				</div>

				<div class="mt-12 space-y-4">
					{#each faqItems as item (item.q)}
						<details
							open
							class="group rounded-2xl border border-fog bg-paper p-5 transition-colors dark:border-dark-border dark:bg-dark-card"
						>
							<summary
								class="flex cursor-pointer items-center justify-between text-left font-display text-base font-bold text-forest-ink transition-colors group-open:text-spruce dark:text-paper dark:group-open:text-lime-voltage"
							>
								<span>{item.q}</span>
								<HugeiconsIcon
									icon={ArrowDown01Icon}
									size={18}
									class="shrink-0 text-slate transition-transform duration-200 group-open:rotate-180 dark:text-pebble"
								/>
							</summary>
							<p class="mt-3 text-sm leading-relaxed text-charcoal dark:text-fog">
								{item.a}
							</p>
						</details>
					{/each}
				</div>
			</div>
		</section>

		<!-- Section 6: Bottom CTA (NO EYEBROW) -->
		<section class="py-12 sm:py-16">
			<div class="mx-auto max-w-5xl px-4 sm:px-6">
				<div
					class="relative overflow-hidden rounded-3xl bg-forest-ink px-6 py-12 text-center text-paper sm:px-12 sm:py-16 dark:border dark:border-dark-border dark:bg-dark-surface"
				>
					<h2 class="font-display text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
						Mulai atur keuanganmu sekarang — gratis selamanya
					</h2>
					<p class="mx-auto mt-4 max-w-xl text-base text-linen-mist sm:text-lg dark:text-fog">
						Takerin gajimu, tentukan jatahmu, dan rasakan ketenangan mengendalikan pengeluaran
						setiap hari.
					</p>
					<div class="mt-8 flex justify-center">
						<a href={resolve('/auth/register')}>
							<Button variant="primary" size="lg">
								<span>Mulai Gratis</span>
								<HugeiconsIcon icon={ArrowRight01Icon} size={18} />
							</Button>
						</a>
					</div>
				</div>
			</div>
		</section>
	</main>

	<!-- Section 7: Footer -->
	<PublicFooter />

	<SupportMascot />
</div>
