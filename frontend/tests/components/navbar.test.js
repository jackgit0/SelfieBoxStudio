import { test } from "node:test";
import assert from "node:assert/strict";
import { Safe } from "../../js/core/html.js";
import { navbar, bottomBar } from "../../js/components/navbar.js";
import { flat } from "../helpers/markup.js";
import fs from "node:fs";

const browse = { title: "Jelajahi Studio", tab: "home" };
const guest = { user: null };
const customer = { user: { name: "Dewi <b>" } };

const tabRoutes = markup => [...flat(markup).matchAll(/<button class="tab[^"]*" data-route="([^"]+)">/g)].map(found => found[1]);

test("navbar tamu: tanpa nama user, tombol Masuk (/login) dan Daftar (/register)", () => {
  const markup = navbar(browse, guest);
  assert.ok(markup instanceof Safe);
  const text = flat(markup);
  assert.doesNotMatch(text, /uname|Dewi/);
  assert.match(text, /<button class="btn ghost sm" data-route="\/login">Masuk<\/button>/);
  assert.match(text, /<button class="btn sm" data-route="\/register">Daftar<\/button>/);
  assert.doesNotMatch(text, /id="menu"/);
});

test("navbar tamu: tab Booking dan Galeri membuka /login, Beranda dan Paket (publik) langsung ke halamannya", () => {
  assert.deepEqual(tabRoutes(navbar(browse, guest)), ["/browse", "/packages", "/login", "/login"]);
});

test("navbar: urutan Beranda, Paket, Booking, Galeri; Paket menyala di Pilihan Paket, Beranda tidak", () => {
  const text = flat(navbar({ title: "Pilihan Paket", tab: "packages" }, customer));
  assert.deepEqual([...text.matchAll(/<span>([^<]+)<\/span>/g)].map(found => found[1]), ["Beranda", "Paket", "Booking", "Galeri"]);
  assert.match(text, /<button class="tab on" data-route="\/packages">/);
  assert.match(text, /<button class="tab " data-route="\/browse">/);
  assert.equal((text.match(/class="tab on"/g) || []).length, 1);
});

test("navbar customer: nama di-escape tepat satu kali, tab ke halamannya", () => {
  const text = flat(navbar(browse, customer));
  assert.equal(text.split("Dewi &lt;b&gt;").length - 1, 1);
  assert.doesNotMatch(text, /Dewi <b>/);
  assert.deepEqual(tabRoutes(text), ["/browse", "/packages", "/bookings", "/gallery"]);
  assert.doesNotMatch(text, /data-route="\/login"/);
});

test("tab yang menyala mengikuti tab rute; judul seluler dari rute", () => {
  const text = flat(navbar({ title: "Booking Saya", tab: "my" }, customer));
  assert.match(text, /<button class="tab on" data-route="\/bookings">/);
  assert.match(text, /<button class="tab " data-route="\/browse">/);
  assert.match(text, /<div class="mtitle">Booking Saya<\/div>/);
  assert.equal((text.match(/class="tab on"/g) || []).length, 1);
  assert.equal((flat(navbar({ title: "Akun", tab: null }, customer)).match(/class="tab on"/g) || []).length, 0);
});

test("menu akun: Pengaturan Akun, Riwayat Pembayaran, Keluar lewat data-*; Mode Staf sudah dihapus", () => {
  const text = flat(navbar(browse, customer));
  assert.match(text, /<button class="avatar" aria-label="Menu akun" aria-haspopup="true" aria-expanded="false" data-action="ui:toggleMenu">/);
  assert.match(text, /<div id="menu" class="menu" hidden>/);
  assert.match(text, /data-route="\/account">[^]*?Pengaturan Akun<\/button>/);
  assert.match(text, /data-route="\/account\/payments">[^]*?Riwayat Pembayaran<\/button>/);
  assert.doesNotMatch(text, /Staf|staffToggle/);
  assert.match(text, /data-action="auth:confirmLogout">[^]*?Keluar<\/button>/);
  assert.doesNotMatch(text, /auth:logout/);
  assert.doesNotMatch(text, /onclick=/);
});


test("bilah bawah: empat tab, yang menyala dari rute, tamu ke /login kecuali Beranda dan Paket", () => {
  const text = flat(bottomBar({ tab: "gallery" }, customer));
  assert.match(text, /^<nav class="bottom">/);
  assert.deepEqual([...text.matchAll(/data-route="([^"]+)"/g)].map(found => found[1]), ["/browse", "/packages", "/bookings", "/gallery"]);
  assert.match(text, /<button class="on" data-route="\/gallery">/);
  assert.deepEqual([...flat(bottomBar({ tab: "home" }, guest)).matchAll(/data-route="([^"]+)"/g)].map(found => found[1]), ["/browse", "/packages", "/login", "/login"]);
  const onPackages = flat(bottomBar({ tab: "packages" }, guest));
  assert.match(onPackages, /<button class="on" data-route="\/packages">/);
  assert.match(onPackages, /<button class="" data-route="\/browse">/);
  assert.equal((onPackages.match(/class="on"/g) || []).length, 1);
});

test("bilah bawah seluler: empat kolom untuk Beranda, Paket, Booking, Galeri", () => {
  const css = fs.readFileSync(new URL("../../css/components.css", import.meta.url), "utf8");
  assert.match(css, /\.bottom\{display:grid;grid-template-columns:repeat\(4,1fr\)/);
});

test("navbar 761-900px: empat tab muat satu baris (merek tidak terlipat, tab tanpa ikon, padding lebih kecil)", () => {
  const css = fs.readFileSync(new URL("../../css/components.css", import.meta.url), "utf8");
  assert.match(css, /\.brand\{[^}]*white-space:nowrap/);
  const narrow = css.match(/@media \(min-width:761px\) and \(max-width:900px\)\{([^]*?)\n\}/);
  assert.ok(narrow, "ada blok @media 761-900px");
  assert.match(narrow[1], /\.tab svg\{display:none\}/);
  assert.match(narrow[1], /\.tab\{padding:8px 14px\}/);
  assert.match(narrow[1], /\.top\{padding:12px 20px\}/);
});
