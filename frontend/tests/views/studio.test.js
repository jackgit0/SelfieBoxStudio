import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Safe } from "../../js/core/html.js";
import { studioView, studioUnavailable } from "../../js/views/customer/studio.js";
import { sampleState } from "../helpers/fixtures.js";
import { flat } from "../helpers/markup.js";

const matchFor = id => ({ route: { name: "studio" }, params: { id: flat(id) }, query: {}, path: `/studios/${id}` });
const propNames = text => [...text.matchAll(/<div class="pinfo"><b>([^<]*)<\/b>/g)].map(found => found[1]);

test("studioView: detail studio dengan Pesan Sekarang (booking:start) dan bintang bookmark", () => {
  const markup = studioView(sampleState({ persisted: { bm: [1] } }), matchFor(1));
  assert.ok(markup instanceof Safe);
  const text = flat(markup);
  assert.match(text, /<button class="back" data-route="\/browse"><svg[^]*?<\/svg> Kembali<\/button>/);
  assert.match(text, /<h1 class="h2">Melati<\/h1><button class="star on" aria-label="Favorit" data-action="studio:toggleBookmark" data-id="1">/);
  assert.match(text, /<button class="btn" data-action="booking:start" data-id="1">Pesan Sekarang<\/button>/);
  assert.doesNotMatch(text, /Jl\. Veteran/); // studio tanpa alamat
  assert.doesNotMatch(text, /onclick=/);
});

const tabs = text => [...text.matchAll(/<button class="tabx[^"]*" data-action="studio:scrollToCategory" data-category="([^"]*)"/g)].map(found => found[1]);
const anchors = text => [...text.matchAll(/<div class="prop[^"]*pstart" id="([^"]*)" data-cat="([^"]*)">/g)].map(found => `${found[1]}=${found[2]}`);

test("properti: semua kartu dalam satu grid, tab Semua aktif (aria-current), kategori kosong = Lainnya", () => {
  const text = flat(studioView(sampleState(), matchFor(1)));
  assert.deepEqual(propNames(text), ["Latar Merah", "Topi", "Bingkai"]);
  assert.deepEqual(tabs(text), ["Semua", "Background", "Aksesori", "Lainnya"]);
  assert.match(text, /<div id="props"><h2 class="h2">Properti<\/h2><p class="sub">Background dan aksesori yang tersedia di studio ini\.<\/p><nav class="tabsx" aria-label="Kategori properti">/);
  assert.match(text, /<button class="tabx on" data-action="studio:scrollToCategory" data-category="Semua" aria-current="true">Semua<\/button>/);
  assert.match(text, /<button class="tabx" data-action="studio:scrollToCategory" data-category="Background">Background<\/button>/);
  assert.equal(text.match(/aria-current/g).length, 1);
  assert.doesNotMatch(text, /setPropertyCategory/);
});

test("properti: dikelompokkan per kategori (urutan kemunculan pertama); kartu pertama tiap kategori = jangkar baris baru", () => {
  const properties = [
    { id: 1, name: "Topi A", category: "Topi", qty: 1, studio_id: 1 },
    { id: 2, name: "Latar A", category: "Background", qty: 1, studio_id: 1 },
    { id: 3, name: "Topi B", category: "Topi", qty: 1, studio_id: 1 },
    { id: 4, name: "Bingkai", category: "", qty: 1, studio_id: 1 },
    { id: 5, name: "Latar B", category: "Background", qty: 1, studio_id: 1 },
    { id: 6, name: "Kacamata Bulat", category: "Kaca Mata!", qty: 1, studio_id: 1 },
    { id: 7, name: "Kacamata Kotak", category: "kaca-mata", qty: 1, studio_id: 1 },
  ];
  const text = flat(studioView(sampleState({ master: { properties } }), matchFor(1)));
  assert.deepEqual(propNames(text), ["Topi A", "Topi B", "Latar A", "Latar B", "Bingkai", "Kacamata Bulat", "Kacamata Kotak"]);
  assert.deepEqual(tabs(text), ["Semua", "Topi", "Background", "Lainnya", "Kaca Mata!", "kaca-mata"]);
  // id unik walau slug kategori sama
  assert.deepEqual(anchors(text), ["pcat-topi=Topi", "pcat-background=Background", "pcat-lainnya=Lainnya", "pcat-kaca-mata=Kaca Mata!", "pcat-kaca-mata-2=kaca-mata"]);
  assert.match(text, /<div class="prop"><div class="pimg">[^]*?<b>Topi B<\/b>/);
});

test("properti: persisted.pCat lama diabaikan (tidak menyaring)", () => {
  const text = flat(studioView(sampleState({ persisted: { pCat: "Background" } }), matchFor(1)));
  assert.deepEqual(propNames(text), ["Latar Merah", "Topi", "Bingkai"]);
  assert.match(text, /<button class="tabx on" data-action="studio:scrollToCategory" data-category="Semua" aria-current="true">/);
});

test("properti: hanya milik studio ini (Jumlah per studio); studio tanpa properti → pesan tanpa tab", () => {
  const text = flat(studioView(sampleState(), matchFor(2)));
  assert.deepEqual(propNames(text), ["Latar Merah", "Topi"]);
  assert.match(text, /<b>Topi<\/b><small>Qty\. 3<\/small>/);
  assert.deepEqual(tabs(text), ["Semua", "Background", "Aksesori"]);
  const empty = flat(studioView(sampleState({ master: { properties: [{ id: 1, name: "Topi", category: "Topi", qty: 1, studio_id: 1 }] } }), matchFor(2)));
  assert.match(empty, /<div class="props"><p class="m">Belum ada properti untuk studio ini\.<\/p><\/div>/);
  assert.doesNotMatch(empty, /tabsx|scrollToCategory|data-cat=/);
});

test("properti: stok habis ditandai, gambar/warna/emoji sebagai visual", () => {
  const text = flat(studioView(sampleState(), matchFor(1)));
  assert.match(text, /<div class="prop off pstart" id="pcat-aksesori" data-cat="Aksesori"><div class="pimg" style="background-image:url\('\/img\/prop-topi-klasik.jpg'\)"><\/div><div class="pinfo"><b>Topi<\/b><small>Habis<\/small>/);
  assert.match(text, /<div class="pimg" style="background:#c33"><\/div><div class="pinfo"><b>Latar Merah<\/b><small>Qty. 2<\/small>/);
  assert.match(text, /<div class="pimg">🖼️<\/div>/);
});

test("studio yang disembunyikan atau tidak dikenal: \"Studio tidak tersedia\" dengan tombol ke Browse", () => {
  for (const id of [9, 404]) {
    const text = flat(studioView(sampleState(), matchFor(id)));
    assert.match(text, /<h1 class="h1">Studio tidak tersedia<\/h1>/);
    assert.match(text, /<button class="btn" data-route="\/browse">Cari studio lain<\/button>/);
  }
});

test("studioUnavailable saat reschedule: kembali ke detail booking", () => {
  assert.match(flat(studioUnavailable({ rescheduleId: 12 })), /<button class="btn" data-route="\/bookings\/12">Kembali ke booking<\/button>/);
  assert.match(flat(studioUnavailable()), /data-route="\/browse">Cari studio lain/);
});

test("nama, deskripsi, kategori dan nama properti di-escape", () => {
  const studio = { id: 1, name: "<i>M</i>", description: "a & b", img: "", price: 0 };
  const state = sampleState({ master: { studios: [studio], allStudios: [studio], properties: [{ id: 1, name: "<b>x</b>", category: "\"Q\"", qty: 1, studio_id: 1 }] } });
  const text = flat(studioView(state, matchFor(1)));
  assert.match(text, /&lt;i&gt;M&lt;\/i&gt;/);
  assert.match(text, /a &amp; b/);
  assert.match(text, /data-category="&quot;Q&quot;">&quot;Q&quot;<\/button>/);
  assert.match(text, /id="pcat-q" data-cat="&quot;Q&quot;">/);
  assert.match(text, /<b>&lt;b&gt;x&lt;\/b&gt;<\/b>/);
});

test("CSS tab properti: teks seperti Figma (aktif biru bergaris bawah), menempel di bawah navbar, satu baris yang digeser, kategori mulai di baris baru", () => {
  const css = fs.readFileSync(new URL("../../css/pages/booking.css", import.meta.url), "utf8");
  const rule = selector => (css.match(new RegExp(`(?:^|\\})${selector.replace(/[.*[\]]/g, "\\$&")}\\{([^}]*)\\}`, "m")) || [])[1] || "";
  const tabsx = rule(".tabsx");
  for (const part of ["position:sticky", "top:", "z-index:", "background:var(--bg)", "flex-wrap:nowrap", "overflow-x:auto", "scrollbar-width:none", "gap:22px"]) {
    assert.ok(tabsx.includes(part), `.tabsx ${part}`);
  }
  assert.match(css, /\.tabsx::-webkit-scrollbar\{display:none\}/);
  const tab = rule(".tabx");
  for (const part of ["flex:none", "border:0", "background:none", "border-radius:0", "color:var(--ink)", "font-size:16px"]) {
    assert.ok(tab.includes(part), `.tabx ${part}`);
  }
  assert.match(rule(".tabx.on"), /color:var\(--blue\)/);
  assert.match(rule(".tabx.on"), /box-shadow:inset 0 -1\.5px 0 var\(--blue\)/);
  assert.match(rule(".prop.pstart"), /grid-column-start:1/);
  // navbar desktop 60,5px: tab bar menempel di 60px (tanpa celah), kartu berhenti tepat di bawahnya (60 + 45,5 tab bar)
  assert.match(tabsx, /top:60px/);
  assert.match(rule("[data-cat],#props"), /scroll-margin-top:106px/);
  // pesan studio tanpa properti selebar grid, tidak terlipat di satu sel 190px
  assert.match(rule(".props>.m"), /grid-column:1\/-1/);
  assert.doesNotMatch(css, /gradient/);
});
