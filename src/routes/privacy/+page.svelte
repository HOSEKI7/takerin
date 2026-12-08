<script lang="ts">
	import { resolve } from '$app/paths';
	import PublicNavbar from '#lib/components/PublicNavbar.svelte';
	import PublicFooter from '#lib/components/PublicFooter.svelte';

	const privacySchema = {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'WebPage',
				url: 'https://takerin.my.id/privacy',
				name: 'Kebijakan Privasi — Perlindungan Data Pengguna | Takerin',
				description:
					'Pelajari bagaimana Takerin melindungi privasi data keuangan pribadimu tanpa akses rekening bank, tanpa iklan, dan dengan hak hapus akun.',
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
						name: 'Kebijakan Privasi',
						item: 'https://takerin.my.id/privacy'
					}
				]
			}
		]
	};

	const jsonLdPrivacy =
		`<script type="application/ld+json">${JSON.stringify(privacySchema)}` + '</' + 'script>';
</script>

<svelte:head>
	<title>Kebijakan Privasi — Perlindungan Data Pengguna | Takerin</title>
	<meta
		name="description"
		content="Pelajari bagaimana Takerin melindungi privasi data keuangan pribadimu tanpa akses rekening bank, tanpa iklan, dan dengan hak hapus akun."
	/>
	<link rel="canonical" href="https://takerin.my.id/privacy" />

	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://takerin.my.id/privacy" />
	<meta property="og:title" content="Kebijakan Privasi — Perlindungan Data Pengguna | Takerin" />
	<meta
		property="og:description"
		content="Pelajari bagaimana Takerin melindungi privasi data keuangan pribadimu tanpa akses rekening bank dan tanpa iklan."
	/>
	<meta property="og:image" content="https://takerin.my.id/brand/og-image.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:type" content="image/png" />

	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html jsonLdPrivacy}
</svelte:head>

<div
	class="min-h-screen bg-paper font-sans text-charcoal transition-colors dark:bg-dark-canvas dark:text-fog"
>
	<PublicNavbar currentPath="/privacy" />

	<main class="py-12 sm:py-16">
		<article class="mx-auto max-w-3xl px-4 sm:px-6">
			<nav
				class="mb-8 flex items-center gap-2 text-xs text-slate dark:text-pebble"
				aria-label="Breadcrumb"
			>
				<a href={resolve('/')} class="hover:text-forest-ink dark:hover:text-lime-voltage">Beranda</a
				>
				<span>/</span>
				<span class="text-charcoal dark:text-fog">Kebijakan Privasi</span>
			</nav>

			<header class="border-b border-fog pb-8 dark:border-dark-border">
				<h1
					class="font-display text-3xl font-extrabold tracking-tight text-forest-ink sm:text-4xl dark:text-paper"
				>
					Kebijakan Privasi Takerin
				</h1>
				<p class="mt-3 text-sm text-slate dark:text-pebble">Terakhir diperbarui: 8 Desember 2026</p>
			</header>

			<div class="mt-8 space-y-8 text-base leading-relaxed">
				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						1. Komitmen Privasi Tanpa Akses Rekening Bank
					</h2>
					<p>
						Takerin dirancang untuk menjaga privasi finansial pengguna. Takerin <strong
							>tidak</strong
						>
						meminta nomor rekening bank, PIN, kata sandi m-Banking, kode OTP perbankan, ataupun melakukan
						integrasi mutasi rekening otomatis dengan pihak ketiga mana pun. Seluruh data anggaran dicatat
						secara mandiri oleh pengguna.
					</p>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						2. Data yang Kami Simpan
					</h2>
					<ul class="list-disc space-y-2 pl-6">
						<li>
							<strong>Data Akun:</strong> Nama tampilan, alamat email (untuk autentikasi dan pengiriman
							Kode Verifikasi OTP keamanan), serta kata sandi terenkripsi/ter-hash.
						</li>
						<li>
							<strong>Data Anggaran Pribadi:</strong> Tanggal Gajian, daftar Sumber Pemasukan, Kategori
							beserta persentase alokasi, dan catatan Pengeluaran yang Anda masukkan sendiri.
						</li>
						<li>
							<strong>Preferensi Tampilan &amp; Bahasa:</strong> Pilihan mode terang/gelap dan bahasa
							antarmuka (Bahasa Indonesia / English) melalui penyimpanan lokal peramban dan cookie sesi.
						</li>
					</ul>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						3. Penggunaan Data &amp; Larangan Penjualan Data
					</h2>
					<p>
						Takerin <strong>tidak pernah menjual, menyewakan, atau membagikan</strong> data pribadi maupun
						catatan keuangan Anda kepada pengiklan atau broker data. Data hanya digunakan untuk menjalankan
						fitur inti aplikasi, mengirim email verifikasi/keamanan akun, serta menghasilkan Ringkasan
						Bulanan saat Anda mengakses riwayat periode yang telah selesai.
					</p>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						4. Keamanan Infrastruktur
					</h2>
					<p>
						Seluruh pertukaran data dienkripsi menggunakan HTTPS/TLS melalui jaringan Cloudflare.
						Sesi login dikelola secara aman dengan opsi verifikasi dua langkah (OTP email) guna
						melindungi akun Anda dari akses tidak sah.
					</p>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						5. Hak Ekspor &amp; Penghapusan Akun Permanen
					</h2>
					<p>
						Anda memiliki kendali penuh atas data Anda. Anda dapat mengunduh arsip catatan
						pengeluaran dalam format <strong>CSV</strong> dan <strong>PDF</strong> kapan saja, serta
						melakukan <strong>Hapus Akun permanen</strong> melalui menu Pengaturan untuk menghapus bersih
						seluruh identitas dan riwayat keuangan Anda dari basis data kami.
					</p>
				</section>

				<section class="space-y-3">
					<h2 class="font-display text-xl font-bold text-obsidian dark:text-paper">
						6. Kontak &amp; Pertanyaan
					</h2>
					<p>
						Jika Anda memiliki pertanyaan mengenai privasi atau keamanan di Takerin, silakan
						kunjungi halaman
						<a
							href={resolve('/tentang')}
							class="font-semibold text-forest-ink underline dark:text-lime-voltage"
						>
							Tentang Takerin
						</a>
						atau laporkan melalui repositori resmi di
						<a
							href="https://github.com/HOSEKI7/takerin/issues"
							target="_blank"
							rel="noopener noreferrer"
							class="font-semibold text-forest-ink underline dark:text-lime-voltage"
						>
							GitHub Issues
						</a>.
					</p>
				</section>
			</div>
		</article>
	</main>

	<PublicFooter currentPath="/privacy" />
</div>
