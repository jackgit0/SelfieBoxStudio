# SelfieBox Studio

```
frontend/  index.html · img/ (aset dari Figma) · ARCHITECTURE.md (struktur MVC, cara menambah halaman)
           css/  tokens.css · base.css · components.css · pages/ (landing, booking, account, session, admin)
           js/   main.js (titik masuk) · config.js (API, Google Drive, kontak CS)
                 core/ (router, store, html, events, render, format) · models/ · views/ · components/
                 controllers/ (Booking, Payment, Studio, AdminBooking, Auth, Account, Package, PhotoSession, Gallery, Landing, Admin)
           tests/ (tes unit node --test, tanpa browser)
backend/   server.js (REST API + file statis) · db.js (skema + migrasi) · mailer.js (SMTP) · seed.json
           reset-admin.js · reset-db.js · seed-demo.js · seed-session.js · test.js · test-admin.js · test-v3.js · test-v4.js
           test-admin-studio.js · test-admin-session.js · test-admin-booking.js (fitur admin studio, sesi, booking)
           test-imk.js (lingkup IMK: tanpa onboarding/promo/add-on, Pilihan Paket, popup booking, Ringkasan Studio, Akses Ditolak)
           test-kiosk.js (check-in admin dan Session Assistant di tablet studio; jam server digeser lewat TEST_CLOCK_OFFSET_MS)
           test-seed-session.js (lingkungan demo Session Assistant: seed:session)
           test-seed-demo.js (seed:demo DEMO_DATA=1: foto Galeri, pose, gambar properti/studio, riwayat Dashboard)
docs/      openapi/ (spesifikasi REST API, lihat docs/openapi/README.md) · sitemap/ (sitemap IMK untuk DUMA, lihat docs/sitemap/sitemap.md)
```

Frontend memakai struktur MVC dengan modul ES (HTML/CSS/JS murni, tanpa build step); strukturnya dijelaskan di [`frontend/ARCHITECTURE.md`](frontend/ARCHITECTURE.md). Kode `frontend/js/` dirapikan dengan Prettier (`cd frontend && npm run format`, lewat `npx` tanpa dependensi terpasang).

## Menjalankan
Node.js >= 22.5 (tanpa `npm install`).
```
cd backend
cp .env.example .env      # isi JWT_SECRET, SMTP_*, dst. (dibaca otomatis)
npm start                 # http://localhost:3000
npm test                  # = node test.js
```
File tes lain dijalankan langsung dengan node (tiap file menyalakan server sendiri dengan database sementara):
```
for f in test-admin test-v3 test-v4 test-admin-studio test-admin-session test-admin-booking test-imk test-kiosk test-seed-session test-seed-demo; do node --disable-warning=ExperimentalWarning $f.js || break; done
```
Tes unit frontend (dari folder aplikasi, tanpa server atau browser):
```
node --test "frontend/tests/**/*.test.js"
```
Database lama (`snapia.db`) otomatis dimigrasi saat server dinyalakan; data tidak hilang.

### Akun demo
Akun untuk presentasi tidak ditulis di repo; isinya ada di `backend/.env.demo` (tidak di-commit).
```
cd backend
cp .env.demo.example .env.demo   # isi DEMO_ADMIN_*, (opsional) DEMO_CUSTOMER_*, dan DEMO_DATA
npm run seed:demo                # buat/perbarui akun admin + customer demo di database server
```
Boleh dijalankan berulang (akun yang ada diperbarui, password diatur ulang, kunci akun dibuka). Admin demo tidak diminta mengganti password. Jika dijalankan sebelum server pertama kali menyala, akun bawaan `adminstudio`/`admin123` tidak dibuat.

Dengan `DEMO_DATA=1` ikut dibuat: 7 customer contoh (`@selfiebox.test`, password sama dengan customer demo), booking di setiap status (Terbayar, Menunggu Pembayaran, Selesai, Dibatalkan dengan refund berhasil / gagal / kedaluwarsa / oleh admin) dengan tanggal relatif ke hari ini, riwayat booking selesai (satu per hari pada 7 hari terakhir, hari ini hanya slot yang sudah lewat, dan 10 lagi pada hari -8 s.d. -60) agar grafik Dashboard terisi, 3 item keuangan, properti contoh per studio (Kalung Mutiara dan Rompi Denim, Jumlah berbeda per studio), dan sesi studio contoh tiap jam 09.00-17.50 untuk hari ini sampai 6 hari ke depan di setiap studio (booking aktif yang jadwalnya cocok ditautkan ke sesinya), dan **satu sesi yang bisa langsung di-check-in**: booking customer demo yang terbayar di slot jam ini, belum check-in (sama dengan `seed:session` di bawah; di luar jam sesi 08.00-20.50 hanya dicetak peringatan). Booking milik akun-akun demo itu dihapus lalu dibuat ulang setiap kali dijalankan; data customer lain tidak disentuh. Booking "Menunggu Pembayaran" otomatis batal 15 menit setelah seed, jadi jalankan ulang tepat sebelum demo.

Gambar demo (hanya lewat `seed:demo` dengan `DEMO_DATA=1`; `seed.json` dan `db.js` tetap memakai placeholder):
- **Galeri**: setiap sesi selesai 25 hari terakhir mendapat sekitar 1,5 × jumlah foto paket (Basic 6, Standard 12, Premium 18, Signature 24; batas tablet 2 ×), disalin dari `backend/demo-assets/photos/<1-2|3-4|5>/` sesuai ukuran studio ke `uploads/` (satu berkas per foto, `<id sesi>-demo-<n>.jpg`), diambil beruntun 3 foto per pose sehingga Galeri menampilkannya sebagai kelompok foto mirip. Sesi selesai terbaru customer demo belum dipilih (untuk mendemokan pilih untuk dicetak, favorit, Konfirmasi Pilihan); yang lebih lama sudah dipilih sesuai kuota, 3 favorit, dan dikonfirmasi (unduh, Mode Hapus). Saat dijalankan ulang, foto lama akun demo beserta berkasnya dihapus dulu.
- **Pose**: 12 foto `frontend/img/pose-<1|2|3>-0<n>.jpg` (4 per jumlah orang, potret 3:4) menggantikan pose placeholder; pose unggahan admin dibiarkan. Tablet hanya menampilkan pose 1-2 orang, utuh di kotak Pose Rekomendasi.
- **Properti dan studio**: 20 properti seed mendapat `frontend/img/prop-<nama>.jpg` bila belum bergambar; Studio Anggrek memakai `studio-3.jpg` bila masih bergambar bawaan. Gambar pilihan admin tidak ditimpa.
- Asal gambar: `backend/demo-assets/CREDITS.md`.

Password di `.env.demo` yang berisi `#` harus diberi tanda kutip (`DEMO_ADMIN_PASS="..."`), karena `#` tanpa kutip dibaca sebagai awal komentar.

#### Demo Session Assistant (lokal)
Untuk mendemokan check-in dan tablet studio tanpa membuat dan membayar booking dulu:
```
cd backend
npm run seed:demo                # akun admin + customer demo; dengan DEMO_DATA=1 sudah termasuk sesi yang bisa di-check-in
npm run seed:session             # hanya sesi itu: booking customer demo yang terbayar di slot jam ini, belum check-in
npm run seed:session -- --checkin   # sama, tetapi langsung sudah check-in (tablet langsung siap)
npm start
```
`seed:session` memakai slot jam ini bila sisanya minimal 15 menit, selain itu slot jam berikutnya (Mulai Sesi aktif paling awal 60 menit sebelum jam slot), dan berhenti dengan pesan di luar jam sesi 08.00-20.50. Studio dan paket diatur dengan `DEMO_SESSION_STUDIO` dan `DEMO_SESSION_PACKAGE` (id) di `.env.demo`; kosong = studio pertama yang slotnya kosong dan paket aktif pertama. Bila slot sudah dipakai booking lain atau sesi demo yang sudah selesai, ganti `DEMO_SESSION_STUDIO` atau tunggu jam berikutnya. Boleh dijalankan berulang (booking di slot yang sama dipakai lagi).

Alurnya sama dengan sesi customer sungguhan: Admin → Booking → klik baris booking itu → **Check-in** (dilewati dengan `--checkin`) → Admin → Studio → ikon mata → **Mulai Sesi** → ambil foto → Akhiri Sesi (password admin). Fotonya masuk ke **Galeri** customer demo (masuk sebagai `DEMO_CUSTOMER_EMAIL`) untuk dipilih, ditandai favorit, dihapus, dan diunduh. Catatan: `seed:demo` dengan `DEMO_DATA=1` menghapus semua booking customer demo, termasuk sesi demo dan fotonya, lalu membuat sesi demo baru yang belum check-in.

### Reset database (lokal)
```
cd backend
npm run db:reset                 # minta konfirmasi, hapus database + isi uploads/ media/ outbox/, isi ulang seed.json
npm run db:reset -- --demo       # sekaligus jalankan seed:demo
npm run db:reset -- --yes --keep-files   # tanpa konfirmasi, berkas unggahan tidak dihapus
```
Matikan server dulu (script menolak jika server masih jalan di `PORT`). Semua customer, booking, pembayaran, galeri, dan akun admin hilang; data awal (paket, studio, properti, pose) dibuat ulang.

## UI (mengikuti file Figma IMK)
Font Poppins, warna biru `#506fce` + oranye `#f28800`. Desktop: navbar atas (Beranda · Paket · Booking · Galeri). Mobile: top bar + bottom bar dengan empat menu yang sama. **Paket** membuka Pilihan Paket (`/packages`), juga untuk tamu.
Alur customer: Landing -> Beranda (Jelajahi Studio + Filter Jadwal) -> Studio (Properti, hanya tampilan) -> **Pesan Sekarang** -> Pilih Tanggal & Waktu (1/2) -> Paket & Pembayaran (2/2) -> **Bayar Sekarang** -> bayar -> Studio Berhasil Direservasi.
Kartu studio di Jelajahi Studio dan kartu Detail Studio berwarna putih dengan garis abu tipis seperti kartu paket. Setiap kartu studio menampilkan **semua** slot kosong dalam rentang jam Dari/Sampai sebagai chip dalam satu baris yang bisa digeser ke samping (tanpa batas tiga chip, scrollbar disembunyikan). Di Detail Studio, tab Properti (Semua dan tiap kategori) berupa teks dengan garis bawah biru seperti Figma; klik tab **menggulir** ke kategori itu (bukan menyaring), setiap kategori mulai di baris baru, bilah tab menempel di bawah navbar, dan garis bawah mengikuti posisi gulir.
Dari menu **Paket** atau **Lihat semua paket** di Beranda, pelanggan membuka **Pilihan Paket** (kartu paket, lencana "Paling Favorit" untuk paket aktif yang paling banyak dibayar). Halaman ini hanya informasi: paket dipilih di langkah Paket & Pembayaran saat booking.
**Tamu** (belum login) boleh membuka Beranda, Detail Studio, Pilihan Paket, dan mengisi form booking sampai melihat total; login diminta saat menekan Bayar Sekarang (popup **Belum Login**), lalu booking dilanjutkan di Paket & Pembayaran dengan studio, sesi, dan paket yang sama. Booking Saya, Galeri, Sesi, dan Akun tetap perlu login.
Galat Create Booking tampil sebagai **popup** sesuai frame Figma: Input Tidak Valid (belum pilih tanggal/sesi), Sesi Tidak Tersedia (sesi lewat atau studio tidak tersedia), Paket Tidak Ditemukan / Paket Foto Tidak Ditemukan (paket nonaktif, dengan daftar paket pengganti), Maaf, Sesi Sudah Dibooking, dan Belum Login. Reschedule memakai popup yang sama.
Booking Saya (Mendatang/Riwayat) -> Detail -> Reschedule / Batalkan -> Refund Berhasil / Gagal. Detail Booking juga menampilkan status sesi foto (petunjuk check-in, sudah check-in, sisa waktu, lalu tautan Galeri). Akun: Ubah Profil, Riwayat Pembayaran (Kwitansi Digital), Keluar.
Admin: Dashboard, Pengguna (daftar + panel Detail Pengguna + Ubah), Studio (Detail Studio + Detail Sesi + ikon mata untuk Session Assistant di tablet studio), Booking (daftar + panel Detail Booking + Check-in), Properti, Pose, Transaksi, Paket & Diskon (paket + diskon utama).

## Konfigurasi frontend (`frontend/js/config.js`)
`API_BASE` (backend terpisah), `GOOGLE_CLIENT_ID` (Google Drive; tidak dipakai lagi oleh sesi foto karena foto diambil di tablet studio), `CS_WA` / `CS_EMAIL` (tombol Customer Service dan Panggil Staff).

## Akun
- **Customer**: login email + password. Lupa sandi / Ubah sandi -> tautan dikirim ke email.
- **Admin**: masuk lewat form yang sama dengan customer, isi **username** admin (bukan email) di kolom "Email atau username"; setelah masuk langsung ke panel admin. Akun admin disimpan di **database** (tabel `admin`, password di-hash scrypt + salt), bukan di kode — lihat bagian Keamanan admin.

## Aturan penting
- Sesi 50 menit per jam, 08.00-20.50 (WIB, `TZ_OFFSET_MIN`).
- Total = biaya studio + paket (setelah diskon utama). Tidak ada kode promo dan tidak ada add-on: properti studio hanya ditampilkan (kategori + jumlah) dan boleh dipakai tanpa biaya.
- Harga bisa dilihat tamu (`POST /api/quote` publik); membuat booking (`POST /api/bookings`) perlu login customer.
- Pembatalan: refund otomatis bila >= `REFUND_MIN_HOURS` jam sebelum sesi; jika lebih dekat, refund gagal dan uang tetap dihitung sebagai pendapatan.
- Pembatalan oleh admin (langsung, lewat ubah status, atau karena studio/sesi/booking dihapus) selalu refund 100%.
- **Properti milik satu studio** (`property.studio_id`): properti yang sama di dua studio adalah dua baris, masing-masing dengan Jumlah sendiri. Nama tidak boleh sama dalam satu studio (huruf besar/kecil dan spasi tepi diabaikan; API menjawab 409 "Properti dengan nama ini sudah ada di studio ini"), di studio lain boleh. Detail Studio pelanggan dan pilihan background di Session Assistant hanya menampilkan properti studio itu; properti studio yang dihapus ikut tersembunyi. Data awal (`seed.json` + `db.js`) dibagi per tema: Mawar (Classic dan Minimalis, misalnya Tirai Hitam dan Putih Polos, plus Tirai Merah dan Topi Klasik), Melati (Retro dan Y2K, plus Topi Sport dan Kacamata Aviator), Anggrek (Taman, plus baris sendiri untuk Tirai Hitam, Putih Polos, Topi Klasik, dan Kacamata Aviator). Database lama dimigrasi sekali (`property_studio_v1`): setiap properti tanpa studio diberikan ke studio pertama dan disalin ke setiap studio lain yang belum dihapus.
- Properti dengan Qty 0 tampil "Habis". Gambar studio/properti/pose diunggah admin (disimpan di `backend/media`, diperkecil di browser).
- **Pose** = foto contoh + jumlah orang (tanpa nama). Foto wajib saat menambah; saat mengubah, foto lama tetap bila tidak diganti. Data awal memakai satu foto placeholder warna datar (`frontend/img/pose-placeholder.jpg`) yang diganti admin lewat unggah. Session Assistant di tablet studio menampilkan fotonya di kartu Pose Rekomendasi. Halaman Pose admin tampil seperti Properti: tab per jumlah orang, kartu foto, panel **Detail Pose** di kanan (klik kartu membukanya; foto, Jumlah orang, **Simpan** dan ikon hapus), kartu **+** / tombol **Tambah** membuka **Pose Baru**.

## Fitur admin studio, sesi, dan booking
- **Lihat dulu, ubah setelah Ubah**: di panel admin, data (Paket, Diskon utama, Detail Studio, Detail Booking) tampil hanya-baca. Tombol **Ubah** membuka form satu record dengan **Simpan** dan **Batal**; menambah lewat tombol **+ Tambah …** (paket, item rekap). Hanya satu form terbuka: membuka record lain atau meninggalkan halaman membuang isian yang belum disimpan. Simpan yang gagal membiarkan form terbuka dengan isiannya.
- **Tambah studio** dua langkah: form "Detail Studio Baru" (nama dan gambar wajib di form; nama tidak boleh sama dengan studio lain) -> **Lihat Ringkasan** -> kartu **Ringkasan Studio** (semua isian + gambar) dengan **Ubah** atau **Simpan Studio**. Bila server menolak (misalnya nama dipakai studio yang baru ditambahkan admin lain), form terbuka lagi dengan isian utuh. Ubah studio tetap satu langkah. API tidak mewajibkan gambar (default `/img/studio-2.jpg`).
- **Properti** (mengikuti Figma "Admin - Properti"): judul "Daftar Properti (n)", tab per kategori dengan jumlahnya, saringan **Semua studio** / per studio, kisi kartu (nama, Qty, nama studio), kartu **+** dan **+ Tambah**, dan panel kanan yang selalu terbuka pada kartu pertama tab aktif: foto, Nama, Kategori, Jumlah, Studio, **Simpan** (atau **Tambah** untuk properti baru) dan hapus. Studio wajib dipilih; galat simpan tampil di panel. Di Admin -> Studio, studio yang dibuka punya bagian **Properti** (di antara Detail Studio dan Detail Sesi) berisi kartu properti studio itu saja dan kartu **+**; formnya terbuka di bawah kisi dengan Studio tetap studio itu, plus **Batal**.
- **Akses Ditolak**: bila API admin menjawab 403 "Hanya admin" (misalnya token bukan admin), panel admin menampilkan dialog **Akses ditolak** (Kembali ke Beranda / Masuk sebagai Admin) setelah sesi dihapus, termasuk saat halaman admin dimuat ulang. Customer yang membuka tampilan admin tetap diarahkan ke Beranda tanpa dialog.
- **Studio**: tanpa alamat (alamat usaha satu, di `STUDIO_ADDRESS` pada `config.js`). Status tidak diatur admin: **Tersedia** bila masih ada slot per jam yang kosong dan belum lewat dalam 14 hari ke depan, selain itu **Tidak tersedia** (disembunyikan dari customer). Nama unik, daftar menampilkan status, jumlah slot kosong, biaya, dan jumlah sesi. Hapus studio = soft delete: admin melihat dampaknya (jumlah sesi, booking aktif, total refund) dan mengonfirmasi; booking aktif dibatalkan, di-refund 100%, dan customer menerima email. Studio dengan sesi foto yang sedang berjalan tidak bisa dihapus.
- **Sesi studio** (panel "Detail Sesi" di tiap studio): kalender bulanan, tambah sesi (tanggal, jam mulai-selesai, bisa diulang 1-30 hari), ubah, dan hapus. Seperti Google Calendar, menggeser jam Mulai ikut menggeser jam Selesai dengan lama sesi yang sama (Selesai tetap bisa diubah sendiri). **Pilih** menghapus beberapa sesi sekaligus (boleh dari beberapa tanggal, ada "Pilih semua hari ini"); **Hapus berulang** menghapus setiap sesi yang seluruhnya berada di rentang jam itu pada tanggal itu dan 1-30 hari berikutnya (padanan Berulang saat menambah). Keduanya selalu menampilkan dampaknya dulu (jumlah sesi, tanggal, booking aktif, total refund); sesi yang sedang berlangsung dilewati (`POST /api/admin/studios/:id/sessions/delete`). Sesi tidak boleh bertabrakan di studio yang sama. Sesi yang tertaut booking aktif berstatus terisi; ubah/hapus meminta konfirmasi lalu mengirim email ke customer (hapus = batal + refund 100%). Customer belum membooking sesi ini; booking masih memakai slot per jam.
- **Booking** (panel "Detail Booking"): data customer, jadwal, paket, status, pembayaran, invoice, dan rincian biaya. **Ubah**: paket hanya sebelum dibayar (total dihitung ulang: biaya studio + paket setelah diskon utama); status hanya maju (Menunggu Pembayaran → Dibatalkan; Terbayar → Sesi Berjalan / Selesai / Dibatalkan dengan refund 100%; Sesi Berjalan → Selesai). **Hapus**: selalu dengan konfirmasi; booking terbayar di-refund dulu, bila refund gagal booking dipertahankan sebagai Dibatalkan dengan "Refund gagal"; booking yang sedang/sudah berjalan atau yang refundnya gagal tidak bisa dihapus. Customer menerima email untuk setiap perubahan.
- **Label status di layar** mengikuti rancangan revisi, nilai yang disimpan tetap: booking Terbayar tampil **Akan Datang**, Sesi Berjalan tampil **Berlangsung** (juga di email perubahan status); pembayaran paid **Berhasil**, pending **Menunggu**, batal **Kedaluwarsa** (atau **Dibatalkan** bila booking belum dibayar dibatalkan dengan alasan), refunded **Dana Dikembalikan**, refund_failed **Pengembalian Dana Gagal**. Booking terbayar yang sudah check-in hanya berlabel **Sudah check-in** di daftar. Pemetaan: `statusLabel` dan `paymentLabel` di `frontend/js/models/booking.js`, `statusLabel` di `backend/server.js`.
- **Check-in** (panel Detail Booking): pelanggan datang ke meja depan, admin menekan **Check-in** pada booking Terbayar, hanya pada hari sesi sampai slot berakhir. Status tetap Terbayar dengan tanda "Sudah check-in"; sejak itu pelanggan tidak dapat membatalkan atau menjadwal ulang.
- **Session Assistant di tablet studio**: tiap studio punya tablet yang masuk sebagai admin dan terhubung ke kamera studio. Ikon mata pada baris studio di Admin -> Studio membuka layar penuh tanpa sidebar (`/admin/studios/:id/live`): layar tunggu (booking berikutnya, **Muat ulang**, pilihan kamera bila ada lebih dari satu, disimpan per studio di browser tablet) -> **Mulai Sesi** (hanya untuk booking yang sudah check-in, paling awal 60 menit sebelum jam slot dan setelah slot booking sebelumnya di studio itu berakhir) -> layar sesi sesuai Figma "camera preview": kamera dengan nama studio dan sisa waktu, kartu **TIMER** 3/5 detik (hitung mundur 3·2·1 dengan bunyi sebelum foto), **Ambil Foto**, **Ganti Background** (Figma "background": kisi background dari properti studio itu, **PILIH**; disimpan di tablet saja), Pose Rekomendasi, **Panggil Staff** (popup kontak CS), **Akhiri Sesi**. Timer = durasi paket, tetapi tidak melewati akhir slot. **Akhiri Sesi** dan **Keluar** meminta password admin. Foto tersimpan di booking pelanggan dan tampil di Galeri akunnya; tidak ada lagi pengiriman ke Google Drive dari sesi foto. Mode Staf (PIN) dihapus.
- Tindakan yang berdampak pada booking memakai dialog konfirmasi; API membalas 409 `needs_confirm` beserta `impact` sampai dipanggil ulang dengan `?confirm=1`. Email dikirim lewat SMTP (`SMTP_*`), atau ditulis ke `backend/outbox/` bila `SMTP_HOST` kosong.

## Homepage (sebelum login)
Halaman utama satu halaman gulir dengan navbar (Beranda, Tentang, Fasilitas, Keterangan, Kontak, Masuk, Daftar Sekarang): hero, tentang studio, fasilitas (studio, properti, fitur), cara booking, paket & harga, informasi penting, formulir Kontak, dan footer. Data studio/properti/paket diambil dari database sehingga ikut berubah saat admin mengeditnya. Formulir kontak dikirim ke email `CONTACT_EMAIL` (atau `MAIL_FROM`/`SMTP_USER`). Tombol **Lihat Studio** (hero dan menu mobile), **Lihat Studio & Jadwal**, kartu studio, dan **Lihat semua paket** membuka Beranda/Detail Studio/Pilihan Paket tanpa login.

## Keamanan admin
- Akun admin ada di tabel `admin`; `ADMIN_USER`/`ADMIN_PASS` hanya dipakai **sekali** untuk membuat akun awal bila tabel masih kosong. Jika tidak diisi, dibuat `adminstudio` / `admin123` dan **wajib diganti saat login pertama** (seluruh fitur admin lain diblokir di server sampai password diganti).
- Password baru minimal 8 karakter (huruf + angka). Mengganti password mencabut semua sesi admin lama.
- 5x salah login -> akun terkunci 15 menit. Respons login sama untuk username salah/password salah.
- Lupa password / akun terkunci: `cd backend && node reset-admin.js <username> <password-baru>`.
- Kelola dari panel: menu **Akun Admin** (ganti username/password).
- Akun demo untuk presentasi: lihat bagian **Akun demo** (`npm run seed:demo`).
