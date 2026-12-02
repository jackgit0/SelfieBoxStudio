// Galeri Demo (/admin/demo-gallery): tampilan sama dengan Galeri customer (pilih sesi, pilih untuk dicetak, favorit, Mode Hapus, konfirmasi, unduh)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdminState } from "../../../js/controllers/AdminController.js";
import { demoGalleryView } from "../../../js/views/admin/demoGallery.js";
import { sampleState } from "../../helpers/fixtures.js";
import { flat } from "../../helpers/markup.js";

const stateWith = admin => ({ ...sampleState(), admin: { ...createAdminState(), ...admin } });
const links = { demoPhotoUrl: (id, download) => `/api/admin/demo-photos/${id}/image?t=tok${download ? "&download=1" : ""}` };
const run = (extra = {}) => ({ run: "demo-9", studio_id: 2, studio_name: "Melati <b>", start: Date.UTC(2026, 11, 2, 1, 5), confirmed: false, photos: [{ id: 5, t: 1000, fav: false, sel: true }, { id: 6, t: 5000, fav: true, sel: false }, { id: 7, t: 90000, fav: false, sel: false }], ...extra });
const gallery = runs => ({ quota: 10, runs });
const render = admin => flat(demoGalleryView(stateWith(admin), null, links));

test("Galeri Demo: memuat, lalu keadaan kosong dengan petunjuk", () => {
  assert.match(render({}), /Memuat…/);
  assert.match(render({ demoGallery: gallery([]) }), /Belum ada foto demo\. Buka Studio → ikon mata saat tidak ada booking yang check-in, lalu ambil foto\./);
});

test("Galeri Demo: pilihan demo (waktu · studio di-escape), kuota terpilih, favorit, kelompok foto mirip, Konfirmasi Pilihan tanpa Unduh sebelum dikonfirmasi", () => {
  const text = render({ demoGallery: gallery([run(), run({ run: "demo-3", studio_name: "Mawar", photos: [] })]) });
  assert.match(text, /<p class="sub">Pilih foto terbaik sesuai kuota, tandai favorit, lalu unduh\./);
  assert.match(text, /<select style="width:auto;max-width:100%" data-change="demo:showRun"><option value="demo-9" selected>[^<]* · Melati &lt;b&gt;<\/option><option value="demo-3" >[^<]* · Mawar<\/option><\/select>/);
  assert.match(text, /Terpilih untuk dicetak: ?<b>1\/10<\/b>[^]*?Favorit: <b>1<\/b> <small class="m">\(tanpa batas\)<\/small>/);
  assert.match(text, /Klik foto untuk memilih, ⭐ untuk favorit\./);
  assert.match(text, /Kelompok 1 <small class="m">\(foto mirip\)<\/small>[^]*?Kelompok 2</);
  assert.match(text, /<div class="ph sel" data-action="demo:select" data-photo="5"><img src="\/api\/admin\/demo-photos\/5\/image\?t=tok" alt="Foto demo 5"><span class="f" data-stop data-action="demo:toggleFavourite" data-photo="5">☆<\/span><span class="f d" title="Hapus foto" data-stop data-action="demo:deletePhoto" data-photo="5">🗑<\/span>/);
  assert.match(text, /data-action="demo:toggleFavourite" data-photo="6">⭐<\/span>/);
  assert.match(text, /<button class="btn" data-action="demo:confirmSelection">Konfirmasi Pilihan<\/button>/);
  assert.doesNotMatch(text, /demo:download/);
  assert.match(text, /<button class="btn sm ghost" data-action="demo:toggleDeleteMode"><svg[^]*?<\/svg> Mode Hapus<\/button>/);
  assert.doesNotMatch(text, /gradient/);
});

test("Galeri Demo: demo yang dipilih, Melebihi kuota, Unduh Foto Terpilih setelah dikonfirmasi", () => {
  const many = Array.from({ length: 11 }, (item, index) => ({ id: index + 1, t: index * 60000, fav: false, sel: true }));
  const text = render({ demoGallery: gallery([run(), run({ run: "demo-3", studio_name: "Mawar", confirmed: true, photos: many })]), demoRun: "demo-3" });
  assert.match(text, /<option value="demo-3" selected>/);
  assert.match(text, /<b>11\/10<\/b> <span class="tag no">Melebihi kuota<\/span>/);
  assert.match(text, /<button class="btn ghost" data-action="demo:download"><svg[^]*?<\/svg> Unduh Foto Terpilih<\/button>/);
  assert.match(render({ demoGallery: gallery([run({ photos: [] })]) }), /Belum ada foto pada demo ini\./);
});

test("Galeri Demo Mode Hapus: Selesai, Pilih semua non-favorit, Hapus n foto, foto yang ditandai", () => {
  const text = render({ demoGallery: gallery([run()]), demoDeleteMode: true, demoDeleteSelection: new Set([7]) });
  assert.match(text, /data-action="demo:toggleDeleteMode"><svg[^]*?<\/svg> Selesai<\/button><button class="btn sm soft" data-action="demo:selectAllNonFavourite">Pilih semua non-favorit<\/button><button class="btn sm danger"  data-action="demo:deleteSelected">Hapus 1 foto<\/button>/);
  assert.match(text, /<div class="ph dsel" data-action="demo:select" data-photo="7">/);
  assert.match(text, /<div class="ph " data-action="demo:select" data-photo="5">/);
  assert.match(text, /Mode hapus: klik foto yang ingin dihapus\. Foto favorit ⭐ tidak akan terhapus\./);
  assert.match(render({ demoGallery: gallery([run()]), demoDeleteMode: true, demoDeleteSelection: new Set() }), /<button class="btn sm danger" disabled data-action="demo:deleteSelected">Hapus 0 foto<\/button>/);
});
