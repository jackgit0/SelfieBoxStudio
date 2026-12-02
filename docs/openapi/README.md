# Spesifikasi OpenAPI

`openapi.json` (OpenAPI 3.1.0) mendeskripsikan seluruh REST API di `backend/server.js`: 82 operasi pada 62 path, dikelompokkan dalam 19 tag (customer dan admin).

Spesifikasi ini ditulis dari **kode yang berjalan sekarang**, bukan dari desain APS yang direvisi. Jadi biaya studio, status booking berbahasa Indonesia (`Menunggu Pembayaran`, `Terbayar`, ...), refund yang hanya berhasil 2 jam sebelum sesi, dan reschedule ke studio lain tercatat apa adanya. Bila perilaku server berubah, perbarui spesifikasinya juga.

## Melihat

- Tempel isi `openapi.json` di <https://editor.swagger.io>, atau impor ke Apidog / Postman / Insomnia.
- Redocly (tanpa memasang apa pun di proyek): `npx @redocly/cli preview-docs docs/openapi/openapi.json`

## Hal yang perlu diketahui

- Galat selalu `{ "error": "<pesan>" }`. Aksi admin yang berdampak pada booking (hapus studio, ubah/hapus sesi studio, hapus booking) menjawab 409 `needs_confirm` + `impact` sampai diulang dengan `?confirm=1`.
- Token di header `Authorization: Bearer <token>` atau query `?t=<token>`. Ekstensi `x-role` (`public`, `customer`, `admin`) pada tiap operasi menyebut peran yang dibutuhkan.
- Sesi foto dijalankan admin dari tablet studio (tag `Admin Sesi Foto`): check-in di `POST /api/admin/bookings/{id}/checkin`, layar tablet dari `GET /api/admin/studios/{id}/live`, Akhiri Sesi dan Keluar dengan password admin. Mode Staf (`/api/staff/login`, `X-Staff-Token`) dan pengambilan foto oleh customer sudah dihapus.
- **Mode Demo** (tag `Admin Sesi Foto`): bila tidak ada booking yang check-in, tablet membuka kamera tanpa booking. Foto disimpan di akun admin yang memanggil lewat `POST /api/admin/studios/{id}/demo-photos` (tabel `admin_photo`, tanpa booking/sesi/slot; `run` = kode demo dari tablet). Galeri Demo bekerja seperti Galeri customer: daftar per demo (`GET /api/admin/demo-photos`), pilih untuk dicetak dan favorit (`PATCH /api/admin/demo-photos/{id}`), hapus satu atau massal, konfirmasi pilihan (`POST /api/admin/demo-runs/{run}/confirm`, kuota `DEMO_PICK_QUOTA`), unduh. Timer dan batas foto demo diatur di tablet, tidak di server.
- Invoice dikembalikan sebagai `text/html`, foto sebagai `image/jpeg`.
- Uang dalam rupiah (bilangan bulat), waktu dalam epoch milidetik, slot jam `YYYY-MM-DD H:00` WIB tanpa nol di depan jam (`2026-11-26 8:00`).

## Memeriksa

```
node docs/openapi/check-routes.js                 # setiap route() di server.js ada di spec (dan sebaliknya), x-role sesuai
npx @redocly/cli lint docs/openapi/openapi.json    # validasi OpenAPI
```

`check-routes.js` tidak memerlukan dependensi dan keluar dengan kode 1 bila ada route yang belum didokumentasikan. Peringatan lint yang tersisa memang disengaja: tidak ada `license`, server `localhost`, dan `GET /api/master` tanpa respons 4xx.
