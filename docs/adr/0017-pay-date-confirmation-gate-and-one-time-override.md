# 0017: Modal Konfirmasi Tanggal Gajian (H-3 s/d H-1) dan Penyesuaian Satu Kali

Penerapan dialog modal pemblokir **Konfirmasi Tanggal Gajian (*Pay Date Confirmation*)** pada jendela **H-3 hingga H-1** sebelum **Tanggal Gajian** yang akan datang untuk memastikan apakah jadwal penggajian tetap atau mengalami penundaan — lengkap dengan pilihan cakupan **hanya gajian terdekat ini** (*one-time override*) atau **untuk seterusnya** (*recurring change*).

## Konteks & Permasalahan

Sebelumnya, **Konfirmasi Pemasukan Bulanan** (`ADR-0008`) baru muncul setelah `ensureActivePeriod` melakukan rollover otomatis pada Hari H. Apabila gaji pengguna mengalami penundaan (misalnya dari tanggal `1` mundur ke tanggal `5`), rollover tetap terjadi prematur pada tanggal `1`.

Audit arsitektur sebelum implementasi mengidentifikasi lima kendala utama:
1. **Konflik dengan penguncian H-1 (`ADR-0009`, `ADR-0016`)**: Sebelumnya `validatePayDate` mengunci perubahan **Tanggal Gajian** mulai pukul `00:00` di H-1, sehingga bertabrakan dengan jendela modal H-3 s/d H-1.
2. **Ketiadaan penyimpanan *one-time override* & status konfirmasi**: `user_settings.pay_day` hanya menyimpan tanggal rutin permanen; menyalahgunakannya untuk penundaan satu kali akan merusak siklus berikutnya.
3. **Ambiguitas input angka `1–31` lintas bulan**: Untuk penyesuaian sekali, angka `30` di tanggal `29 Des` ambigu antara `30 Des` atau `30 Jan`.
4. **Bug idempotensi `eventKey` pada `scheduler.ts`**: `lock_h2:${effectiveStartDate}` dan `lock_h1:${effectiveStartDate}` tidak menyertakan `effectiveEndDate`, sehingga bila pengguna menunda gajian setelah notifikasi H-2/H-1 lama terkirim, peringatan H-2/H-1 baru akan diam-diam dilewati.
5. **Onboarding di H-3 s/d H-1**: Pengguna baru yang mendaftar pada H-3 s/d H-1 akan langsung ditodong modal atas tanggal yang baru saja dipilih jika siklus pertama tidak ditandai terkonfirmasi.

## Keputusan Arsitektur

1. **Dua Kolom Nullable pada `monthly_period` (`drizzle/0015_add_pay_date_confirmation_columns.sql`)**:
   - `pay_date_confirmed_for` (`text`, `YYYY-MM-DD`): tanggal gajian terdekat yang sudah dikonfirmasi.
   - `next_pay_date_override` (`text`, `YYYY-MM-DD`): tanggal mulai siklus berikutnya khusus satu kali tanpa menyentuh `user_settings.pay_day`.
   - Tidak memerlukan tabel baru sehingga kebijakan **Hapus Akun** (`ADR-0012`) otomatis tetap aman dan kedua kolom otomatis ter-reset saat rollover periode baru.

2. **Penyelarasan Batas Waktu H-1**:
   - **Tanggal Gajian** (modal maupun `/settings`) kini dapat disesuaikan hingga **akhir H-1** (`todayISO < nextPeriodStartDate`), kecuali saat masa perpanjangan transisi sudah melewati `originalEndDate` (`todayISO > originalEndDate`) di mana hanya penyesuaian *one-time override* yang tetap terbuka.
   - **Sumber Pemasukan** (`/incomes`) tetap mengikuti penguncian **effective H-1** (`todayISO >= effectiveEndDate` dari `ADR-0009`), namun otomatis ikut bergeser ketika Tanggal Gajian ditunda.

3. **Arah Perubahan, Format Input & Batas Rentang**:
   - Rilis ini fokus mendukung **penundaan (mundur)** untuk mempertahankan invarian `ADR-0016` (*never truncates active period*). Percepatan (memajukan tanggal) ditunda hingga terdapat desain penanganan Pengeluaran pasca-tanggal potong.
   - **Hanya gajian terdekat ini (`delay_once`)**: `<input type="date">` (`YYYY-MM-DD`), rentang **`max(upcomingPayDate, todayISO) + 1 hari`** s/d **`baseUpcomingPayDate + 20 hari`** (mencegah siklus berikutnya menjadi siklus mini di bulan pendek seperti Februari). Saat rollover terjadi, `monthly_period.pay_day` periode baru tetap memakai `user_settings.pay_day` rutin.
   - **Untuk seterusnya (`delay_forever`)**: input angka `1–31` dengan pratinjau tanggal efektif (*clamped* otomatis di bulan pendek), memperbarui `user_settings.pay_day` dan membersihkan override.

4. **Eager Update `monthly_period.end_date` & Anchor Revert Aman**:
   - Saat penundaan disimpan (dari modal maupun `/settings`), `monthly_period.end_date` langsung diperbarui secara eager agar Dashboard, `/incomes`, dan `/settings` seketika konsisten.
   - Selama `todayISO <= originalEndDate`, `previewPayDayTransition` menghitung anchor perubahan rutin dari `originalEndDate + 1` agar pembatalan/koreksi balik (mis. `1 → 5 → 1`) tetap kembali ke `originalEndDate` tanpa melompati bulan.

5. **Modal Blocking Terpadu, Pengecualian Rute & Prioritas**:
   - Komponen `PayDateConfirmationModal.svelte` bersifat *blocking* penuh (`role="alertdialog"`, tanpa tombol X/ESC/backdrop dismiss, `inert` app shell, `beforeNavigate` dicegat) dengan alur 2-state (1-klik *"Ya, tetap tanggal ini"* atau *"Ada penyesuaian / ditunda"*).
   - Ditunda (tidak memblokir) pada rute `/expenses/new`, `/expenses/[id]/edit`, dan `/settings`.
   - Prioritas deterministik di `src/routes/(app)/+layout.svelte`: `showIncomeGate > showPayDateGate > isFeedbackModalOpen`.
   - Handler terpusat di `src/lib/server/actions/confirm-pay-date.ts`, didaftarkan sebagai action `confirmPayDate` di `src/routes/(app)/dashboard/+page.server.ts`.

6. **Perbaikan Scheduler Notifikasi**:
   - `eventKey` peringatan H-2 & H-1 kini menyertakan `effectiveEndDate` (`lock_h2:${effectiveStartDate}:${effectiveEndDate}` dan `lock_h1:${effectiveStartDate}:${effectiveEndDate}`), serta copy disesuaikan agar akurat menyebut penguncian **Sumber Pemasukan**.
   - Penambahan notifikasi Web Push khusus H-3 serta tombol *"Gajian belum masuk / ditunda"* di modal Hari H dicatat sebagai pengembangan opsional lanjutan.

7. **Onboarding Guard**:
   - `completeOnboarding` langsung mengisi `payDateConfirmedFor = addDaysISO(endDate, 1)` pada periode pertama agar pengguna baru di H-3 s/d H-1 tidak langsung ditodong modal konfirmasi.

## Konsekuensi & Catatan Migrasi

- **Positif**: Mencegah rollover prematur saat gajian tertunda, mendukung penundaan sekali pakai maupun permanen tanpa merusak jadwal rutin, memperbaiki bug `eventKey` di scheduler, dan menjaga konsistensi lintas perangkat via D1.
- **Migrasi D1**: Terapkan `drizzle/0015_add_pay_date_confirmation_columns.sql` (setelah `0014_single_active_period_index.sql`) pada database lokal dan production.
- **Pembaruan Terkait**: Modal **Konfirmasi Tanggal Gajian** dinonaktifkan penuh pada **Mode Tanpa Pemasukan**, lihat [ADR-0018](./0018-no-income-mode-and-bidirectional-transitions.md).
