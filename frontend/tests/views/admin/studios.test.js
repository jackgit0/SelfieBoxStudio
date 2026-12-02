// View Daftar Studio admin: accordion, form ubah, Tambah Studio dengan galat isian, Ringkasan Studio, kartu Berhasil
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdminState } from "../../../js/controllers/AdminController.js";
import { studiosView } from "../../../js/views/admin/studios.js";
import { sampleState } from "../../helpers/fixtures.js";
import { flat } from "../../helpers/markup.js";
import fs from "node:fs";

const now = new Date(2026, 10, 25, 9, 0);
const studio = (overrides = {}) => ({ id: 3, name: "Melati <b>", status: "AVAILABLE", description: "Terang", price: 15000, people_range_id: 2, budget_range_id: 1, img: "/media/m.jpg", sessions: 4, bookings: 5, active_bookings: 2, impact: {}, ...overrides });
const stateWith = admin => ({ ...sampleState({ master: { budgetRanges: [{ id: 1, budget: "< 100rb" }, { id: 2, budget: "100-200rb" }] } }), admin: { ...createAdminState(), ...admin } });
const render = admin => flat(studiosView(stateWith(admin), {}, now));

test("studios: Memuat… sampai daftar ada", () => {
  assert.match(render({}), /Memuat…/);
});

test("studios: baris accordion (nama di-escape, status, biaya · sesi · alamat, Session Assistant, buka/tutup, tanpa hapus) dan tombol Tambah studio", () => {
  const out = render({ studios: [studio(), studio({ id: 4, name: "Mawar", status: "UNAVAILABLE" })] });
  assert.ok(out.includes("Melati &lt;b&gt;"));
  assert.match(out, /<span class="tag ok">Tersedia<\/span>/);
  assert.match(out, /<span class="tag off">Tidak tersedia<\/span>/);
  assert.ok(out.includes("Rp15.000 · 4 sesi<"));
  assert.match(out, /<button class="ibtn" data-route="\/admin\/studios\/3\/live" title="Buka Session Assistant \(tablet studio\)" aria-label="Buka Session Assistant Melati &lt;b&gt;"><svg[^]*?<\/svg><\/button><button class="ibtn" data-action="studio:toggleStudio" data-id="3"/); // ikon mata di samping panah buka/tutup
  assert.doesNotMatch(out, /studio:delete/); // hapus studio hanya dari Detail Studio
  assert.match(out, /data-action="studio:toggleStudio" data-id="4"/);
  assert.match(out, /data-action="studio:openNew"[^>]*aria-expanded="false"/);
  assert.ok(out.includes("Tambah studio"));
  assert.ok(!out.includes("Detail Studio"));
});

test("studios: kotak cari menyaring nama, deskripsi, alamat", () => {
  const out = render({ studios: [studio(), studio({ id: 4, name: "Mawar", description: "Gelap" })], query: "gelap" });
  assert.ok(out.includes("Mawar"));
  assert.ok(!out.includes("Melati"));
});

test("studios: studio terbuka → Detail Studio hanya-baca (data, gambar, Hapus, Ubah, tanpa catatan booking) tanpa form dan tanpa Simpan, panel sesi tetap", () => {
  const out = render({ studios: [studio({ status: "UNAVAILABLE", free_slots: 0 })], openStudios: { 3: true } });
  assert.ok(out.includes("<h4>Detail Studio</h4>"));
  assert.doesNotMatch(out, /data-submit="studio:edit"|data-change="studio:uploadImage"|name="name"/);
  assert.ok(!out.includes(">Simpan<"));
  for (const row of ["<dt>Nama</dt><dd>Melati &lt;b&gt;</dd>", "<dt>Deskripsi</dt><dd>Terang</dd>", "<dt>Status</dt><dd>Tidak tersedia</dd>", "<dt>Biaya sewa studio</dt><dd>Rp15.000</dd>", "<dt>Kapasitas</dt><dd>3-5 orang</dd>", "<dt>Rentang budget</dt><dd>&lt; 100rb</dd>"]) assert.ok(out.includes(row), row);
  assert.match(out, /<div class="thumb" style="background-image:url\('\/media\/m\.jpg'\)" role="img" aria-label="Gambar Melati &lt;b&gt;">/);
  assert.match(out, /data-action="admin:startEdit" data-key="studio-3" aria-label="Ubah Melati &lt;b&gt;"><svg[^]*<\/svg> Ubah<\/button>/);
  assert.match(out, /<button class="btn sm ghost" type="button" data-action="studio:delete" data-id="3" title="Hapus studio" aria-label="Hapus Melati &lt;b&gt;"><svg[^]*?<\/svg> Hapus<\/button><button class="btn sm ghost" type="button" data-action="admin:startEdit"/); // Hapus di samping Ubah
  assert.doesNotMatch(out, /booking aktif dari|tanpa yang batal|Status dihitung otomatis|disembunyikan dari customer/); // catatan booking di bawah gambar dihapus
  assert.ok(out.includes("Detail Sesi"));
  assert.match(render({ studios: [studio({ img: "" })], openStudios: { 3: true } }), /role="img" aria-label="Gambar Melati &lt;b&gt;">Belum ada gambar<\/div>/);
});

test("studios: Ubah → form Detail Studio (data-submit studio:edit), pilihan terpilih, unggah gambar, Batal + Simpan, tanpa catatan booking, panel sesi", () => {
  const out = render({ studios: [studio({ status: "UNAVAILABLE", free_slots: 0 })], openStudios: { 3: true }, editing: "studio-3" });
  assert.ok(out.includes("Detail Studio"));
  assert.ok(!out.includes("Detail Studio Baru"));
  assert.match(out, /<form[^>]*novalidate data-submit="studio:edit" data-id="3"/);
  assert.doesNotMatch(out, /name="address"|Alamat/);
  assert.doesNotMatch(out, /name="status"/); // status diturunkan server dari slot kosong, bukan isian admin
  assert.ok(out.includes("Tidak tersedia") && out.includes("0 slot kosong (14 hari)"));
  for (const name of ["name", "description", "price", "people_range_id", "budget_range_id"]) assert.match(out, new RegExp(`name="${name}"`), name);
  assert.match(out, /<option value="2" selected>3-5 orang<\/option>/);
  assert.match(out, /<option value="1" selected>&lt; 100rb<\/option>/);
  assert.match(out, /type="file" accept="image\/\*" hidden data-change="studio:uploadImage" data-studio="3"/);
  assert.ok(out.includes("Unggah gambar"));
  assert.match(out, /background-image:url\('\/media\/m\.jpg'\)/);
  assert.match(out, /<button class="btn ghost" type="button" data-action="admin:cancelEdit">Batal<\/button><button class="btn" type="submit">Simpan<\/button>/);
  assert.match(out, /name="name"[^>]*data-edit-focus/);
  assert.doesNotMatch(out, /booking aktif dari|tanpa yang batal|Status dihitung otomatis|disembunyikan dari customer/); // catatan booking di bawah gambar dihapus
  assert.ok(out.includes("Detail Sesi"));
  assert.match(out, /data-action="studio:toggleStudio" data-id="3"[^>]*aria-expanded="true"/);
});

test("studios: form ubah memakai draf yang gagal disimpan dan gambar yang baru diunggah", () => {
  const out = render({ studios: [studio()], openStudios: { 3: true }, editing: "studio-3", drafts: { "studio-3": { name: "Draf", description: "", price: "abc", people_range_id: "1", budget_range_id: "2" } }, images: { 3: "/media/baru.jpg" } });
  assert.match(out, /name="name"[^>]*value="Draf"/);
  assert.match(out, /name="price"[^>]*value="abc"/);
  assert.match(out, /background-image:url\('\/media\/baru\.jpg'\)/);
});

test("studios: Tambah studio terbuka → Detail Studio Baru dengan petunjuk, Batal dan Lihat Ringkasan (data-submit studio:review)", () => {
  const out = render({ studios: [], openStudios: { new: true } });
  assert.ok(out.includes("Detail Studio Baru"));
  assert.ok(out.includes("Isi data studio. Nama dan gambar wajib diisi, dan nama tidak boleh sama dengan studio lain."));
  assert.match(out, /<form[^>]*novalidate data-submit="studio:review"/);
  assert.match(out, /data-action="studio:cancelNew"[^>]*>Batal<\/button>/);
  assert.match(out, /type="submit">Lihat Ringkasan<\/button>/);
  assert.doesNotMatch(out, /name="address"|Alamat/);
  assert.match(out, /data-change="studio:uploadImage" data-studio="new"/);
  assert.ok(out.includes("Belum ada gambar"));
  assert.ok(!out.includes("ferr"));
});

test("studios: galat Tambah Studio → banner role=alert (+ galat lain), field ditandai dengan aria-describedby; isian tetap", () => {
  const out = render({ studios: [], openStudios: { new: true }, newStudio: { name: "Melati", description: "x", price: -1, people_range_id: 1, budget_range_id: 1 }, studioErrors: { top: "Input studio tidak valid. Periksa field yang ditandai.", name: "Nama studio sudah digunakan. Gunakan nama lain.", price: "Biaya sewa harus bilangan bulat 0 atau lebih.", img: "Gambar studio wajib diunggah.", other: "Gambar rusak" } });
  assert.match(out, /<div class="ferr-top" role="alert">.*Input studio tidak valid\. Periksa field yang ditandai\. \(Gambar rusak\)/s);
  assert.match(out, /<input id="stNn" name="name" class="inv"[^>]*value="Melati" aria-invalid="true" aria-describedby="ste_name">/);
  assert.match(out, /<p class="ferr" id="ste_name">Nama studio sudah digunakan\. Gunakan nama lain\.<\/p>/);
  assert.match(out, /<p class="ferr" id="ste_price">/);
  assert.match(out, /<div class="thumb inv"/);
  assert.match(out, /<p class="ferr" id="ste_img">Gambar studio wajib diunggah\.<\/p>/);
});

test("studios: gambar baru sudah diunggah → Ganti gambar", () => {
  const out = render({ studios: [], openStudios: { new: true }, images: { new: "/media/n.jpg" } });
  assert.ok(out.includes("Ganti gambar"));
  assert.match(out, /background-image:url\('\/media\/n\.jpg'\)/);
});

test("studios: Ringkasan Studio (Figma 592:4329) dengan Ubah dan Simpan Studio", () => {
  const out = render({ studios: [], openStudios: { new: true }, studioSummary: true, images: { new: "/media/n.jpg" }, newStudio: { name: " Senja <i> ", description: "", price: 20000, people_range_id: 2, budget_range_id: 2 } });
  assert.ok(out.includes("Tambah studio · Ringkasan"));
  assert.ok(out.includes("Ringkasan Studio"));
  assert.ok(out.includes("Periksa data studio baru sebelum disimpan. Pilih Ubah untuk memperbaiki isian."));
  for (const row of ["<dt>Nama</dt><dd>Senja &lt;i&gt;</dd>", "<dt>Deskripsi</dt><dd>-</dd>", "<dt>Status</dt><dd>Otomatis dari slot kosong (14 hari ke depan)</dd>", "<dt>Biaya sewa studio</dt><dd>Rp20.000</dd>", "<dt>Kapasitas</dt><dd>3-5 orang</dd>", "<dt>Rentang budget</dt><dd>100-200rb</dd>"]) assert.ok(out.includes(row), row);
  assert.match(out, /role="img" aria-label="Gambar Senja &lt;i&gt;"/);
  assert.match(out, /data-action="studio:backToForm"[^>]*>.*Ubah<\/button>/s);
  assert.match(out, /data-action="studio:save"[^>]*>Simpan Studio<\/button>/);
  assert.ok(!out.includes("Lihat Ringkasan"));
});

test("studios: kartu Studio berhasil ditambahkan (Figma 592:4689) di atas daftar", () => {
  const out = render({ studios: [studio()], studioDone: { title: "Studio berhasil ditambahkan", text: "Senja tersedia dan tampil di daftar studio pelanggan." } });
  assert.match(out, /^<div class="toast okc" role="status">.*<b>Studio berhasil ditambahkan<\/b><small>Senja tersedia dan tampil di daftar studio pelanggan\.<\/small>/s);
});

test("studios: baris judul Detail Studio (Hapus, Ubah) berjarak 14px dari isi di bawahnya", () => {
  const css = fs.readFileSync(new URL("../../../css/pages/admin.css", import.meta.url), "utf8");
  assert.match(css, /\.spanel>\.row\.sp\{margin-bottom:14px\}/);
  assert.match(css, /\.spanel>\.row>h4\{margin-bottom:0\}/);
});

// bagian Properti di Detail Studio (rencana studio-properti fase 4, decisions 21-23)
const props = () => [
  { id: 4, name: "Topi <b>", category: "Topi", qty: 2, img: "/media/t.jpg", studio_id: 3, studio_name: "Melati <b>" },
  { id: 5, name: "Rompi Denim", category: "Rompi", qty: 0, img: "", studio_id: 3, studio_name: "Melati <b>" },
  { id: 6, name: "Kacamata Lain", category: "Kacamata", qty: 1, img: "", studio_id: 9, studio_name: "Mawar" },
];
const opened = (admin = {}) => render({ studios: [studio()], openStudios: { 3: true }, properties: props(), ...admin });
const section = out => out.slice(out.indexOf('<div class="spanel sprops"'), out.indexOf("Detail Sesi"));

test("studios: Properti di Detail Studio → hanya properti studio ini (kategori di kartu, tanpa nama studio), kartu + dengan kunci property-new@<studio>, tanpa form", () => {
  const out = opened();
  assert.ok(out.indexOf("<h4>Detail Studio</h4>") < out.indexOf("<h4>Properti</h4>") && out.indexOf("<h4>Properti</h4>") < out.indexOf("Detail Sesi"));
  const part = section(out);
  assert.match(part, /^<div class="spanel sprops"><h4>Properti<\/h4><div class="pgrid">/);
  assert.match(part, /<button class="pcard" type="button" data-action="admin:openProperty" data-id="4" aria-pressed="false"><span class="pcimg" style="background-image:url\('\/media\/t\.jpg'\)" aria-hidden="true"><\/span><b>Topi &lt;b&gt;<\/b><span class="sm">Qty\. 2<\/span><small class="m">Topi<\/small><\/button>/);
  assert.match(part, /data-id="5" aria-pressed="false">.*<b>Rompi Denim<\/b><span class="sm">Qty\. 0 <span class="tag no">Habis<\/span><\/span><small class="m">Rompi<\/small>/s);
  assert.ok(!part.includes("Kacamata Lain"));
  assert.ok(!part.includes("Melati &lt;b&gt;</small>"));
  assert.match(part, /<button class="pcard add" type="button" data-action="admin:startEdit" data-key="property-new@3" aria-label="Tambah properti di Melati &lt;b&gt;"><svg/);
  assert.ok(!part.includes("<form"));
  assert.doesNotMatch(part, /role="tablist"/); // tanpa tab (decision 21)
  // juga di mode Ubah studio; tidak di Tambah Studio
  assert.ok(render({ studios: [studio()], openStudios: { 3: true }, editing: "studio-3", properties: props() }).includes("<h4>Properti</h4>"));
  assert.ok(!render({ studios: [], openStudios: { new: true }, properties: props() }).includes("<h4>Properti</h4>"));
  assert.ok(!render({ studios: [studio()], properties: props() }).includes("<h4>Properti</h4>")); // studio tertutup
});

test("studios: Properti belum dimuat → Memuat properti…; studio tanpa properti → catatan kosong dan kartu +", () => {
  assert.match(section(render({ studios: [studio()], openStudios: { 3: true } })), /<h4>Properti<\/h4><p class="sm m">Memuat properti…<\/p><\/div>/);
  const empty = section(opened({ properties: [] }));
  assert.match(empty, /<p class="sm m">Belum ada properti di studio ini\.<\/p><div class="pgrid"><button class="pcard add"/);
});

test("studios: kartu terbuka (admin.editing property-<id>) disorot, form di bawah grid: foto, Nama, Kategori, Jumlah, Studio teks tetap, Simpan + Batal + hapus", () => {
  const part = section(opened({ editing: "property-4" }));
  assert.match(part, /data-id="4" aria-pressed="true"/);
  assert.ok(part.indexOf('class="pcard add"') < part.indexOf("<form"));
  assert.match(part, /<section class="pdet pform" aria-label="Detail properti Topi &lt;b&gt;"><h5>Detail Properti<\/h5><form id="property-form-4" novalidate data-submit="admin:saveProperty" data-id="4">/);
  assert.match(part, /<label class="pthumb big" style="background-image:url\('\/media\/t\.jpg'\)"><input type="file" accept="image\/\*" hidden data-change="admin:uploadPropertyImage" data-key="4" aria-label="Foto Topi &lt;b&gt;"><\/label>/);
  assert.match(part, /<label class="sm m" for="pr4n">Nama<\/label><input id="pr4n" name="name" data-edit-focus value="Topi &lt;b&gt;" placeholder="Nama properti">/);
  assert.match(part, /<option value="Topi" selected>Topi<\/option>/);
  assert.match(part, /id="pr4q" name="qty" type="number" min="0" value="2"/);
  assert.match(part, /<span class="sm m plab" id="pr4s">Studio<\/span><p class="pfix" aria-labelledby="pr4s">Melati &lt;b&gt;<\/p><input type="hidden" name="studio_id" value="3">/);
  assert.ok(!part.includes('name="studio_id" >')); // bukan pilihan studio
  assert.match(part, /<div class="row pact"><button class="btn sm" type="submit"><svg[^]*?<\/svg> Simpan<\/button><button class="btn sm ghost" type="button" data-action="admin:cancelEdit">Batal<\/button><button class="ibtn del" type="button" data-action="admin:deleteProperty" data-id="4" title="Hapus properti" aria-label="Hapus properti Topi &lt;b&gt;">/);
  // draf, gambar baru dan galat Simpan milik form ini
  const failed = section(opened({ editing: "property-4", drafts: { "property-4": { name: "Ketikan", category: "Rompi", qty: "5", studio_id: "3" } }, images: { "property-4": "/media/n.jpg" }, propertyError: { key: "property-4", message: "Properti dengan nama ini sudah ada di studio ini" } }));
  assert.match(failed, /<h5>Detail Properti<\/h5><div class="ferr-top" role="alert">Properti dengan nama ini sudah ada di studio ini<\/div><form/);
  assert.match(failed, /value="Ketikan"/);
  assert.match(failed, /<option value="Rompi" selected>/);
  assert.match(failed, /background-image:url\('\/media\/n\.jpg'\)"><input/);
  // properti studio lain yang terbuka tidak membuka form di studio ini
  assert.ok(!section(opened({ editing: "property-6" })).includes("<form"));
});

test("studios: kartu + (property-new@3) → form Properti Baru: Kategori Topi, Jumlah 1, Studio tetap studio ini, Tambah + Batal tanpa hapus", () => {
  const part = section(opened({ editing: "property-new@3" }));
  assert.match(part, /<button class="pcard add on" type="button" data-action="admin:startEdit" data-key="property-new@3"/);
  assert.ok(!part.includes('aria-pressed="true"'));
  assert.match(part, /<section class="pdet pform" aria-label="Properti baru di Melati &lt;b&gt;"><h5>Properti Baru<\/h5><form id="property-form-new@3" novalidate data-submit="admin:addProperty" data-key="new@3">/);
  assert.match(part, /data-change="admin:uploadPropertyImage" data-key="new@3" aria-label="Foto properti baru"/);
  assert.match(part, /id="prnew-3n" name="name" data-edit-focus value=""/);
  assert.match(part, /<option value="Topi" selected>Topi<\/option>/);
  assert.match(part, /id="prnew-3q" name="qty" type="number" min="0" value="1"/);
  assert.match(part, /<p class="pfix" aria-labelledby="prnew-3s">Melati &lt;b&gt;<\/p><input type="hidden" name="studio_id" value="3">/);
  assert.match(part, /<button class="btn sm" type="submit"><svg[^]*?<\/svg> Tambah<\/button><button class="btn sm ghost" type="button" data-action="admin:cancelEdit">Batal<\/button><\/div>/);
  assert.ok(!part.includes("admin:deleteProperty"));
  // + studio lain tidak membuka form di sini; + halaman Properti (property-new) juga tidak
  assert.ok(!section(opened({ editing: "property-new@9" })).includes("<form"));
  assert.ok(!section(opened({ editing: "property-new" })).includes("<form"));
});

test("studios: CSS bagian Properti (form di bawah grid dibatasi lebarnya, teks Studio tetap), tanpa gradien", () => {
  const css = fs.readFileSync(new URL("../../../css/pages/admin.css", import.meta.url), "utf8");
  assert.match(css, /\.pform\{[^}]*max-width:/);
  assert.match(css, /\.pdet \.plab\{display:block/);
  assert.match(css, /\.pfix\{/);
  assert.match(css, /\.pcard\.add\.on\{/);
  assert.doesNotMatch(css, /gradient/);
});
