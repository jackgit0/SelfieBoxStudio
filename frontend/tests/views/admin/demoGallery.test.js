// Galeri Demo (/admin/demo-gallery): foto Mode Demo milik admin yang masuk, per tanggal dan studio, Lihat / Unduh / Hapus
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdminState } from "../../../js/controllers/AdminController.js";
import { demoGalleryView } from "../../../js/views/admin/demoGallery.js";
import { sampleState } from "../../helpers/fixtures.js";
import { flat } from "../../helpers/markup.js";

const stateWith = admin => ({ ...sampleState(), admin: { ...createAdminState(), ...admin } });
const links = { demoPhotoUrl: (id, download) => `/api/admin/demo-photos/${id}/image?t=tok${download ? "&download=1" : ""}` };
const wib = iso => Date.parse(iso) - 7 * 3600e3;

test("Galeri Demo: memuat, lalu keadaan kosong dengan petunjuk", () => {
  assert.match(flat(demoGalleryView(stateWith({}), null, links)), /Memuat…/);
  const empty = flat(demoGalleryView(stateWith({ demoPhotos: [] }), null, links));
  assert.match(empty, /Belum ada foto demo\. Buka Studio → ikon mata saat tidak ada booking yang check-in, lalu ambil foto\./);
});

test("Galeri Demo: kartu per tanggal dan studio (nama di-escape), jumlah foto, gambar, Unduh dan Hapus per foto", () => {
  const demoPhotos = [
    { id: 5, studio_id: 2, studio_name: "Melati <b>", taken_at: wib("2026-12-02T10:05:00Z") },
    { id: 3, studio_id: 1, studio_name: "Mawar", taken_at: wib("2026-12-02T09:00:00Z") },
  ];
  const text = flat(demoGalleryView(stateWith({ demoPhotos }), null, links));
  assert.match(text, /<h3 class="h3">Melati &lt;b&gt; <small class="m">· 2 Desember 2026 · 1 foto<\/small><\/h3>/);
  assert.match(text, /<h3 class="h3">Mawar <small class="m">· 2 Desember 2026 · 1 foto<\/small><\/h3>/);
  assert.match(text, /<a href="\/api\/admin\/demo-photos\/5\/image\?t=tok" target="_blank" rel="noopener"><img src="\/api\/admin\/demo-photos\/5\/image\?t=tok" loading="lazy" alt="Foto demo 5"><\/a>/);
  assert.match(text, /<small>[^<]*10[.:]05[^<]*<\/small>/);
  assert.match(text, /<a class="btn sm ghost" href="\/api\/admin\/demo-photos\/5\/image\?t=tok&amp;download=1" download="selfiebox-demo-5\.jpg">/);
  assert.match(text, /<button class="btn sm ghost" data-action="admin:deleteDemoPhoto" data-id="5"/);
  assert.doesNotMatch(text, /gradient/);
});
