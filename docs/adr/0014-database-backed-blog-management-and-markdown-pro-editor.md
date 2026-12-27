# 0014: Manajemen Blog Berbasis Database Cloudflare D1 dan Editor Markdown Pro

Keputusan arsitektur untuk menyediakan sistem manajemen konten blog dinamis di Admin Console (`/admin/blog`) berbasis database Cloudflare D1 (Drizzle ORM), menggantikan pembacaan file statis Markdown saat waktu kompilasi, dengan editor penulisan Markdown Pro, templat artikel terstruktur, cuplikan cerdas visual (creative snippets), autosave peramban, dukungan gambar opsional hemat storage, serta kepatuhan bilingual 100%.

## Konteks & Pertimbangan

Sebelumnya, artikel blog Takerin dikelola secara manual sebagai berkas Markdown statis di `src/content/blog/*.md` dan diparsing saat waktu kompilasi/bundle melalui `import.meta.glob` di `src/lib/blog/index.ts`. Pendekatan ini memiliki beberapa keterbatasan mendasar:
1. **Tidak Ada Antarmuka Manajemen Dinamis:** Administrator tidak dapat menulis, mengedit, memperbarui, atau menghapus artikel secara langsung dari antarmuka Admin Console tanpa melakukan git commit dan redeploy aplikasi.
2. **Keterbatasan Lingkungan Serverless Cloudflare Pages:** Cloudflare Pages/Workers bersifat *stateless* dan tidak menyediakan sistem berkas lokal persisten (*local filesystem write*) di waktu proses (*runtime*). Oleh karena itu, operasi tulis artikel harus diarahkan ke database relasional Cloudflare D1.
3. **Kebutuhan Format Penulisan Fleksibel & Kreatif:** Administrator membutuhkan fleksibilitas dalam menyusun artikel literasi finansial yang menarik dengan variasi komponen (tips takaran, perbandingan metode alokasi gaji, kotak ajakan bertindak / CTA), tanpa mengorbankan kecepatan rendering dan portabilitas format.
4. **Efisiensi Penyimpanan & Performa:** Menghindari beban penyimpanan media yang boros dengan menjadikan gambar sampul bersifat opsional, memvalidasi batasan input (*input limits*), serta menyediakan tampilan sampul fallback elegan berbasis desain Takerin.

## Keputusan Arsitektur

### 1. Skema Database Drizzle & Cloudflare D1 (`blog_post`)
Membuat tabel baru `blog_post` di `src/lib/server/db/schema.ts` dengan atribut:
- `id` (text, primary key)
- `slug` (text, not null)
- `language` (text, not null, default `'id'`, nilai `'id' | 'en'`)
- `title` (text, not null)
- `excerpt` (text, not null)
- `content` (text, not null, format Markdown)
- `coverImage` (text, opsional / nullable)
- `authorId` (text, foreign key ke `user.id`, nullable on delete set null)
- `authorName` (text, not null, default `'Tim Takerin'`)
- `status` (text, not null, default `'draft'`, nilai `'draft' | 'published' | 'scheduled' | 'archived'`)
- `targetKeyword` (text, opsional)
- `keywords` (text, serialized JSON array / comma-separated string)
- `readingTime` (text, not null, estimasi terhitung otomatis)
- `scheduledAt` (integer timestamp, opsional untuk status scheduled)
- `publishedAt` (integer timestamp, opsional)
- `createdAt` (integer timestamp, not null)
- `updatedAt` (integer timestamp, not null)

Indeks unik komposit ditetapkan pada `(slug, language)` untuk mencegah benturan URL publik, dengan indeks performa pada `(status, published_at)` dan `(language, status)`.

### 2. Migrasi Otomatis dari Artikel Markdown Statis
Menyediakan utilitas seeding/migrasi otomatis saat inisialisasi awal atau perintah migrasi database untuk mengimpor 5 artikel markdown statis yang sudah ada ke dalam tabel `blog_post` dengan status `published`, sehingga riwayat artikel dan SEO yang sudah ada tidak terganggu. Halaman publik `/blog` dan `/blog/[slug]` diperbarui untuk mengambil data secara dinamis dari database D1.

### 3. Editor Markdown Pro dengan Split Live-Preview & Cuplikan Cerdas
- Mengadopsi editor dua panel (*dual-pane split preview*) dengan sinkronisasi scroll cerdas, tombol toggle mode (Edit Penuh, Pratinjau Penuh, dan Split).
- **Templat Artikel Siap Pakai (Starter Templates):** Pilihan struktur artikel lengkap saat klik "Tulis Baru":
  1. *Panduan Finansial Bertahap (How-to Guide)*
  2. *Komparasi Metode Budgeting (50/30/20 vs 6 Toples vs Takaran)*
  3. *Tips Cepat & Praktis (Listicle)*
  4. *Edukasi Konseptual (Explainer)*
- **Cuplikan Cerdas (1-Click Creative Snippets):** Tombol toolbar untuk menyisipkan blok visual standar:
  - *Kotak Tips Takaran*: `> [!TIP]` dengan aksen warna Lime Voltage & Forest Ink
  - *Catatan Peringatan*: `> [!IMPORTANT]` atau `> [!WARNING]`
  - *Tabel Komparasi Metode*: Tabel Markdown terformat rapi
  - *Banner Ajakan Bertindak (CTA)*: Penanda `:::cta-takerin` yang memicu kartu pendaftaran akun Takerin responsif
- Parser menggunakan `marked` dengan sanitasi keamanan ketat untuk mencegah kerentanan XSS.

### 4. Gambar Sampul Opsional, Fallback Visual, & Batasan Input (Input Limits)
- Gambar sampul (*cover image*) bersifat **opsional**. Jika kosong, kartu publik dan halaman artikel menggunakan fallback visual bertema Takerin (pola geometris dengan gradasi Forest Ink & Lime Voltage serta tipografi judul).
- Batasan input (*input constraints*):
  - **Judul (`title`)**: 5 hingga 120 karakter.
  - **Slug**: 3 hingga 100 karakter, otomatis dibuat dari judul dalam format slug-case, dapat disunting manual.
  - **Ringkasan (`excerpt`)**: Maksimal 250 karakter (otomatis terisi dari 160 karakter pertama teks jika kosong).
  - **Konten (`content`)**: 20 hingga 100.000 karakter (~15.000 kata).
  - **Gambar Sampul**: URL maksimal 500 karakter. Jika mengunggah berkas, ukuran maksimal 2 MB dengan format yang diizinkan `.webp`, `.png`, `.jpg`.
  - **Kata Kunci (`keywords`)**: Maksimal 10 tag per artikel, masing-masing 2 hingga 30 karakter.
  - **Target Keyword**: Maksimal 50 karakter.

### 5. Siklus Hidup Artikel & Alur Kerja Publikasi
- **Konsep (Draft):** Artikel tersimpan di database dan hanya dapat diakses oleh Administrator.
- **Diterbitkan (Published):** Artikel aktif dan langsung tampil di rute publik `/blog` dan `/blog/[slug]`.
- **Terjadwal (Scheduled):** Artikel memiliki tanggal tayang di masa depan (`scheduledAt`) dan otomatis aktif saat waktu publikasi tercapai.
- **Diarsipkan (Archived / Soft Delete):** Ketika artikel dihapus dari daftar utama, status berubah menjadi `archived`. Artikel hilang dari publik namun tersimpan di tab Arsip.
- **Hapus Permanen (Hard Delete):** Hanya dapat dilakukan dari dalam tab Arsip dengan konfirmasi modal ganda.

### 6. Perlindungan Draf & Autosave Real-Time
- Menyediakan autosave otomatis ke `localStorage` peramban setiap kali admin mengetik (debounced ~2 detik).
- Indikator status penyimpanan di bilah atas editor (*"Draf tersimpan secara lokal"* / *"Tersimpan di server"*).
- Mendeteksi keberadaan draf lokal saat membuka editor: jika draf lokal lebih baru daripada data server, munculkan banner konfirmasi untuk memulihkan atau mengabaikan draf lokal.

### 7. Asisten SEO & Pratinjau Media Sosial Real-Time
Panel samping kanan yang dapat dibuka/tutup memuat:
- Penghitung jumlah kata dan estimasi waktu baca (*reading time*) dinamis (`X min baca`).
- Indikator kualitas SEO: panjang judul (optimal 40–60 karakter), keberadaan ringkasan, dan target keyword.
- **Pratinjau SERP Google:** Menampilkan simulasi tampilan hasil pencarian desktop/mobile di Google Search.
- **Pratinjau Kartu Media Sosial:** Simulasi tampilan OpenGraph / Twitter Card saat tautan dibagikan di WhatsApp, Twitter, atau LinkedIn.

### 8. Kepatuhan Bilingual (i18n) & Aksesibilitas
- Seluruh antarmuka Admin Panel (`/admin/blog`, daftar artikel, form editor, modal, pesan galat, dan status) wajib 100% bilingual melalui `t(...)` dari `#lib/i18n` dengan paritas kunci 100% antara `src/lib/i18n/id.json` dan `src/lib/i18n/en.json`.
- Desain antarmuka mengikuti `DESIGN.md` dan `tokens.json`, mendukung mode terang/gelap, dan memenuhi standar aksesibilitas keyboard dan kontras warna.
