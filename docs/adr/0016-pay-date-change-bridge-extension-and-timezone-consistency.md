# Perpanjangan Transisi Saat Perubahan Tanggal Gajian dan Konsistensi Zona Waktu

Penggantian perilaku rollover `ensureActivePeriod` saat **Tanggal Gajian** berubah menjadi *Lazy Bridge Extension* (memperpanjang Periode Bulan berjalan hingga H-1 Tanggal Gajian baru tanpa tumpang tindih maupun siklus mini), penyamaan logika dengan scheduler notifikasi, penggunaan `notification_preference.timezone` sebagai zona waktu kanonis, dan penambahan partial unique index *single active period*.

## Konteks & Permasalahan

Pada kasus produksi Desember 2026:
1. Pengguna mengubah **Tanggal Gajian** dari `28` ke `1` sebelum H-1.
2. Saat periode `2026-11-28 s/d 2026-12-27` berakhir pada `2026-12-28`, `ensureActivePeriod` langsung memanggil `calculateCurrentPeriodDates('2026-12-28', 1)`, menghasilkan periode baru `2026-12-01 s/d 2026-12-31` yang **tumpang tindih** dengan periode sebelumnya dan efektif hanya berjalan 4 hari (28–31 Des), sekaligus memicu popup **Konfirmasi Pemasukan Bulanan** prematur.
3. Halaman `/settings` menampilkan `user_settings.pay_day` sebagai "Tanggal Gajian aktif" alih-alih `monthly_period.pay_day`, tanpa informasi status *pending* maupun pratinjau tanggal efektif.
4. Validasi server (`isPeriodExpired`, `validatePayDate`, `validateIncomeEditable`, `calculatePeriodDates`) memakai zona waktu runtime server (**UTC** di Cloudflare Workers), sementara browser memakai waktu lokal dan scheduler memakai `notification_preference.timezone` (default `Asia/Jakarta`).
5. Tidak adanya *partial unique index* pada `monthly_period(user_id) WHERE status = 'active'` membuka risiko *race condition* bila dua request bersamaan memicu rollover.

## Keputusan Arsitektur

1. **Single Source of Truth (`src/lib/validation/period.ts`)**:
   - Menambahkan fungsi murni bebas dependensi server: `formatDateISOInTimeZone`, `getFirstPayDateOnOrAfter`, `calculateCycleEndDate`, `previewPayDayTransition`, dan `resolvePeriodTransition`.
   - Baik `ensureActivePeriod` maupun `scheduler.ts` memakai `resolvePeriodTransition` yang identik agar tanggal siklus, pengingat H-2/H-1, dan `payday_confirm` tidak pernah berbeda.

2. **Lazy Bridge Extension (Tanpa Kolom DB Baru)**:
   - Saat pengguna menyimpan `user_settings.pay_day` baru sebelum H-1, `monthly_period` aktif **tidak** langsung dimutasi (sehingga pembatalan/perubahan ulang sebelum H-1 tidak menggeser tanggal permanen).
   - Ketika `todayISO > activePeriod.endDate`:
     - Jika kemunculan pertama `targetPayDay` pada atau setelah `activePeriod.endDate + 1` masih di masa depan (`nextPeriodStartDate > todayISO`), periode aktif **diperpanjang di tempat** (`end_date = nextPeriodStartDate - 1`, `status` tetap `'active'`).
     - Jika `nextPeriodStartDate <= todayISO`, periode lama ditutup (`'completed'`) dan periode baru dibuka mulai `nextPeriodStartDate` (atau fallback `calculateCurrentPeriodDatesFromISO` untuk *gap period* > 1 siklus penuh).
   - Status *extended bridge* dideteksi secara murni melalui perbandingan `activePeriod.endDate > calculateCycleEndDate(activePeriod.startDate, activePeriod.payDay)`.

3. **Aturan Penguncian Selama Masa Transisi**:
   - **Tanggal Gajian** di `/settings` dikunci sejak `originalEndDate` hingga periode baru dimulai, mencegah perubahan ulang yang dapat memicu penutupan mendadak.
   - **Sumber Pemasukan** di `/incomes` dan pengingat H-2/H-1 mengikuti `effectiveEndDate` dari `previewPayDayTransition`.
   - Menyimpan preferensi bahasa/tema di `/settings` tetap diizinkan saat `payDay` terkunci atau tidak berubah.

4. **Zona Waktu Kanonis**:
   - Memakai ulang `notification_preference.timezone` (ADR-0015) dengan fallback `Asia/Jakarta` (`DEFAULT_TIMEZONE`) pada `ensureActivePeriod`, `completeOnboarding`, `validatePayDate`, dan `validateIncomeEditable`.
   - Pembaruan `timezone` memanggil `invalidateActivePeriodCache(userId)`.

5. **Proteksi *Single Active Period***:
   - Menambahkan partial unique index `monthly_period_single_active_uidx` (`drizzle/0014_single_active_period_index.sql`).
   - `ensureActivePeriod` menjaga `UPDATE ... WHERE status = 'active'` dan menangkap error `UNIQUE constraint` dengan membaca ulang periode aktif pemenang secara idempoten.

## Konsekuensi & Catatan Migrasi

- **Positif**: Tidak ada lagi periode *overlap* atau siklus mini beberapa hari saat mengubah **Tanggal Gajian**; pengguna mendapat pratinjau jelas di `/settings`; batas H-1 dan rollover sinkron dengan zona waktu pengguna.
- **Migrasi Production**: Sebelum menerapkan `drizzle/0014_single_active_period_index.sql` ke database production (`takerin-db-prod`), wajib memastikan tidak ada baris ganda dengan `status = 'active'` per `user_id`.
- **Pembaruan Terkait**: Untuk modal **Konfirmasi Tanggal Gajian** (H-3 s/d H-1), *one-time override* (`next_pay_date_override`), pembaruan eager `end_date`, dan pembukaan perubahan **Tanggal Gajian** hingga akhir H-1, lihat [ADR-0017](./0017-pay-date-confirmation-gate-and-one-time-override.md). Untuk pengecualian siklus reset tanggal 1 pada **Mode Tanpa Pemasukan**, lihat [ADR-0018](./0018-no-income-mode-and-bidirectional-transitions.md).
