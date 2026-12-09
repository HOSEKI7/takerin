# 0015: Sistem Notifikasi Dwibahasa In-App, Web Push Lintas Perangkat, dan Companion Cron Worker

Keputusan arsitektur untuk membangun sistem notifikasi dwibahasa (`id`/`en`) bagi **Pengguna** Takerin yang mencakup **Notifikasi In-App** animatif (*floating toast* + **Pusat Notifikasi** persisten), **Notifikasi Push** tingkat OS via Web Push Protocol (VAPID) & Service Worker yang kompatibel lintas perangkat/OS/peramban, halaman kendali **Preferensi Notifikasi** di `/settings`, serta eksekutor terjadwal berbasis **Companion Cron Worker** pada infrastruktur Cloudflare.

## Konteks & Pertimbangan

Audit terhadap basis kode dan infrastruktur Takerin mengungkapkan lima pertimbangan teknis utama sebelum implementasi:

1. **Infrastruktur Deployment Cloudflare Pages & Edge Runtime (`workerd`):**
   - Takerin di-deploy pada Cloudflare Pages (`wrangler.jsonc` dengan `pages_build_output_dir: ".svelte-kit/cloudflare"`), yang tidak mendukung `triggers.crons` secara native di dalam Pages Functions.
   - Paket Node.js klasik seperti `web-push` bergantung pada modul Node (`https`, `crypto` ASN.1 tertentu) yang rentan gagal atau membengkakkan bundel di runtime Cloudflare Workers. Diperlukan library berbasis standar **Web Crypto API (`crypto.subtle`)**.
2. **Aturan Penguncian H-1 (`endDate` pada `monthly_period`):**
   - Berdasarkan [ADR-0009](./0009-per-period-income-management-and-h-minus-one-lock.md), `src/lib/validation/income.ts`, dan `src/lib/validation/settings.ts`, perubahan **Sumber Pemasukan** dan **Tanggal Gajian** otomatis berstatus **Terkunci (*Locked*)** begitu `todayISO >= activePeriod.endDate` (tepat pukul 00:00 pada hari H-1).
   - Oleh karena itu, peringatan agar pengguna masih sempat mengubah data tidak boleh dikirim pada hari H-1 saja, melainkan harus dijadwalkan dua kali (**H-2 sore** sebagai peringatan aksi sebelum terkunci, dan **H-1 pagi** sebagai pengingat terakhir bahwa periode berakhir hari ini).
3. **Transisi Periode Bulan Bersifat *Lazy* (`ensureActivePeriod`):**
   - `ensureActivePeriod` di `src/lib/server/db/period.ts` baru membuat baris `monthly_period` baru ketika pengguna membuka aplikasi.
   - Jika pada **Tanggal Gajian** (hari ke-1 sampai ke-7) pengguna belum membuka aplikasi sama sekali, baris periode baru belum ada di D1. Maka mekanisme cron pengingat **Konfirmasi Pemasukan Bulanan** wajib menghitung siklus berjalan dari `user_settings.pay_day` dan zona waktu lokal pengguna, bukan hanya bergantung pada `monthly_period.income_confirmed_at IS NULL`.
4. **Redirect Pasca-Aksi Server (`303 Redirect`) & Ergonomi Mobile PWA (`ADR-0013`):**
   - Beberapa form action seperti pembuatan **Pengeluaran** (`/expenses/new`) melakukan `throw redirect(303, '/expenses')`. Toast klien biasa akan hilang sebelum tampil jika tidak ditopang mekanisme *flash notification* lintas navigasi.
   - Pada mobile (`< 1024px`), Takerin memakai *Bottom Navigation Bar* di zona ibu jari (`MobileNav.svelte`). Toast melayang di bawah layar akan bertabrakan dengan bilah navigasi, sehingga posisi toast wajib adaptif per ukuran layar.
5. **Kesiapan Fitur Artikel Blog (`ADR-0014`):**
   - Saat ini artikel blog masih statis dari `src/content/blog/*.md` (`src/lib/blog/index.ts`) dan Admin Console belum memiliki modul CRUD Blog berbasis D1. Notifikasi artikel blog baru perlu disiapkan slot skema/preferensinya sekarang, tetapi aktivasi pemicu dan UI-nya ditunda hingga `ADR-0014` selesai diimplementasikan.

## Keputusan Arsitektur

### 1. Cakupan Pengguna, Channel, & Ekstensibilitas Blog
- **Cakupan Fase Awal:** Seluruh fitur notifikasi difokuskan untuk **Pengguna** (`role = 'user'`) guna mendukung pencatatan keuangan dan kepatuhan siklus **Periode Bulan**. **Administrator** belum menerima notifikasi pada tahap ini.
- **Dual-Channel:**
  1. **Notifikasi In-App** (animatif *floating toast* + **Pusat Notifikasi** persisten ikon lonceng).
  2. **Notifikasi Push** (OS-level via Web Push & Service Worker).
- **Slot Masa Depan Artikel Blog:** Skema `notification_preference` menyertakan kolom `blog_updates_enabled` dan tipe event siap menampung `'blog_published'`, namun tombol pengaturannya disembunyikan dan pemicunya tidak diaktifkan sebelum CRUD Blog (`ADR-0014`) tersedia.

### 2. Notifikasi In-App Animatif, Rewarding, & Selaras `DESIGN.md`
- **Library UI & Selebrasi (Svelte 5 Native):**
  - Menggunakan **`svelte-sonner`** (v1+, kompatibel penuh dengan Svelte 5 runes) dengan *custom Svelte snippet* agar 100% mengikuti palet `DESIGN.md` & `tokens.json` (`Forest Ink #163300`, `Lime Voltage #9fe870`, `Linen Mist #e2f6d5`, `Alarm Red #cb272f`, radius `10px`/pill badge, dukungan tema terang & gelap), lengkap dengan *stacked floating motion* dan *swipe-to-dismiss* di mobile.
  - Menggunakan **`canvas-confetti`** (~3KB gzipped) secara selektif pada momen selebrasi spesial (berhasil **Konfirmasi Pemasukan Bulanan**, target **Kategori Tabungan** mencapai 100%, atau selesai **Onboarding**), dengan menghormati preferensi aksesibilitas `prefers-reduced-motion: reduce`.
- **Posisi Adaptif Lintas Layar:**
  - Mobile/Tablet (`< 1024px`): `top-center` (aman di bawah `env(safe-area-inset-top)`, tidak menutupi *Bottom Navigation Bar*).
  - Desktop (`>= 1024px`): `bottom-right`.
- **Flash Toast Lintas Redirect (`303`):**
  - Menyediakan helper server & cookie singkat (`takerin_flash_toast`, *HttpOnly: false* atau dibaca di `+layout.server.ts` lalu diteruskan ke layout & langsung dihapus) agar toast tetap muncul mulus setelah perpindahan rute dari server action.
- **Pusat Notifikasi (Notification Center):**
  - Ikon lonceng dengan lencana jumlah belum dibaca ditempatkan di `ContentHeader.svelte` (membuka *popover dropdown* di desktop) dan di bilah atas kanan `MobileNav.svelte` (membuka *bottom sheet* ramah jempol di mobile).
  - Konten notifikasi disimpan sebagai `{ type, dataJson, actionUrl }` alih-alih string statis satu bahasa, lalu dirender via `t(...)` saat dibaca agar riwayat notifikasi otomatis mengikuti perubahan bahasa (`id` ↔ `en`) serta mematuhi nomenklatur `GLOSSARY.md`.

### 3. Web Push Lintas Perangkat, OS, & Peramban (Edge-Native)
- **Protokol & Enkripsi:** Menggunakan **`@block65/webcrypto-web-push`** berbasis `crypto.subtle` (RFC 8291 & VAPID RFC 8292) + `fetch()` langsung ke layanan push (FCM, Mozilla Autopush, Apple APNs).
- **Service Worker (`src/service-worker/index.ts`):**
  - Listener `push`: mem-parse payload terstruktur (berbahasa sesuai `user_settings.language`), menampilkan notifikasi dengan ikon `/icons/icon-192.png`, badge monokrom, serta menyertakan data `url` tujuan. Selalu memanggil `showNotification()` agar tidak melanggar kebijakan `userVisibleOnly` Firefox/Safari/Chrome.
  - Listener `notificationclick`: fokus ke jendela Takerin yang sudah terbuka atau membuka URL aksi (`clients.openWindow(targetUrl)`), misal `/expenses/new`, `/dashboard`, atau `/incomes`.
  - Listener `pushsubscriptionchange`: otomatis memperbarui langganan ke `/api/notifications/subscribe` saat peramban merotasi kunci kriptografi.
- **Matriks Kompatibilitas & UX Khusus Platform:**
  - **iOS / iPadOS (16.4+):** Memanfaatkan `isIOS()` & `isStandalone()` (`src/lib/pwa/index.ts`). Jika dibuka di tab Safari biasa, UI `/settings` menampilkan instruksi langkah pemasangan PWA ke *Home Screen* alih-alih tombol izin yang pasti gagal. Ketika sudah dalam mode *standalone*, `Notification.requestPermission()` dipanggil langsung di dalam handler klik tombol (*user gesture*).
  - **Safari macOS (16+ / Ventura+):** Didukung di browser maupun Web App (*Add to Dock*) dengan pemicu klik langsung.
  - **Brave (Desktop & Android):** Menangkap error khas `AbortError` akibat pemblokiran layanan push Google dan menampilkan panduan mengaktifkan *"Use Google services for push messaging"* pada pengaturan privasi Brave.
  - **Chrome, Edge, Firefox (Windows, macOS, Linux, Android):** Menangani status `Notification.permission === 'denied'` dengan panduan membuka izin situs, manajemen daftar perangkat aktif per user (dapat dicabut satuan), tombol **"Kirim Notifikasi Uji Coba"**, serta pembersihan otomatis langganan dari D1 apabila server push merespons HTTP `404` atau `410 Gone`.

### 4. Aturan Penjadwalan & Copy Dinamis Notifikasi
1. **Pengingat Harian Catat Pengeluaran:**
   - Dikirim maksimal 1x/hari pada jam pilihan pengguna (`daily_reminder_hour`, default `20` / 20:00 waktu lokal pengguna) **hanya jika** pada tanggal lokal hari itu belum tercatat entri **Pengeluaran** sama sekali.
2. **Pengingat Tanggal Gajian / Konfirmasi Pemasukan Bulanan (Hari ke-1 s/d ke-7):**
   - Dikirim **setiap hari dari hari ke-1 sampai hari ke-7** siklus gajian pengguna (pukul `09:00` waktu lokal) selama siklus berjalan belum memiliki konfirmasi `income_confirmed_at`.
   - Menggunakan variasi pesan dinamis sesuai jumlah hari berjalan (misal hari ke-1: *"Tanggal Gajian tiba! Ayo tetapkan Pemasukan Bulananmu untuk Periode Bulan ini."*, hari ke-3: *"Sudah 3 hari setelah Tanggal Gajian — ayo konfirmasi Pemasukan Bulananmu agar alokasi siap dipakai!"*, hingga hari ke-7), tetap mematuhi `GLOSSARY.md` (`i18n.spec.ts`).
   - Berhenti otomatis begitu Pengguna menyelesaikan **Konfirmasi Pemasukan Bulanan**.
3. **Peringatan Penguncian H-1 (2 Kali Notifikasi):**
   - **Notifikasi 1 — H-2 Sore (18:00 waktu lokal):** Peringatan aksi bahwa besok perubahan **Sumber Pemasukan** dan **Tanggal Gajian** akan **Terkunci** (Pengguna masih dapat mengedit sebelum pergantian hari).
   - **Notifikasi 2 — H-1 Pagi (09:00 waktu lokal):** Pengingat penutup bahwa hari ini adalah hari terakhir **Periode Bulan** aktif (status Sumber Pemasukan & Tanggal Gajian sudah Terkunci) dan siklus baru dimulai besok.
4. **Peringatan Real-Time Event-Driven:**
   - Ambang batas **Saldo Kategori** non-tabungan (default `80%` terpakai) dan status *over-budget* (`>= 100%`) memicu **Notifikasi In-App** + entri **Pusat Notifikasi** + **Notifikasi Push** ke perangkat aktif pengguna (dijamin maksimal 1x per ambang batas per kategori per periode lewat log idempotensi).
   - Catat **Pengeluaran** pada **Kategori Tabungan** memicu toast apresiasi dan milestone selebrasi saat target alokasi 100% tercapai.

### 5. Strategi Cron: Companion Cron Worker (`takerin-cron-worker`)
- **Keputusan:** Menggunakan satu **Companion Cloudflare Worker** ringan terpisah (`workers/cron/`) dengan `triggers.crons = ["0 * * * *"]` (berjalan setiap jam, 24x/hari) yang menembak endpoint internal terautentikasi `POST https://takerin.my.id/api/internal/cron/notifications` dengan header `Authorization: Bearer <CRON_SECRET>`.
- **Alasan:**
  - Tidak mengubah konfigurasi hosting Cloudflare Pages dan custom domain `takerin.my.id` yang sudah stabil.
  - Seluruh logika bisnis (perhitungan periode, Drizzle D1, terjemahan `id`/`en`, Web Push helper) tetap terpusat (*Single Source of Truth*) di satu repositori SvelteKit.
  - Eksekusi per jam memungkinkan penentuan jam lokal yang akurat lintas zona waktu pengguna (`Asia/Jakarta`, `Asia/Makassar`, `Asia/Jayapura`, maupun zona waktu internasional).
  - Endpoint mendukung pemrosesan batch dan paginasi kursor untuk tetap aman terhadap batas *subrequest* (`fetch`) Worker Cloudflare saat jumlah perangkat bertumbuh.

### 6. Skema Database D1 & Kepatuhan Hard Delete (`ADR-0012`)
Menambahkan 4 tabel baru di `src/lib/server/db/schema.ts`:
1. `push_subscription` — `id`, `user_id` (FK cascade), `endpoint` (unique), `p256dh`, `auth`, `device_label`, `user_agent`, `last_used_at`, `created_at`, `updated_at`.
2. `notification_preference` — `id`, `user_id` (unique FK cascade), `push_enabled`, `daily_expense_reminder`, `daily_reminder_hour`, `payday_reminder`, `h_minus_lock_reminder`, `budget_alert_threshold`, `savings_milestone_enabled`, `blog_updates_enabled`, `timezone`, `created_at`, `updated_at`.
3. `in_app_notification` — `id`, `user_id` (FK cascade), `type`, `data_json`, `action_url`, `read_at`, `created_at` (dengan index `(user_id, created_at)` dan `(user_id, read_at)`).
4. `notification_dispatch_log` — `id`, `user_id` (FK cascade), `event_key`, `sent_at` (dengan unique index `(user_id, event_key)` untuk menjamin idempotensi).

Seluruh tabel baru wajib ditambahkan pada urutan penghapusan anak-ke-induk di fungsi `deleteUserData()` (`src/lib/server/db/settings.ts`) sesuai kebijakan **Hapus Akun** total pada [ADR-0012](./0012-hard-delete-account-cascade-and-feedback-anonymization.md).

## Rencana Tahapan Implementasi

- **Fase 1:** Fondasi **Notifikasi In-App** animatif (`svelte-sonner` + `canvas-confetti`), Flash Toast lintas `303` redirect, skema `in_app_notification` & `notification_dispatch_log`, **Pusat Notifikasi** (ikon lonceng desktop & mobile), serta integrasi event aksi pengguna (**Pengeluaran**, **Kategori**, **Sumber Pemasukan**, **Konfirmasi Pemasukan Bulanan**, **Pengaturan**, dll).
- **Fase 2:** Infrastruktur **Notifikasi Push** Web Crypto VAPID (`@block65/webcrypto-web-push`), skema `push_subscription` & `notification_preference`, pembaruan `src/service-worker/index.ts`, API subscription/preferensi/test-push, dan antarmuka **Preferensi Notifikasi** lintas browser/OS di `/settings`.
- **Fase 3:** Mesin penjadwalan `/api/internal/cron/notifications` (pengingat harian, konfirmasi gajian hari ke-1 s/d ke-7 dinamis, peringatan H-2 + H-1 Terkunci) dan deployment `takerin-cron-worker`.
- **Fase 4 (Ekspansi Masa Depan):** Aktivasi notifikasi **Artikel Blog** baru setelah CRUD Blog Admin (`ADR-0014`) selesai.

## Konsekuensi & Trade-off

- **Positif:** Pengalaman pengguna jauh lebih interaktif dan apresiatif tanpa mengorbankan performa edge Cloudflare Pages; pengingat siklus keuangan menjadi presisi lintas zona waktu; kepatuhan penuh terhadap iOS PWA, Brave, dan browser desktop/mobile lainnya; arsitektur siap menerima notifikasi Blog di masa depan tanpa refactor besar.
- **Trade-off:** Memerlukan pengelolaan 2 *secret* lingkungan baru (`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` dan `CRON_SECRET`) serta deployment 1 Companion Worker kecil (`takerin-cron-worker`) di akun Cloudflare yang sama.
