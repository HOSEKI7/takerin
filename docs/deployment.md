# Panduan Deployment Cloudflare Pages & Custom Domain takerin.my.id

Dokumen ini menjelaskan konfigurasi deployment otomatis untuk aplikasi Takerin pada Cloudflare Pages dan pengaturan domain kustom `takerin.my.id`.

## 1. Cloudflare Pages Setup

1. Buka [Cloudflare Dashboard](https://dash.cloudflare.com/) > **Workers & Pages** > **Create application** > **Pages** > **Connect to Git**.
2. Pilih repository `HOSEKI7/takerin` dan branch `main`.
3. Konfigurasi build settings:
   - **Framework preset**: `SvelteKit` (atau None)
   - **Build command**: `pnpm run build`
   - **Build output directory**: `.svelte-kit/cloudflare`
   - **Root directory**: `/`
4. Tambahkan Environment Variable di **Settings** > **Environment variables**:
   - `NODE_VERSION`: `22`
   - `PNPM_VERSION`: `11.25.0` (atau biarkan default corepack)
   - `ADMIN_EMAILS`: Daftar email administrator pertama/sistem yang dipisahkan koma (misal: `owner@takerin.my.id,admin@takerin.my.id`). Akun yang mendaftar atau login dengan email ini otomatis mendapatkan role `admin`.
   - `BETTER_AUTH_SECRET`: Kunci rahasia minimal 32 karakter untuk sesi pengguna (`openssl rand -base64 32`).
   - `BETTER_AUTH_URL`: Origin production, contoh: `https://takerin.my.id`.
   - `RESEND_API_KEY`: API Key Resend untuk pengiriman email OTP verifikasi dan reset password.
   - `EMAIL_FROM`: Pengirim email, contoh: `Takerin <onboarding@resend.dev>` atau `Takerin <noreply@takerin.my.id>`.
   - `GROQ_API_KEY`: API key Groq untuk inferensi frasa ringkasan AI bulanan (opsional `GROQ_MODEL`).
   - `GEMINI_API_KEY`: API key Google AI Studio sebagai failover fallback inferensi AI (opsional `GEMINI_MODEL`).
   - `VAPID_PUBLIC_KEY`: Public key ECDSA P-256 (base64url uncompressed 65-byte) untuk Web Push (`ADR-0015`).
   - `VAPID_PRIVATE_KEY`: Private key ECDSA P-256 (base64url 32-byte) — simpan sebagai secret terenkripsi di Cloudflare Pages.
   - `VAPID_SUBJECT`: Kontak identitas pengirim VAPID, contoh: `mailto:admin@takerin.my.id`.
   - `CRON_SECRET`: Bearer token rahasia minimal 32 karakter (`openssl rand -hex 32`) untuk otorisasi endpoint `/api/internal/cron/notifications`.
5. Hubungkan D1 Database Binding:
   - Buka **Settings** > **Functions** > **D1 database bindings**.
   - Tambahkan binding:
     - **Variable name**: `DB`
     - **D1 database**: `takerin-db-prod` (pastikan database `takerin-db-prod` sudah dibuat di Cloudflare D1)

## 2. Pengaturan Custom Domain (`takerin.my.id`)

1. Pada project Pages di Cloudflare Dashboard, buka tab **Custom domains**.
2. Klik **Set up a custom domain**.
3. Masukkan `takerin.my.id`.
4. Jika domain dikelola di Cloudflare DNS yang sama:
   - Cloudflare akan otomatis mengonfigurasi DNS record CNAME pointing ke Pages deployment dan mengaktifkan SSL/TLS certificate.
5. Verifikasi domain aktif dan statusnya **Active**.

## 3. Database D1 Migrations

Untuk menerapkan migrasi database:

- **Lokal (Miniflare)**:
  ```bash
  pnpm run db:generate
  pnpm exec wrangler d1 migrations apply takerin-db-prod --local
  ```

- **Production (Remote)**:
  ```bash
  pnpm exec wrangler d1 migrations apply takerin-db-prod --remote
  ```

## 4. Companion Cron Worker (`takerin-cron-worker`)

Untuk menjalankan pengingat terjadwal (harian catat **Pengeluaran**, **Tanggal Gajian** hari ke-1 s/d ke-7, serta peringatan penguncian **H-2 & H-1**) setiap jam (`0 * * * *`):

1. Pastikan nilai secret `CRON_SECRET` di **Cloudflare Pages** (project utama) dan **Worker** sama persis (`openssl rand -hex 32`).
2. Setel secret pada Companion Cron Worker:
   ```bash
   pnpm exec wrangler secret put CRON_SECRET --config workers/cron/wrangler.jsonc
   ```
3. Deploy Worker ke Cloudflare:
   ```bash
   pnpm exec wrangler deploy --config workers/cron/wrangler.jsonc
   ```
4. Verifikasi Cron Trigger `0 * * * *` dan Workers Logs/Traces aktif pada halaman `takerin-cron-worker` di Cloudflare Dashboard.
