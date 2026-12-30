# Takerin

Aplikasi pencatat dan pengatur pengeluaran berdasarkan pemasukan bulanan. Membantu user mengalokasikan gaji ke kategori-kategori budget berbasis persentase, mencatat pengeluaran harian, dan menganalisis kebiasaan finansial tiap bulan.

## Language

**Periode Bulan (Monthly Period)**:
Satu siklus budget yang dimulai dari Tanggal Gajian user hingga satu hari sebelum Tanggal Gajian bulan berikutnya (pada **Mode Tanpa Pemasukan**, dimulai dari tanggal 1 hingga hari terakhir bulan tersebut). Setiap Periode Bulan berdiri sendiri — saldo tidak carry-over.
_Avoid_: Bulan kalender, billing cycle

**Tanggal Gajian (Pay Date)**:
Angka hari (1-31) yang menandai awal Periode Bulan baru. Ditentukan user saat onboarding (misal: 25; pada **Mode Tanpa Pemasukan** terkunci otomatis di tanggal 1). Jika bulan tidak punya tanggal tersebut (misal: 31 di Februari), fallback ke hari terakhir bulan. Boleh diubah hingga sebelum Tanggal Gajian aktif berikutnya tiba (termasuk H-1) — penundaan berlaku mulai Periode Bulan berikutnya, baik hanya sekali (*one-time override*) maupun seterusnya, dengan memperpanjang Periode Bulan berjalan hingga H-1 Tanggal Gajian baru tanpa tumpang tindih maupun siklus mini. Lihat: `docs/adr/0016-pay-date-change-bridge-extension-and-timezone-consistency.md` dan `docs/adr/0017-pay-date-confirmation-gate-and-one-time-override.md`.
_Avoid_: Start date, cycle date

**Sumber Pemasukan (Income Source)**:
Satu entri pemasukan bernama dengan jumlah nominal. User bisa punya beberapa Sumber Pemasukan (gaji, freelance, side hustle) yang dijumlahkan menjadi Pemasukan Bulanan. Hanya dapat ditambah, diubah, atau dihapus selama Periode Bulan aktif sebelum batas 1 hari sebelum Tanggal Gajian berikutnya (H-1). Setelah batas waktu tersebut atau ketika Periode Bulan berakhir, statusnya menjadi Terkunci (Locked) dan hanya bersifat ringkasan (view-only).
_Avoid_: Salary, gaji (terlalu spesifik — tidak semua pemasukan berasal dari gaji)

**Pemasukan Bulanan (Monthly Income)**:
Total dari semua Sumber Pemasukan. Menjadi basis perhitungan alokasi persentase ke setiap Kategori.
_Avoid_: Total income, budget total

**Mode Tanpa Pemasukan (No-Income Mode)**:
Mode penggunaan aplikasi bagi **Pengguna** yang belum bekerja atau belum memiliki **Pemasukan Bulanan** (`income_mode = 'no_income'`). Pengguna tetap dapat membuat dan mengelola **Kategori** kustom (tanpa pembagian persentase 100%) serta mencatat **Pengeluaran** harian dengan reset otomatis setiap tanggal 1 tanpa modal pemblokir. Dapat berpindah dua arah ke/dari mode berpemasukan kapan saja (sebelum batas H-1 saat menurunkan ke tanpa pemasukan). Lihat: `docs/adr/0018-no-income-mode-and-bidirectional-transitions.md`.
_Avoid_: Mode pengangguran, mode gratis, mode tamu

**Konfirmasi Pemasukan Bulanan (Monthly Income Confirmation)**:
Dialog pemblokir interaktif yang muncul pertama kali saat pengguna berpemasukan membuka aplikasi setelah Tanggal Gajian untuk memverifikasi atau memperbarui daftar Sumber Pemasukan pada Periode Bulan yang baru dimulai, atau beralih ke **Mode Tanpa Pemasukan**.
_Avoid_: Popup gaji, konfirmasi salary, alert gajian

**Konfirmasi Tanggal Gajian (Pay Date Confirmation)**:
Dialog pemblokir interaktif yang muncul sekali pada jendela H-3 hingga H-1 sebelum Tanggal Gajian untuk memastikan apakah jadwal tetap atau mengalami penundaan — dengan pilihan cakupan hanya gajian terdekat ini (*one-time override*) atau untuk seterusnya. Setelah dikonfirmasi sekali, dialog tidak muncul kembali hingga Tanggal Gajian tersebut tiba. Lihat: `docs/adr/0017-pay-date-confirmation-gate-and-one-time-override.md`.
_Avoid_: Popup tunda gaji, reminder gajian H-3, alert geser tanggal

**Kategori (Category)**:
Pos alokasi budget dengan nama dan persentase dari Pemasukan Bulanan. Jumlah persentase semua Kategori aktif harus selalu 100% pada mode berpemasukan (pada **Mode Tanpa Pemasukan**, persentase disembunyikan dan disimpan `0`). Setiap Kategori memiliki flag apakah termasuk Kategori Tabungan atau bukan.
_Avoid_: Pos, envelope, bucket

**Kategori Tabungan (Savings Category)**:
Kategori yang ditandai sebagai tabungan/investasi. Expense di Kategori Tabungan dianggap positif (semakin banyak terpakai = semakin baik, karena artinya uang ditabung/diinvestasi). Nonaktif sementara pada antarmuka **Mode Tanpa Pemasukan**.
_Avoid_: Investment category, saving bucket

**Dibekukan (Frozen)**:
Status Kategori yang dihapus di tengah Periode Bulan. Kategori Frozen tetap terlihat dengan saldo tersisa, tapi tidak bisa menerima Pengeluaran baru. Hilang saat Periode Bulan berakhir. Tercatat di Ringkasan Bulanan.
_Avoid_: Archived, closed, deleted

**Pengeluaran (Expense)**:
Satu entri pencatatan pengeluaran. Field: nama (wajib), nominal (wajib), Kategori (wajib), tanggal (auto-fill hari ini, bisa diubah), catatan (opsional), waktu/jam (opsional).
_Avoid_: Transaksi (terlalu umum — bisa berarti income juga), spending

**Saldo Kategori (Category Balance)**:
Sisa budget per Kategori = alokasi nominal − total Pengeluaran di Kategori tersebut. Bisa negatif (over-budget).
_Avoid_: Remaining budget, leftover

**Ringkasan Bulanan (Monthly Summary)**:
Snapshot data keuangan satu Periode Bulan yang sudah berakhir, termasuk analisis cerdas dan frasa AI yang mengomentari kebiasaan pengeluaran serta capaian tabungan pengguna dengan konteks pos Pengeluaran dominan dan berulang. Di-generate on-demand saat pengguna membuka riwayat, lalu di-cache permanen.
_Avoid_: Report, monthly report, recap

**Template Kategori (Category Template)**:
Preset konfigurasi kategori yang ditawarkan saat Onboarding (misal: 50/30/20, 6 Toples, Custom). Setiap template berisi daftar nama kategori, persentase, dan flag Kategori Tabungan. Bisa di-CRUD oleh admin melalui Admin Panel.
_Avoid_: Budget rule, preset

**Onboarding**:
Alur setup pertama kali setelah register: Set Tanggal Gajian → Input Sumber Pemasukan → Pilih Template Kategori → Customize kategori → Selesai. Termasuk tutorial dasar alur penggunaan app.
_Avoid_: Setup wizard, first-run

**Administrator (Admin)**:
Akun pengelola sistem dengan role `admin`. Ruang lingkupnya terbatas pada Admin Console (`/admin/*`) untuk mengelola template kategori, memantau metrik & kesehatan sistem, dan mengelola pengguna. Administrator tidak memiliki data keuangan pribadi (Periode Bulan, Kategori, atau Pengeluaran).
_Avoid_: Admin pengguna, super user, staff

**Pengguna (User)**:
Akun pemilik anggaran finansial dengan role `user`. Mengelola pemasukan bulanan, kategori, dan pengeluaran harian melalui dashboard utama. Tidak memiliki akses ke Admin Console.
_Avoid_: Member, nasabah, klien

**Undangan Admin (Admin Invitation)**:
Mekanisme pendaftaran akun Administrator baru melalui tautan token berbatas waktu yang dikirimkan ke email tujuan oleh Administrator yang sudah aktif dari Admin Console.
_Avoid_: Referral link, admin signup, kode aktivasi

**Kode Verifikasi (OTP)**:
Kode numerik 6 digit berbatas waktu yang dikirimkan melalui email (Resend) untuk memverifikasi kepemilikan alamat email saat pendaftaran akun, lupa kata sandi, maupun penggantian alamat email akun.
_Avoid_: Kode aktivasi, token rahasia, pin auth

**Admin Bootstrap**:
Mekanisme inisialisasi akun Administrator pertama kali melalui pendaftaran form registrasi publik saat sistem baru dipasang, di mana sistem mendeteksi kesesuaian email terhadap variabel lingkungan `ADMIN_EMAILS` dan mewajibkan verifikasi OTP sebelum hak akses admin aktif.
_Avoid_: Admin default, auto-admin, admin tanpa verifikasi

**Dukungan Pengembang (Developer Support)**:
Kanal pemberian apresiasi atau tip sukarela dari pengguna kepada pengembang aplikasi (melalui QRIS universal atau platform pihak ketiga) untuk menjaga kelangsungan layanan gratis tanpa mengubah data anggaran pengguna.
_Avoid_: Donasi wajib, langganan berbayar, paywall

**Ulasan (Review)**:
Pemberian penilaian skor bintang (1–5) dan deskripsi pengalaman pengguna atas kepuasan menggunakan aplikasi Takerin.
_Avoid_: Rating toko, ulasan belanja, bintang app store

**Umpan Balik (Feedback)**:
Penyampaian masukan spesifik berdasarkan kategori (kendala sistem, usulan fitur, atau saran umum) untuk perbaikan dan pengembangan aplikasi.
_Avoid_: Komplain, tiket bantuan, customer service, laporan insiden

**Hapus Akun (Account Deletion)**:
Tindakan permanen dan tidak dapat dibatalkan di mana seluruh identitas pengguna, sesi autentikasi, pengaturan, dan riwayat keuangan (Periode Bulan, Kategori, Pengeluaran, Sumber Pemasukan) dihapus bersih (Hard Delete) dari Cloudflare D1. Entri Ulasan dan Umpan Balik dilepaskan tautan kepemilikannya (dianonimkan) untuk menjaga wawasan pengembang tanpa menyimpan identitas pengguna. Jika pengguna mendaftar kembali dengan email yang sama, sistem memperlakukannya sebagai Pengguna baru dari awal.
_Avoid_: Deaktivasi akun, soft delete, suspend akun

**Artikel Blog (Blog Post)**:
Entri konten edukasi finansial, panduan takaran gaji, dan tips literasi keuangan publik yang dipublikasikan oleh Administrator di `/blog/*`. Disimpan dalam tabel database `blog_post` dengan dukungan Markdown terstruktur dan metadata SEO lengkap. Lihat: `docs/adr/0014-database-backed-blog-management-and-markdown-pro-editor.md`.
_Avoid_: Tulisan, berita, post biasa, thread

**Status Penerbitan (Publishing Status)**:
Siklus hidup publikasi suatu Artikel Blog: `Konsep (Draft)` (hanya terlihat oleh Administrator), `Diterbitkan (Published)` (tampil publik di `/blog`), `Terjadwal (Scheduled)` (otomatis aktif saat waktu terbit tercapai), atau `Diarsipkan (Archived)` (soft delete). Lihat: `docs/adr/0014-database-backed-blog-management-and-markdown-pro-editor.md`.
_Avoid_: State artikel, status posting

**Templat Artikel (Article Template)**:
Format kerangka struktur artikel siap pakai (seperti Panduan Finansial Bertahap, Komparasi Metode Budgeting, atau Tips Praktis) yang disediakan di antarmuka Admin untuk mempercepat penulisan artikel dengan tata letak rapi dan profesional. Lihat: `docs/adr/0014-database-backed-blog-management-and-markdown-pro-editor.md`.
_Avoid_: Preset artikel, boilerplate artikel

**Cuplikan Cerdas (Creative Snippets)**:
Blok visual interaktif siap sisip di dalam konten artikel (seperti kotak tips takaran, tabel perbandingan metode, statistik penekanan, atau kartu ajakan bertindak / CTA pendaftaran Takerin). Lihat: `docs/adr/0014-database-backed-blog-management-and-markdown-pro-editor.md`.
_Avoid_: Widget, shortcode mentah, plugin blok

**Notifikasi In-App (In-App Notification)**:
Pemberitahuan di dalam antarmuka aplikasi—meliputi *floating toast* animatif setelah aksi Pengguna maupun item persisten pada **Pusat Notifikasi**—untuk menginformasikan keberhasilan aksi, peringatan **Saldo Kategori**, capaian **Kategori Tabungan**, dan pengingat siklus **Periode Bulan**. Lihat: `docs/adr/0015-bilingual-in-app-and-web-push-notification-system.md`.
_Avoid_: Alert bar, popup iklan, snackbar generik

**Pusat Notifikasi (Notification Center)**:
Panel riwayat **Notifikasi In-App** persisten (diakses lewat ikon lonceng pada bilah atas desktop maupun mobile) yang menampilkan lencana jumlah belum dibaca, tautan aksi langsung, dan kontrol tandai telah dibaca. Lihat: `docs/adr/0015-bilingual-in-app-and-web-push-notification-system.md`.
_Avoid_: Inbox pesan, kotak masuk sistem

**Notifikasi Push (Push Notification)**:
Pemberitahuan tingkat sistem operasi (*OS-level notification*) berbasis Web Push Protocol (VAPID) dan Service Worker yang dikirim ke perangkat desktop maupun mobile terhubung meskipun tab peramban atau PWA sedang tertutup. Lihat: `docs/adr/0015-bilingual-in-app-and-web-push-notification-system.md`.
_Avoid_: SMS alert, native push berbayar

**Preferensi Notifikasi (Notification Preferences)**:
Pengaturan kendali **Pengguna** pada `/settings` untuk mengelola perangkat terhubung, pengingat harian catat **Pengeluaran**, pengingat **Tanggal Gajian**, peringatan H-1 **Terkunci**, zona waktu lokal, dan ambang batas peringatan **Saldo Kategori**. Lihat: `docs/adr/0015-bilingual-in-app-and-web-push-notification-system.md`.
_Avoid_: Setting alert, langganan spam



