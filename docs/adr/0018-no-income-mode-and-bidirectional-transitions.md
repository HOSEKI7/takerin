# 0018: Mode Tanpa Pemasukan dan Transisi Dua Arah

Dukungan penuh **Mode Tanpa Pemasukan (*No-Income Mode*)** agar **Pengguna** yang belum bekerja atau belum memiliki **Pemasukan Bulanan** tetap dapat mengelola **Kategori** kustom dan mencatat **Pengeluaran** harian dengan reset otomatis setiap tanggal 1, serta mekanisme transisi dua arah ke/dari mode berpemasukan secara atomik tanpa tumpang tindih periode maupun riwayat kosong.

## Konteks & Permasalahan

Sebelumnya, seluruh arsitektur Takerin mengasumsikan **Pengguna** selalu memiliki minimal satu **Sumber Pemasukan** (`total_income > 0`), **Tanggal Gajian** pilihan sendiri, dan alokasi persentase **Kategori** yang wajib berjumlah tepat `100%`. Hal ini menghalangi pelajar, mahasiswa, pencari kerja, atau pengguna lain yang sekadar ingin mencatat **Pengeluaran** bulanan.

Selain itu, mendeteksi status tanpa pemasukan secara implisit dari `total_income === 0` rawan menimbulkan bug karena logika fallback legacy di `ensureActivePeriod` dan `getIncomeSources` akan mewarisi `total_income` lama saat daftar `income_source` kosong.

## Keputusan Arsitektur

1. **Kolom Eksplisit `income_mode` (`drizzle/0016_add_income_mode_columns.sql`)**:
   - Menambahkan kolom `income_mode` (`'with_income' | 'no_income'`, default `'with_income'`) pada tabel `user_settings` (status aktif saat ini) dan `monthly_period` (snapshot historis per **Periode Bulan**).
   - Menjamin **Riwayat** bulan lampau tetap akurat meski **Pengguna** berganti status di bulan berjalan, serta menjaga kompatibilitas penuh dengan kebijakan **Hapus Akun** (`ADR-0012`).

2. **Siklus Reset Otomatis Tanggal 1 (*Silent Rollover*)**:
   - Pada **Mode Tanpa Pemasukan**, `pay_day` selalu `1` dan `total_income` selalu `0`.
   - Saat melewati akhir bulan kalender, `ensureActivePeriod` membuat **Periode Bulan** baru secara otomatis dengan `income_confirmed_at = now` (tanpa memicu modal pemblokir **Konfirmasi Pemasukan Bulanan**), menyalin **Kategori** aktif dengan `percentage = 0`, tidak menyalin `income_source`, dan mengirimkan toast info ringan (*"Periode Bulan baru dimulai"*).
   - Modal **Konfirmasi Tanggal Gajian (H-3 s/d H-1)** (`ADR-0017`) dinonaktifkan penuh pada mode ini.

3. **Aturan Transisi Dua Arah Tengah Bulan (`switchToNoIncomeMode` & `activateIncomeMode`)**:
   - **Periode Bulan aktif memiliki ≥ 1 Pengeluaran**: periode lama ditutup (`status = 'completed'`, `end_date = max(start_date, todayISO - 1)`) agar masuk ke **Riwayat** secara utuh tanpa tumpang tindih tanggal; periode baru dimulai `todayISO` dengan **Pengeluaran** mulai dari `Rp 0`.
   - **Periode Bulan aktif belum memiliki Pengeluaran (`0`)**: dikonversi langsung di tempat (*in-place*) agar menu **Riwayat** tidak terisi periode kosong.
   - `switchToNoIncomeMode` mempertahankan flag `isSavings` pada baris **Kategori** di database agar mudah dipakai kembali saat **Pengguna** kembali berpemasukan, sementara UI menyembunyikannya selama `no_income`.
   - Di `/incomes`, peralihan ke **Mode Tanpa Pemasukan** tetap mengikuti batas penguncian H-1 (`ADR-0009`); setelah H-1, **Pengguna** dapat memilih *"Belum mempunyai pemasukan?"* pada **Konfirmasi Pemasukan Bulanan** keesokan harinya.

4. **Adaptasi Menyeluruh Antarmuka, AI, PDF, & Notifikasi**:
   - **Onboarding**: Pilihan *"Belum mempunyai pemasukan"* tersedia sejak Langkah 1 dengan alur ringkas 2 langkah tanpa input **Tanggal Gajian**, **Sumber Pemasukan**, persentase, maupun **Kategori Tabungan**.
   - **Modal Konfirmasi Pemasukan Bulanan (`ADR-0008`)**: Diperluas dengan opsi sekunder *"Belum mempunyai pemasukan?"* dan langkah konfirmasi inline sebelum berpindah mode.
   - **Kategori**: Validasi server membaca `income_mode` otoritatif langsung dari `monthly_period` di D1; pada `no_income`, hanya nama kategori yang divalidasi (`percentage = 0`, tanpa syarat total `100%`).
   - **Dashboard, Pengeluaran, & Riwayat**: Menyembunyikan saldo minus (`-Rp ...`), peringatan 80%, banner *over-budget*, persentase alokasi, dan badge **Kategori Tabungan** saat `no_income`.
   - **AI Summary & PDF Export**: Prompt AI dan tata letak PDF bercabang khusus untuk `no_income` (fokus pada total **Pengeluaran**, **Kategori** dominan, pengeluaran berulang, dan tips hemat suportif).
   - **Notifikasi & Scheduler**: Hanya pengingat harian catat **Pengeluaran** (`daily_reminder`) dan pembaruan blog yang aktif pada `no_income`; `budget_warning`, `budget_exceeded`, `savings_goal`, `payday_confirm`, `h_minus_two_lock`, dan `h_minus_one_lock` dinonaktifkan.

## Relasi dengan ADR Sebelumnya

- Memperbarui [ADR-0008](./0008-monthly-income-confirmation-gate.md): memperbolehkan opsi *"Belum mempunyai pemasukan?"* di modal konfirmasi.
- Memperbarui [ADR-0009](./0009-per-period-income-management-and-h-minus-one-lock.md): mengizinkan penghapusan seluruh **Sumber Pemasukan** sebelum H-1 untuk beralih ke **Mode Tanpa Pemasukan**.
- Memperbarui [ADR-0016](./0016-pay-date-change-bridge-extension-and-timezone-consistency.md) & [ADR-0017](./0017-pay-date-confirmation-gate-and-one-time-override.md): **Tanggal Gajian** terkunci di `1` dan modal H-3..H-1 dinonaktifkan selama `no_income`.

## Konsekuensi

- **Positif**: Takerin dapat digunakan lebih luas oleh pengguna yang belum berpemasukan, tanpa angka minus membingungkan, dan tanpa merusak integritas historis saat status finansial berubah.
- **Catatan Migrasi**: Terapkan `drizzle/0016_add_income_mode_columns.sql` (setelah `0014` dan `0015`) pada database lokal dan production (`takerin-db-prod`).
