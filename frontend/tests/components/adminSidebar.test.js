import { test } from "node:test";
import assert from "node:assert/strict";
import { Safe } from "../../js/core/html.js";
import { ROUTES } from "../../js/core/router.js";
import { adminSidebar, adminHeader, adminTitle } from "../../js/components/adminSidebar.js";
import { flat } from "../helpers/markup.js";

const routeOf = path => ROUTES.find(route => route.path === path);

test("sembilan menu dari tabel rute, urut seperti dulu (AMENU)", () => {
  const markup = adminSidebar(routeOf("/admin"));
  assert.ok(markup instanceof Safe);
  const items = [...flat(markup).matchAll(/<button class="[^"]*" data-route="([^"]+)" data-tip="([^"]+)"><svg[^]*?<\/svg> <span class="lbl">([^<]+)<\/span><\/button>/g)].map(found => {
    assert.equal(found[2], found[3]); // tooltip rail = label
    return [found[1], found[3]];
  });
  assert.deepEqual(items, [["/admin", "Dashboard"], ["/admin/users", "Pengguna"], ["/admin/studios", "Studio"], ["/admin/bookings", "Booking"], ["/admin/props", "Properti"], ["/admin/poses", "Pose"], ["/admin/transactions", "Transaksi"], ["/admin/packages", "Paket &amp; Diskon"], ["/admin/account", "Akun Admin"]]);
});

test("menu yang menyala mengikuti rute; Keluar lewat data-action", () => {
  const text = flat(adminSidebar(routeOf("/admin/studios")));
  assert.match(text, /<button class="on" data-route="\/admin\/studios" data-tip="Studio">/);
  assert.equal((text.match(/class="on"/g) || []).length, 1);
  assert.match(text, /<button data-action="auth:logout" data-tip="Keluar"><svg[^]*?<\/svg> <span class="lbl">Keluar<\/span><\/button>/);
  assert.match(text, /<aside class="side" id="admin-side"><div class="side-top"><h3>Admin<\/h3><button class="side-tg" data-action="ui:toggleSide"/);
  assert.match(text, /<nav aria-label="Menu admin">[^]*<\/nav>/);
  assert.doesNotMatch(text, /onclick=/);
});

test("peringatan password bawaan hanya bila ditandai", () => {
  const route = routeOf("/admin/account");
  assert.match(flat(adminHeader({ route, title: "Akun Admin", mustChange: true })), /^<div class="toast err">⚠ Anda masih memakai password bawaan\./);
  assert.doesNotMatch(flat(adminHeader({ route, title: "Akun Admin", mustChange: false })), /toast err/);
});

test("judul halaman dan kotak cari hanya untuk halaman yang bisa dicari", () => {
  const searchable = ROUTES.filter(route => route.searchable).map(route => route.name);
  assert.deepEqual(searchable, ["acust", "astudio", "abook", "aprop", "atrx"]); // Pose tanpa kotak cari (foto + jumlah orang, tanpa teks)
  const text = flat(adminHeader({ route: routeOf("/admin/users"), title: "Daftar Pengguna", query: 'a"b' }));
  assert.match(text, /<div class="ahead"><h1>Daftar Pengguna<\/h1><div class="search"><svg[^]*?<\/svg><input placeholder="Search\.\.\." aria-label="Cari" value="a&quot;b" data-change="admin:search"><\/div><\/div>/);
  assert.doesNotMatch(flat(adminHeader({ route: routeOf("/admin"), title: "Administrasi Pendapatan" })), /search/);
});

test("adminTitle: judul rute, Daftar Studio dengan jumlah studio bila sudah dimuat", () => {
  assert.equal(adminTitle(routeOf("/admin"), {}), "Administrasi Pendapatan");
  assert.equal(adminTitle(routeOf("/admin/studios"), { studios: null }), "Daftar Studio");
  assert.equal(adminTitle(routeOf("/admin/studios"), { studios: [{}, {}, {}] }), "Daftar Studio (3)");
});

test("adminTitle: Daftar Properti (n) mengikuti saringan studio dan kotak cari (Figma Admin - Properti); belum dimuat → tanpa jumlah", () => {
  const props = [{ id: 1, name: "Topi", category: "Topi", studio_id: 1 }, { id: 2, name: "Kalung", category: "Kalung", studio_id: 2 }, { id: 3, name: "Topi Sport", category: "Topi", studio_id: 2 }];
  assert.equal(adminTitle(routeOf("/admin/props"), { properties: null }), "Daftar Properti");
  assert.equal(adminTitle(routeOf("/admin/props"), { properties: props, query: "", propertyStudio: "" }), "Daftar Properti (3)");
  assert.equal(adminTitle(routeOf("/admin/props"), { properties: props, query: "", propertyStudio: "2" }), "Daftar Properti (2)");
  assert.equal(adminTitle(routeOf("/admin/props"), { properties: props, query: "topi", propertyStudio: "2" }), "Daftar Properti (1)");
  assert.equal(adminTitle(routeOf("/admin/props"), { properties: [], query: "" }), "Daftar Properti (0)");
});

test("tombol buka/ciutkan sidebar: aria mengikuti pilihan tersimpan (tanpa pilihan = terbuka, diselaraskan setelah dipasang)", () => {
  const route = routeOf("/admin");
  const toggle = side => flat(adminSidebar(route, { side })).match(/<button class="side-tg"[^>]*>/)[0];
  for (const side of [undefined, "open"]) {
    assert.match(toggle(side), /aria-controls="admin-side" aria-expanded="true" aria-label="Ciutkan menu"/);
  }
  assert.match(toggle("closed"), /aria-expanded="false" aria-label="Perluas menu"/);
});
