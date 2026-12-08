<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import PublicNavbar from '#lib/components/PublicNavbar.svelte';
	import PublicFooter from '#lib/components/PublicFooter.svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		SparklesIcon,
		ArrowRight01Icon,
		PlusSignIcon,
		Delete02Icon,
		CheckmarkCircle02Icon,
		AlertCircleIcon
	} from '@hugeicons/core-free-icons';

	interface CalcCategory {
		id: number;
		name: string;
		percentage: number;
		isSavings: boolean;
	}

	interface CategoryTemplate {
		id: string;
		label: string;
		desc: string;
		categories: Omit<CalcCategory, 'id'>[];
	}

	const CATEGORY_TEMPLATES: CategoryTemplate[] = [
		{
			id: 'takaran',
			label: 'Sistem Takaran Takerin',
			desc: 'Pembagian seimbang 5 kategori mikro agar jatah harian tidak bocor ke tabungan.',
			categories: [
				{ name: 'Makan & Minum', percentage: 30, isSavings: false },
				{ name: 'Tabungan & Dana Darurat', percentage: 25, isSavings: true },
				{ name: 'Tempat Tinggal & Tagihan', percentage: 25, isSavings: false },
				{ name: 'Transportasi', percentage: 10, isSavings: false },
				{ name: 'Hiburan & Self-Reward', percentage: 10, isSavings: false }
			]
		},
		{
			id: '50-30-20',
			label: 'Metode 50/30/20',
			desc: 'Aturan populer 3 bagian: 50% kebutuhan pokok, 30% keinginan, dan 20% tabungan.',
			categories: [
				{ name: 'Kebutuhan Pokok', percentage: 50, isSavings: false },
				{ name: 'Keinginan & Gaya Hidup', percentage: 30, isSavings: false },
				{ name: 'Tabungan & Investasi', percentage: 20, isSavings: true }
			]
		},
		{
			id: 'anak-kos',
			label: 'Anak Kos / First Jobber',
			desc: 'Formula realistis pekerja merantau untuk menyeimbangkan sewa kos, makan, dan tabungan.',
			categories: [
				{ name: 'Sewa Kos & Utilitas', percentage: 30, isSavings: false },
				{ name: 'Makan Pokok Harian', percentage: 35, isSavings: false },
				{ name: 'Transportasi & Pulsa', percentage: 15, isSavings: false },
				{ name: 'Tabungan Masa Depan', percentage: 10, isSavings: true },
				{ name: 'Hiburan & Ngopi', percentage: 10, isSavings: false }
			]
		},
		{
			id: '6-toples',
			label: 'Sistem 6 Toples',
			desc: 'Membagi Pemasukan Bulanan ke 6 Kategori termasuk edukasi diri dan sedekah/sosial.',
			categories: [
				{ name: 'Kebutuhan Hidup Pokok', percentage: 55, isSavings: false },
				{ name: 'Kebebasan Finansial', percentage: 10, isSavings: true },
				{ name: 'Tabungan Jangka Panjang', percentage: 10, isSavings: true },
				{ name: 'Edukasi & Pengembangan Diri', percentage: 10, isSavings: false },
				{ name: 'Hiburan & Bermain', percentage: 10, isSavings: false },
				{ name: 'Sedekah & Sosial', percentage: 5, isSavings: false }
			]
		}
	];

	const INCOME_SUGGESTIONS = [3_000_000, 5_000_000, 7_500_000, 10_000_000];

	let nextId = 100;
	let monthlyIncome = $state(5_000_000);
	let activeTemplateId = $state('takaran');
	let categories = $state<CalcCategory[]>(
		CATEGORY_TEMPLATES[0].categories.map((cat, idx) => ({ ...cat, id: idx + 1 }))
	);

	const totalPercentage = $derived(
		categories.reduce((sum, cat) => sum + (Number.isFinite(cat.percentage) ? cat.percentage : 0), 0)
	);
	const isBalanced = $derived(totalPercentage === 100);
	const percentageDiff = $derived(100 - totalPercentage);

	const savingsSummary = $derived.by(() => {
		const pct = categories
			.filter((cat) => cat.isSavings)
			.reduce((sum, cat) => sum + cat.percentage, 0);
		return {
			percentage: pct,
			amount: Math.round((monthlyIncome * pct) / 100)
		};
	});

	const allocatedAmount = $derived(Math.round((monthlyIncome * totalPercentage) / 100));

	function applyTemplate(template: CategoryTemplate) {
		activeTemplateId = template.id;
		categories = template.categories.map((cat) => ({
			...cat,
			id: ++nextId
		}));
	}

	function addCategory() {
		activeTemplateId = 'custom';
		const remaining = Math.max(0, 100 - totalPercentage);
		categories = [
			...categories,
			{
				id: ++nextId,
				name: `Kategori ${categories.length + 1}`,
				percentage: remaining,
				isSavings: false
			}
		];
	}

	function removeCategory(id: number) {
		if (categories.length <= 1) return;
		activeTemplateId = 'custom';
		categories = categories.filter((cat) => cat.id !== id);
	}

	function handleIncomeInput(e: Event) {
		const raw = (e.currentTarget as HTMLInputElement).value.replace(/\D/g, '');
		const parsed = raw ? Number.parseInt(raw, 10) : 0;
		monthlyIncome = Math.min(1_000_000_000, Math.max(0, parsed));
	}

	function clampPercentage(cat: CalcCategory, rawVal: string) {
		activeTemplateId = 'custom';
		const parsed = Number.parseInt(rawVal || '0', 10);
		cat.percentage = Number.isNaN(parsed) ? 0 : Math.min(100, Math.max(0, parsed));
	}

	function formatIDR(amount: number): string {
		return new Intl.NumberFormat('id-ID', {
			style: 'currency',
			currency: 'IDR',
			maximumFractionDigits: 0
		}).format(amount);
	}

	const barColors = [
		'bg-forest-ink dark:bg-lime-voltage',
		'bg-spruce dark:bg-linen-mist',
		'bg-signal-blue dark:bg-lime-voltage/70',
		'bg-charcoal dark:bg-pebble',
		'bg-slate dark:bg-fog/60',
		'bg-pebble dark:bg-spruce'
	];

	const calculatorSchema = {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'WebApplication',
				name: 'Kalkulator Pembagi Gaji Otomatis Takerin',
				url: 'https://takerin.my.id/kalkulator',
				applicationCategory: 'FinanceApplication',
				operatingSystem: 'Web, Android, iOS',
				browserRequirements: 'Requires JavaScript',
				inLanguage: 'id',
				offers: {
					'@type': 'Offer',
					price: '0',
					priceCurrency: 'IDR'
				},
				description:
					'Alat simulasi interaktif gratis untuk membagi pemasukan bulanan ke dalam takaran kategori berbasis persentase (50/30/20, 6 Toples, dan kustom 100%).',
				provider: {
					'@type': 'Organization',
					name: 'Takerin',
					url: 'https://takerin.my.id'
				}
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
						name: 'Kalkulator Pembagi Gaji',
						item: 'https://takerin.my.id/kalkulator'
					}
				]
			}
		]
	};

	const jsonLdCalculator =
		`<script type="application/ld+json">${JSON.stringify(calculatorSchema)}` + '</' + 'script>';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -->

<svelte:head>
	<title>Kalkulator Pembagi Gaji Otomatis Gratis | Takerin</title>
	<meta
		name="description"
		content="Hitung pembagian gaji bulanan otomatis dengan metode 50/30/20, 6 Toples, atau Sistem Takaran kustom 100%. Gratis langsung tanpa daftar."
	/>
	<link rel="canonical" href="https://takerin.my.id/kalkulator" />

	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://takerin.my.id/kalkulator" />
	<meta property="og:title" content="Kalkulator Pembagi Gaji Otomatis Gratis | Takerin" />
	<meta
		property="og:description"
		content="Simulasikan pembagian gaji bulanan ke dalam kategori persentase 100% pas tanpa daftar akun."
	/>
	<meta property="og:image" content="https://takerin.my.id/brand/og-image.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:site_name" content="Takerin" />

	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Kalkulator Pembagi Gaji Otomatis Gratis | Takerin" />
	<meta
		name="twitter:description"
		content="Simulasikan pembagian gaji bulanan ke dalam kategori persentase 100% pas tanpa daftar akun."
	/>
	<meta name="twitter:image" content="https://takerin.my.id/brand/og-image.png" />

	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html jsonLdCalculator}
</svelte:head>

<div
	class="min-h-screen bg-paper font-sans text-charcoal transition-colors dark:bg-dark-canvas dark:text-fog"
>
	<PublicNavbar currentPath="/kalkulator" />

	<main class="py-10 sm:py-16">
		<div class="mx-auto max-w-6xl px-4 sm:px-6">
			<!-- Breadcrumb -->
			<nav
				class="mb-6 flex items-center gap-2 text-xs text-slate dark:text-pebble"
				aria-label="Breadcrumb"
			>
				<a href={resolve('/')} class="hover:text-forest-ink dark:hover:text-lime-voltage">Beranda</a
				>
				<span>/</span>
				<span class="text-charcoal dark:text-fog">Kalkulator Pembagi Gaji</span>
			</nav>

			<!-- Header -->
			<header class="max-w-3xl space-y-4">
				<Badge variant="lime">
					<HugeiconsIcon icon={SparklesIcon} size={14} />
					<span>Alat Simulasi Gratis Tanpa Daftar</span>
				</Badge>
				<h1
					class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-5xl dark:text-paper"
				>
					Kalkulator Pembagi Gaji &amp; Takaran Bulanan
				</h1>
				<p class="text-base leading-relaxed text-slate sm:text-lg dark:text-pebble">
					Masukkan Pemasukan Bulananmu, pilih Template Kategori favorit (50/30/20, Anak Kos, 6
					Toples, atau Sistem Takaran Takerin), lalu lihat jatah rupiah per kategori secara instan.
				</p>
			</header>

			<!-- Interactive Calculator Grid -->
			<section class="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12" aria-label="Kalkulator Takaran">
				<!-- Left Column: Controls -->
				<div class="space-y-6 lg:col-span-7">
					<!-- Income Input Card -->
					<div
						class="rounded-2xl border border-fog bg-paper p-5 sm:p-6 dark:border-dark-border dark:bg-dark-card"
					>
						<label
							for="calc-monthly-income"
							class="block font-display text-base font-bold text-obsidian dark:text-paper"
						>
							1. Masukkan Pemasukan Bulanan (Rp)
						</label>
						<div class="mt-3 flex items-center gap-2">
							<span
								class="rounded-lg border border-fog bg-fog/40 px-3.5 py-2.5 text-sm font-bold text-forest-ink dark:border-dark-border dark:bg-dark-surface dark:text-lime-voltage"
							>
								Rp
							</span>
							<input
								id="calc-monthly-income"
								type="text"
								inputmode="numeric"
								value={monthlyIncome.toLocaleString('id-ID')}
								oninput={handleIncomeInput}
								class="w-full rounded-lg border border-pebble/50 bg-paper px-4 py-2.5 font-display text-xl font-bold text-obsidian outline-none focus:border-forest-ink dark:border-dark-border dark:bg-dark-surface dark:text-paper dark:focus:border-lime-voltage"
								aria-describedby="income-suggestions-label"
							/>
						</div>

						<div class="mt-3 flex flex-wrap items-center gap-2">
							<span id="income-suggestions-label" class="text-xs text-slate dark:text-pebble">
								Contoh cepat:
							</span>
							{#each INCOME_SUGGESTIONS as incomeAmount (incomeAmount)}
								<button
									type="button"
									onclick={() => (monthlyIncome = incomeAmount)}
									class="cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition {monthlyIncome ===
									incomeAmount
										? 'border-forest-ink bg-forest-ink text-lime-voltage dark:border-lime-voltage dark:bg-lime-voltage dark:text-forest-ink'
										: 'border-fog bg-fog/40 text-charcoal hover:border-forest-ink/40 dark:border-dark-border dark:bg-dark-surface dark:text-fog'}"
								>
									{formatIDR(incomeAmount)}
								</button>
							{/each}
						</div>
					</div>

					<!-- Template Picker Card -->
					<div
						class="rounded-2xl border border-fog bg-paper p-5 sm:p-6 dark:border-dark-border dark:bg-dark-card"
					>
						<h2 class="font-display text-base font-bold text-obsidian dark:text-paper">
							2. Pilih Template Kategori
						</h2>
						<div class="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
							{#each CATEGORY_TEMPLATES as tpl (tpl.id)}
								<button
									type="button"
									onclick={() => applyTemplate(tpl)}
									class="cursor-pointer rounded-xl border p-3.5 text-left transition {activeTemplateId ===
									tpl.id
										? 'border-forest-ink bg-linen-mist/50 dark:border-lime-voltage dark:bg-lime-voltage/10'
										: 'border-fog bg-paper hover:border-forest-ink/30 dark:border-dark-border dark:bg-dark-surface'}"
								>
									<div class="text-sm font-bold text-forest-ink dark:text-paper">{tpl.label}</div>
									<p class="mt-1 text-xs leading-snug text-slate dark:text-pebble">{tpl.desc}</p>
								</button>
							{/each}
						</div>
					</div>

					<!-- Categories Allocation Editor -->
					<div
						class="rounded-2xl border border-fog bg-paper p-5 sm:p-6 dark:border-dark-border dark:bg-dark-card"
					>
						<div class="flex flex-wrap items-center justify-between gap-3">
							<h2 class="font-display text-base font-bold text-obsidian dark:text-paper">
								3. Sesuaikan Persentase Kategori (Harus 100%)
							</h2>
							<button
								type="button"
								onclick={addCategory}
								class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-linen-mist px-3 py-1.5 text-xs font-bold text-forest-ink transition hover:brightness-95 dark:bg-dark-surface dark:text-lime-voltage"
							>
								<HugeiconsIcon icon={PlusSignIcon} size={14} />
								<span>Tambah Kategori</span>
							</button>
						</div>

						<div class="mt-4 space-y-4">
							{#each categories as cat, idx (cat.id)}
								<div
									class="rounded-xl border border-fog bg-fog/20 p-4 dark:border-dark-border dark:bg-dark-surface"
								>
									<div class="flex flex-wrap items-center gap-2 sm:flex-nowrap">
										<input
											type="text"
											aria-label={`Nama kategori ${idx + 1}`}
											bind:value={cat.name}
											maxlength={40}
											class="min-w-0 flex-1 rounded-lg border border-fog bg-paper px-3 py-1.5 text-sm font-semibold text-obsidian outline-none focus:border-forest-ink dark:border-dark-border dark:bg-dark-card dark:text-paper dark:focus:border-lime-voltage"
										/>
										<div class="flex items-center gap-1.5">
											<input
												type="number"
												min="0"
												max="100"
												aria-label={`Persentase ${cat.name}`}
												value={cat.percentage}
												oninput={(e) => clampPercentage(cat, e.currentTarget.value)}
												class="w-16 rounded-lg border border-fog bg-paper px-2.5 py-1.5 text-right text-sm font-bold text-forest-ink outline-none focus:border-forest-ink dark:border-dark-border dark:bg-dark-card dark:text-lime-voltage"
											/>
											<span class="text-sm font-bold text-slate dark:text-pebble">%</span>
											{#if categories.length > 1}
												<button
													type="button"
													onclick={() => removeCategory(cat.id)}
													aria-label={`Hapus kategori ${cat.name}`}
													class="cursor-pointer rounded-lg p-1.5 text-slate transition hover:bg-red-50 hover:text-alarm-red dark:text-pebble dark:hover:bg-red-950/40"
												>
													<HugeiconsIcon icon={Delete02Icon} size={16} />
												</button>
											{/if}
										</div>
									</div>

									<div class="mt-3 flex items-center gap-3">
										<input
											type="range"
											min="0"
											max="100"
											aria-label={`Slider persentase ${cat.name}`}
											value={cat.percentage}
											oninput={(e) => clampPercentage(cat, e.currentTarget.value)}
											class="h-2 w-full cursor-pointer accent-forest-ink dark:accent-lime-voltage"
										/>
										<label
											class="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-slate dark:text-pebble"
										>
											<input
												type="checkbox"
												bind:checked={cat.isSavings}
												class="accent-forest-ink dark:accent-lime-voltage"
											/>
											<span>Tabungan</span>
										</label>
									</div>
								</div>
							{/each}
						</div>
					</div>
				</div>

				<!-- Right Column: Live Breakdown Result -->
				<div class="lg:col-span-5">
					<div
						class="sticky top-24 space-y-5 rounded-3xl border border-fog bg-fog/30 p-6 dark:border-dark-border dark:bg-dark-surface"
					>
						<div
							class="flex items-start justify-between gap-3 border-b border-fog pb-4 dark:border-dark-border"
						>
							<div>
								<p class="text-xs font-medium text-slate dark:text-pebble">
									Total Pemasukan Bulanan
								</p>
								<p class="font-display text-2xl font-extrabold text-forest-ink dark:text-paper">
									{formatIDR(monthlyIncome)}
								</p>
							</div>
							<span
								class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold {isBalanced
									? 'bg-forest-ink text-lime-voltage'
									: 'bg-red-100 text-alarm-red dark:bg-red-950/60 dark:text-red-300'}"
							>
								{#if isBalanced}
									<HugeiconsIcon icon={CheckmarkCircle02Icon} size={14} />
									<span>100% Pas</span>
								{:else}
									<HugeiconsIcon icon={AlertCircleIcon} size={14} />
									<span
										>{totalPercentage}% ({percentageDiff > 0
											? `Kurang ${percentageDiff}%`
											: `Lebih ${Math.abs(percentageDiff)}%`})</span
									>
								{/if}
							</span>
						</div>

						<!-- Stacked Bar -->
						<div>
							<div
								class="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-fog dark:bg-dark-border"
							>
								{#each categories as cat, idx (cat.id)}
									{#if cat.percentage > 0}
										<div
											class="{barColors[idx % barColors.length]} h-full transition-all"
											style="width: {Math.min(100, cat.percentage)}%;"
											title={`${cat.name}: ${cat.percentage}%`}
										></div>
									{/if}
								{/each}
							</div>
							<div class="mt-2 flex justify-between text-xs text-slate dark:text-pebble">
								<span>Total Teralokasi: {formatIDR(allocatedAmount)}</span>
								<span
									>Tabungan: {savingsSummary.percentage}% ({formatIDR(savingsSummary.amount)})</span
								>
							</div>
						</div>

						<!-- Result List -->
						<div class="space-y-2.5">
							{#each categories as cat (cat.id)}
								{@const catAmount = Math.round((monthlyIncome * cat.percentage) / 100)}
								{@const dailyLimit = Math.round(catAmount / 30)}
								<div
									class="flex items-center justify-between rounded-xl border border-fog bg-paper px-4 py-3 dark:border-dark-border dark:bg-dark-card"
								>
									<div class="min-w-0 pr-3">
										<div class="flex items-center gap-2">
											<span class="truncate text-sm font-bold text-obsidian dark:text-paper">
												{cat.name || 'Tanpa Nama'}
											</span>
											{#if cat.isSavings}
												<Badge variant="default" class="px-2 py-0.5 text-[10px]">Tabungan</Badge>
											{/if}
										</div>
										<p class="mt-0.5 text-[11px] text-slate dark:text-pebble">
											{cat.percentage}% · Jatah harian ~{formatIDR(dailyLimit)}/hari
										</p>
									</div>
									<div
										class="text-right font-display text-sm font-extrabold text-forest-ink dark:text-lime-voltage"
									>
										{formatIDR(catAmount)}
									</div>
								</div>
							{/each}
						</div>

						<!-- Action CTA -->
						<div class="border-t border-fog pt-4 dark:border-dark-border">
							<a href={resolve('/auth/register')} class="block w-full">
								<Button variant="primary" size="md" class="w-full">
									<span>Simpan &amp; Pakai di Takerin Gratis</span>
									<HugeiconsIcon icon={ArrowRight01Icon} size={18} />
								</Button>
							</a>
							<p class="mt-2.5 text-center text-xs text-slate dark:text-pebble">
								100% gratis selamanya · Catat pengeluaran harian dalam 5 detik
							</p>
						</div>
					</div>
				</div>
			</section>

			<!-- Educational / SEO Reference Section -->
			<section class="mt-16 space-y-8 border-t border-fog pt-12 dark:border-dark-border">
				<div class="max-w-3xl space-y-3">
					<h2
						class="font-display text-2xl font-extrabold text-obsidian sm:text-3xl dark:text-paper"
					>
						Panduan Menentukan Takaran Gaji yang Ideal
					</h2>
					<blockquote
						class="rounded-r-xl border-l-4 border-lime-voltage bg-linen-mist/40 p-4 text-sm leading-relaxed text-charcoal dark:bg-dark-surface dark:text-fog"
					>
						<strong>Ringkasan Cara Membagi Gaji Bulanan:</strong> Pembagian gaji yang sehat dimulai dengan
						mengunci total alokasi tepat 100% di awal Periode Bulan. Prioritaskan kebutuhan pokok maksimal
						50–60%, amankan Kategori Tabungan minimal 15–20% di hari gajian, dan sisihkan 10–20% untuk
						hiburan agar tetap nyaman tanpa mengorbankan masa depan.
					</blockquote>
				</div>

				<!-- Simulation Reference Table -->
				<div class="overflow-x-auto rounded-2xl border border-fog dark:border-dark-border">
					<table class="w-full border-collapse text-left text-sm">
						<thead
							class="bg-fog/50 text-xs font-bold text-obsidian uppercase dark:bg-dark-surface dark:text-paper"
						>
							<tr>
								<th class="px-4 py-3">Kategori Takaran (Contoh 30/25/25/10/10)</th>
								<th class="px-4 py-3">Gaji Rp 3 Juta</th>
								<th class="px-4 py-3">Gaji Rp 5 Juta</th>
								<th class="px-4 py-3">Gaji Rp 7,5 Juta</th>
								<th class="px-4 py-3">Gaji Rp 10 Juta</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-fog dark:divide-dark-border">
							<tr>
								<td class="px-4 py-3 font-semibold">Makan &amp; Minum (30%)</td>
								<td class="px-4 py-3">Rp 900.000</td>
								<td class="px-4 py-3">Rp 1.500.000</td>
								<td class="px-4 py-3">Rp 2.250.000</td>
								<td class="px-4 py-3">Rp 3.000.000</td>
							</tr>
							<tr>
								<td class="px-4 py-3 font-semibold">Tabungan &amp; Dana Darurat (25%)</td>
								<td class="px-4 py-3">Rp 750.000</td>
								<td class="px-4 py-3">Rp 1.250.000</td>
								<td class="px-4 py-3">Rp 1.875.000</td>
								<td class="px-4 py-3">Rp 2.500.000</td>
							</tr>
							<tr>
								<td class="px-4 py-3 font-semibold">Tempat Tinggal &amp; Tagihan (25%)</td>
								<td class="px-4 py-3">Rp 750.000</td>
								<td class="px-4 py-3">Rp 1.250.000</td>
								<td class="px-4 py-3">Rp 1.875.000</td>
								<td class="px-4 py-3">Rp 2.500.000</td>
							</tr>
							<tr>
								<td class="px-4 py-3 font-semibold">Transportasi (10%)</td>
								<td class="px-4 py-3">Rp 300.000</td>
								<td class="px-4 py-3">Rp 500.000</td>
								<td class="px-4 py-3">Rp 750.000</td>
								<td class="px-4 py-3">Rp 1.000.000</td>
							</tr>
							<tr>
								<td class="px-4 py-3 font-semibold">Hiburan &amp; Self-Reward (10%)</td>
								<td class="px-4 py-3">Rp 300.000</td>
								<td class="px-4 py-3">Rp 500.000</td>
								<td class="px-4 py-3">Rp 750.000</td>
								<td class="px-4 py-3">Rp 1.000.000</td>
							</tr>
						</tbody>
					</table>
				</div>

				<!-- Related Reading Links -->
				<div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
					<a
						href={resolve('/blog/[slug]', { slug: 'cara-mengatur-gaji-3-juta-sampai-5-juta' })}
						class="rounded-2xl border border-fog bg-paper p-5 transition hover:border-forest-ink/40 dark:border-dark-border dark:bg-dark-card"
					>
						<p class="text-xs font-semibold text-spruce dark:text-lime-voltage">Panduan Gaji UMR</p>
						<p class="mt-1 font-bold text-obsidian dark:text-paper">
							Cara Mengatur Gaji 3–5 Juta untuk Pemula
						</p>
					</a>
					<a
						href={resolve('/blog/[slug]', { slug: 'metode-50-30-20-vs-sistem-takaran-takerin' })}
						class="rounded-2xl border border-fog bg-paper p-5 transition hover:border-forest-ink/40 dark:border-dark-border dark:bg-dark-card"
					>
						<p class="text-xs font-semibold text-spruce dark:text-lime-voltage">Komparasi Metode</p>
						<p class="mt-1 font-bold text-obsidian dark:text-paper">
							Metode 50/30/20 vs Sistem Takaran Takerin
						</p>
					</a>
					<a
						href={resolve('/blog/[slug]', { slug: 'tips-hemat-anak-kos' })}
						class="rounded-2xl border border-fog bg-paper p-5 transition hover:border-forest-ink/40 dark:border-dark-border dark:bg-dark-card"
					>
						<p class="text-xs font-semibold text-spruce dark:text-lime-voltage">
							Tips First Jobber
						</p>
						<p class="mt-1 font-bold text-obsidian dark:text-paper">
							Tips Hemat untuk Anak Kos yang Baru Kerja
						</p>
					</a>
				</div>
			</section>
		</div>
	</main>

	<PublicFooter currentPath="/kalkulator" />
</div>
