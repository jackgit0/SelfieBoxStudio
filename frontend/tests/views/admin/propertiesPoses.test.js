// View Daftar Properti admin (Figma "Admin - Properti": tab, kartu, panel detail) dan Daftar Pose (tampilan yang sama: tab per jumlah orang,
// kartu, panel Detail Pose dengan Simpan + hapus, unggah foto, Pose Baru, draf)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createAdminState } from "../../../js/controllers/AdminController.js";
import { propertiesView } from "../../../js/views/admin/properties.js";
import { posesView } from "../../../js/views/admin/poses.js";
import { sampleState } from "../../helpers/fixtures.js";
import { flat } from "../../helpers/markup.js";

const render = (view, admin) => flat(view({ ...sampleState(), admin: { ...createAdminState(), ...admin } }));
const property = (overrides = {}) => ({ id: 4, name: "Topi <b>", category: "Kacamata", qty: 2, img: "/media/t.jpg", studio_id: 1, studio_name: "Studio 1", ...overrides });

// Figma "Admin - Properti": tab kategori (n), kartu, kartu "+", panel kanan selalu tampil (rencana studio-properti fase 3, decisions 14-20)
const studios = [{ id: 1, name: "Mawar" }, { id: 2, name: "Melati <i>" }];
const catalog = () => [property(), property({ id: 5, name: "Rompi", category: "Rompi", qty: 0, img: "", studio_id: 2, studio_name: "Melati <i>" }), property({ id: 6, name: "Kacamata Hitam", studio_id: 2, studio_name: "Melati <i>", img: "" })];
const page = (admin = {}) => render(propertiesView, { properties: catalog(), studios, ...admin });

test("properti: Memuat…; tab kategori dengan jumlah (tablist, tab pertama yang berisi terpilih), saringan studio, tanpa tabel dan catatan Qty 0", () => {
  assert.match(render(propertiesView, {}), /Memuat…/);
  const out = page();
  assert.ok(!out.includes("<table"));
  assert.ok(!out.includes("Qty 0 ="));
  assert.match(out, /<div class="ptabs" role="tablist" aria-label="Kategori properti">/);
  const tabs = [...out.matchAll(/<button class="ptab( on)?" type="button" role="tab" aria-selected="(true|false)" aria-controls="prop-cards" data-action="admin:setPropertyTab" data-tab="([^"]+)">([^<]+)<\/button>/g)].map(found => [found[3], found[4], found[2], Boolean(found[1])]);
  assert.deepEqual(tabs, [["Background", "Background (0)", "false", false], ["Topi", "Topi (0)", "false", false], ["Rompi", "Rompi (1)", "true", true], ["Kalung", "Kalung (0)", "false", false], ["Kacamata", "Kacamata (2)", "false", false]]);
  assert.match(out, /<select class="pfilter" aria-label="Saring studio" data-change="admin:setPropertyStudio"><option value="" selected>Semua studio<\/option><option value="1" >Mawar<\/option><option value="2" >Melati &lt;i&gt;<\/option><\/select>/);
  assert.match(page({ propertyStudio: "2" }), /<option value="2" selected>Melati &lt;i&gt;<\/option>/);
});

test("properti: kartu tab aktif (gambar, nama di-escape, Qty., Habis, nama studio), kartu terbuka disorot, kartu + dan tombol + Tambah", () => {
  const out = page({ propertyTab: "Kacamata" });
  assert.match(out, /<div class="pgrid" id="prop-cards" role="tabpanel">/);
  assert.match(out, /<button class="pcard on" type="button" data-action="admin:openProperty" data-id="4" aria-pressed="true"><span class="pcimg" style="background-image:url\('\/media\/t\.jpg'\)" aria-hidden="true"><\/span><b>Topi &lt;b&gt;<\/b><span class="sm">Qty\. 2<\/span><small class="m">Studio 1<\/small><\/button>/);
  assert.match(out, /<button class="pcard" type="button" data-action="admin:openProperty" data-id="6" aria-pressed="false"><span class="pcimg" style="" aria-hidden="true"><svg[^]*?<\/svg><\/span><b>Kacamata Hitam<\/b><span class="sm">Qty\. 2<\/span><small class="m">Melati &lt;i&gt;<\/small><\/button>/);
  assert.ok(!out.includes('data-id="5" aria-pressed'));
  assert.match(out, /<button class="pcard add" type="button" data-action="admin:startEdit" data-key="property-new" aria-label="Tambah properti"><svg/);
  assert.match(out, /<button class="btn sm" type="button" data-action="admin:startEdit" data-key="property-new"><svg[^]*?<\/svg> Tambah<\/button>/);
  assert.match(page({ propertyTab: "Rompi" }), /<b>Rompi<\/b><span class="sm">Qty\. 0 <span class="tag no">Habis<\/span><\/span>/);
});

test("properti: panel kanan selalu tampil (bgrid open) dengan kartu pertama tab terbuka: foto unggah, Nama, Kategori, Jumlah, Studio, Simpan + hapus", () => {
  const out = page({ propertyTab: "Kacamata" });
  assert.match(out, /<div class="bgrid open">/);
  assert.match(out, /<aside class="card bdet pdet" aria-label="Detail properti Topi &lt;b&gt;"><h3 class="h3">Detail Properti<\/h3><form id="property-form-4" novalidate data-submit="admin:saveProperty" data-id="4">/);
  assert.match(out, /<label class="pthumb big" style="background-image:url\('\/media\/t\.jpg'\)"><input type="file" accept="image\/\*" hidden data-change="admin:uploadPropertyImage" data-key="4" aria-label="Foto Topi &lt;b&gt;"><\/label>/);
  assert.match(out, /<label class="sm m" for="pr4n">Nama<\/label><input id="pr4n" name="name" data-edit-focus value="Topi &lt;b&gt;" placeholder="Nama properti">/);
  assert.match(out, /<label class="sm m" for="pr4c">Kategori<\/label><select id="pr4c" name="category" ><option value="Background" >Background<\/option>.*<option value="Kacamata" selected>Kacamata<\/option>/s);
  assert.match(out, /<label class="sm m" for="pr4q">Jumlah<\/label><input id="pr4q" name="qty" type="number" min="0" value="2">/);
  assert.match(out, /<label class="sm m" for="pr4s">Studio<\/label><select id="pr4s" name="studio_id" ><option value="" >Pilih studio<\/option><option value="1" selected>Mawar<\/option><option value="2" >Melati &lt;i&gt;<\/option><\/select>/);
  assert.match(out, /<button class="btn sm" type="submit"><svg[^]*?<\/svg> Simpan<\/button><button class="ibtn del" type="button" data-action="admin:deleteProperty" data-id="4" title="Hapus properti" aria-label="Hapus properti Topi &lt;b&gt;"><svg/);
  assert.ok(!out.includes("Batal"));
  // kartu lain yang dibuka (admin.editing) menjadi isi panel; draf dan gambar baru tampil
  const other = page({ propertyTab: "Kacamata", editing: "property-6", drafts: { "property-6": { name: "Ketikan", category: "Kacamata", qty: "4", studio_id: "1" } }, images: { "property-6": "/media/n.jpg" } });
  assert.match(other, /data-id="6" aria-pressed="true"/);
  assert.match(other, /data-id="4" aria-pressed="false"/);
  assert.match(other, /<form id="property-form-6" novalidate data-submit="admin:saveProperty" data-id="6">/);
  assert.match(other, /value="Ketikan"/);
  assert.match(other, /<label class="pthumb big" style="background-image:url\('\/media\/n\.jpg'\)">/);
  assert.match(other, /id="pr6q" name="qty" type="number" min="0" value="4"/);
  assert.match(other, /<option value="1" selected>Mawar<\/option>/);
});

test("properti: + / tab kosong → form Properti Baru (kategori tab, studio saringan atau Pilih studio, qty 1), Tambah tanpa tombol hapus; galat Simpan tampil di panel", () => {
  const adding = page({ propertyTab: "Kacamata", editing: "property-new" });
  assert.ok(!adding.includes('aria-pressed="true"'));
  assert.match(adding, /<aside class="card bdet pdet" aria-label="Properti baru"><h3 class="h3">Properti Baru<\/h3><form id="property-form-new" novalidate data-submit="admin:addProperty">/);
  assert.match(adding, /<label class="pthumb big" style=""><svg[^]*?<\/svg><input type="file" accept="image\/\*" hidden data-change="admin:uploadPropertyImage" data-key="new" aria-label="Foto properti baru">/);
  assert.match(adding, /id="prnewn" name="name" data-edit-focus value="" placeholder="Nama properti"/);
  assert.match(adding, /<option value="Kacamata" selected>Kacamata<\/option>/);
  assert.match(adding, /id="prnewq" name="qty" type="number" min="0" value="1"/);
  assert.match(adding, /<option value="" selected>Pilih studio<\/option>/);
  assert.match(adding, /<button class="btn sm" type="submit"><svg[^]*?<\/svg> Tambah<\/button><\/div>/);
  assert.ok(!adding.includes("admin:deleteProperty"));
  const empty = page({ propertyTab: "Topi", propertyStudio: "2" });
  assert.match(empty, /<div class="pgrid" id="prop-cards" role="tabpanel"><button class="pcard add"/);
  assert.match(empty, /data-submit="admin:addProperty"/);
  assert.match(empty, /<option value="Topi" selected>Topi<\/option>/);
  assert.match(empty, /id="prnews" name="studio_id" ><option value="" >Pilih studio<\/option><option value="1" >Mawar<\/option><option value="2" selected>/);
  const failed = page({ propertyTab: "Kacamata", editing: "property-new", propertyError: { key: "property-new", message: "Studio wajib dipilih" } });
  assert.match(failed, /<h3 class="h3">Properti Baru<\/h3><div class="ferr-top" role="alert">Studio wajib dipilih<\/div><form/);
  assert.ok(!page({ propertyTab: "Kacamata", propertyError: { key: "property-new", message: "lama" } }).includes("ferr-top"));
});

test("properti: kotak cari menyaring semua tab (jumlah tab dan kartu ikut); studio belum dimuat → pilihan studio milik properti itu saja", () => {
  const out = page({ query: "melati" });
  assert.match(out, /data-tab="Rompi">Rompi \(1\)<\/button>/);
  assert.match(out, /data-tab="Kacamata">Kacamata \(1\)<\/button>/);
  assert.ok(!out.includes('data-id="4" aria-pressed'));
  const loading = render(propertiesView, { properties: catalog(), studios: null, propertyTab: "Kacamata" });
  assert.match(loading, /id="pr4s" name="studio_id" ><option value="" >Pilih studio<\/option><option value="1" selected>Studio 1<\/option><\/select>/);
  assert.match(loading, /<select class="pfilter"[^>]*><option value="" selected>Semua studio<\/option><\/select>/);
});

test("properti: CSS kartu (grid auto-fill ±150px, kartu terbuka, kartu + bergaris putus), tab bergaris bawah, panel; tanpa gradien", () => {
  const css = fs.readFileSync(new URL("../../../css/pages/admin.css", import.meta.url), "utf8");
  assert.match(css, /\.pgrid\{display:grid;grid-template-columns:repeat\(auto-fill,minmax\(150px,1fr\)\)/);
  assert.match(css, /\.pcard\{[^}]*border:1px solid var\(--line\)/);
  assert.match(css, /\.pcard\.on\{[^}]*border-color:var\(--blue\)/);
  assert.match(css, /\.pcard\.add\{[^}]*border-style:dashed/);
  assert.match(css, /\.ptab\.on\{[^}]*border-bottom-color:var\(--blue\)/);
  assert.match(css, /\.pthumb\.big\{[^}]*width:100%/);
  assert.doesNotMatch(css, /gradient/);
});

// Daftar Pose seperti Daftar Properti (dev/pose-detail-plan.md): tab per jumlah orang, kartu, kartu "+", panel Detail Pose selalu tampil
const poses = () => [{ id: 6, img_url: "/media/a.jpg", people_range_id: 2 }, { id: 7, img_url: "", people_range_id: 1 }, { id: 8, img_url: "/media/c.jpg", people_range_id: 1 }];
const posePage = (admin = {}) => render(posesView, { poses: poses(), ...admin });

test("pose: Memuat…; tab per jumlah orang (n), tab pertama yang berisi terpilih; tanpa tabel dan tanpa tombol Ubah per baris", () => {
  assert.match(render(posesView, {}), /Memuat…/);
  const out = posePage();
  assert.ok(!out.includes("<table"));
  assert.ok(!out.includes("admin:cancelEdit"));
  assert.ok(!/>Ubah</.test(out));
  assert.match(out, /<div class="bgrid open">/);
  assert.match(out, /<div class="ptabs" role="tablist" aria-label="Jumlah orang">/);
  const tabs = [...out.matchAll(/<button class="ptab( on)?" type="button" role="tab" aria-selected="(true|false)" aria-controls="pose-cards" data-action="admin:setPoseTab" data-tab="([^"]+)">([^<]+)<\/button>/g)].map(found => [found[3], found[4], found[2]]);
  assert.deepEqual(tabs, [["1", "1-2 orang (2)", "true"], ["2", "3-5 orang (1)", "false"]]);
  assert.match(render(posesView, { poses: [poses()[0]] }), /aria-selected="true" aria-controls="pose-cards" data-action="admin:setPoseTab" data-tab="2"/);
  assert.match(posePage({ poseTab: "2" }), /aria-selected="true" aria-controls="pose-cards" data-action="admin:setPoseTab" data-tab="2"/);
});

test("pose: kartu tab aktif (foto atau ikon, jumlah orang, urutan di aria-label), kartu pertama terbuka; kartu + dan tombol Tambah", () => {
  const out = posePage();
  const cards = [...out.matchAll(/<button class="pcard( on)?" type="button" data-action="admin:openPose" data-id="(\d+)" aria-pressed="(true|false)" aria-label="([^"]+)">/g)].map(found => [found[2], found[3], found[4], Boolean(found[1])]);
  assert.deepEqual(cards, [["7", "true", "Pose 1, 1-2 orang", true], ["8", "false", "Pose 2, 1-2 orang", false]]);
  assert.match(out, /data-id="8"[^>]*><span class="pcimg" style="background-image:url\('\/media\/c\.jpg'\)" aria-hidden="true"><\/span><b>1-2 orang<\/b><\/button>/);
  assert.match(out, /data-id="7"[^>]*><span class="pcimg" style="" aria-hidden="true"><svg/);
  assert.match(out, /<button class="pcard add" type="button" data-action="admin:startEdit" data-key="pose-new" aria-label="Tambah pose">/);
  assert.match(out, /<button class="btn sm" type="button" data-action="admin:startEdit" data-key="pose-new"><svg[^]*?<\/svg> Tambah<\/button>/);
  assert.ok(out.includes("Pose tampil di Sesi Foto sebagai contoh gaya sesuai jumlah orang."));
});

test("pose: panel Detail Pose = form kartu terbuka (foto unggah besar, Jumlah orang terpilih, Simpan + hapus); editing memilih kartu", () => {
  const out = posePage({ editing: "pose-8" });
  assert.match(out, /data-id="8" aria-pressed="true"/);
  assert.match(out, /<aside class="card bdet pdet" aria-label="Detail pose 1-2 orang"><h3 class="h3">Detail Pose<\/h3><form id="pose-form-8" novalidate data-submit="admin:savePose" data-id="8">/);
  assert.match(out, /<label class="pthumb big ppose" style="background-image:url\('\/media\/c\.jpg'\)"><input type="file" accept="image\/\*" hidden data-change="admin:uploadPoseImage" data-key="8" aria-label="Foto pose 1-2 orang"/);
  assert.match(out, /<label class="sm m" for="po8r">Jumlah orang<\/label><select id="po8r" name="people_range_id" data-edit-focus>(?:(?!<\/select>)[^])*<option value="1" selected>1-2 orang<\/option>/);
  assert.match(out, /<div class="row pact"><button class="btn sm" type="submit"><svg[^]*?<\/svg> Simpan<\/button><button class="ibtn del" type="button" data-action="admin:deletePose" data-id="8" title="Hapus pose" aria-label="Hapus pose 1-2 orang">/);
  assert.ok(!out.includes("Foto wajib diunggah"));
});

test("pose: foto baru dan draf tampil di panel; pose yang diubah di tab lain → kartu pertama tab aktif", () => {
  const out = posePage({ editing: "pose-7", images: { "pose-7": "/media/b.jpg" }, drafts: { "pose-7": { people_range_id: "2" } } });
  assert.match(out, /background-image:url\('\/media\/b\.jpg'\)"><input[^>]*data-key="7"/);
  assert.match(out, /id="po7r"[^>]*>(?:(?!<\/select>)[^])*<option value="2" selected>/);
  assert.match(out, /aria-label="Detail pose 1-2 orang"/, "label panel memakai jumlah orang tersimpan, bukan draf");
  assert.match(posePage({ editing: "pose-6" }), /data-id="7" aria-pressed="true"/);
});

test("pose: Pose Baru (editing pose-new atau tab kosong): kartu + menyala, ikon unggah, jumlah orang = tab, Tambah tanpa hapus, catatan foto wajib", () => {
  const out = posePage({ editing: "pose-new", poseTab: "2" });
  assert.ok(!out.includes('aria-pressed="true"'));
  assert.match(out, /<button class="pcard add on" type="button" data-action="admin:startEdit" data-key="pose-new"/);
  assert.match(out, /<aside class="card bdet pdet" aria-label="Pose baru"><h3 class="h3">Pose Baru<\/h3><form id="pose-form-new" novalidate data-submit="admin:addPose">/);
  assert.match(out, /<label class="pthumb big ppose" style=""><svg[^]*?data-change="admin:uploadPoseImage" data-key="new" aria-label="Foto pose baru">/);
  assert.match(out, /id="ponewr"[^>]*>(?:(?!<\/select>)[^])*<option value="2" selected>/);
  assert.match(out, /<svg[^]*?<\/svg> Tambah<\/button><\/div><p class="sm m" style="margin-top:10px">Foto wajib diunggah saat menambah pose\.<\/p>/);
  assert.ok(!out.includes("admin:deletePose"));
  const empty = render(posesView, { poses: [], images: { "pose-new": "/media/n.jpg" } });
  assert.match(empty, /aria-label="Pose baru"/);
  assert.match(empty, /background-image:url\('\/media\/n\.jpg'\)"><input[^>]*data-key="new"/);
  assert.match(empty, /data-tab="1">1-2 orang \(0\)/);
});
