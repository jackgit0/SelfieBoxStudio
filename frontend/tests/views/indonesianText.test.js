// Teks pelanggan berbahasa Indonesia (rencana customer-ui-revisi fase 4): label bahasa Inggris di landing, Browse, Detail Studio,
// Paket & Pembayaran, Pengaturan Akun, halaman masuk dan popup booking diganti. Kata serapan yang lazim (Booking, Studio, Paket, …) tetap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { landingView, LANDING_SECTIONS } from "../../js/views/landing.js";
import { browseView } from "../../js/views/customer/browse.js";
import { studioView } from "../../js/views/customer/studio.js";
import { payView } from "../../js/views/customer/pay.js";
import { accountView } from "../../js/views/customer/account.js";
import { loginView } from "../../js/views/auth/login.js";
import { loginRequiredModal, sessionExpiredModal } from "../../js/views/customer/bookingPopups.js";
import { ROUTES } from "../../js/core/router.js";
import { sampleState } from "../helpers/fixtures.js";
import { flat } from "../helpers/markup.js";

// teks yang tampil: isi di antara tag, ditambah aria-label / title / placeholder (dibacakan atau tampil saat hover)
function visible(markup) {
  const text = flat(markup);
  const attrs = [...text.matchAll(/\s(?:aria-label|title|placeholder)="([^"]*)"/g)].map(found => found[1]);
  return [text.replace(/<[^>]*>/g, " "), ...attrs].join(" ").replace(/\s+/g, " ");
}
const ENGLISH = /\b(Book Now|Check Out|Join Sekarang|Contact Us|About|Home|Browse|self-service|Edit Profil|[Ll]ogin)\b/;

const draft = { studio: 1, date: "2026-11-27", slot: "2026-11-27 10:00" };
const quote = { studio_fee: 0, total: 90000, mainDisc: 0, pct: 0 };
const user = { id: 5, name: "Dewi", email: "d@x.id", phone: "0812345678" };
const now = new Date(2026, 10, 25, 9, 30);
const route = (name, path, params = {}) => ({ route: { name, params }, params, query: {}, path });
const contact = { n: "", e: "", m: "", ok: "", err: "", busy: false };

const pages = {
  landing: () => landingView(sampleState({ runtime: { contact } }), route("landing", "/"), { brand: "SelfieBox Studio", wa: "", email: "", now }),
  browse: () => browseView(sampleState(), route("home", "/browse"), now),
  studio: () => studioView(sampleState(), { ...route("studio", "/studios/1"), params: { id: "1" } }),
  pay: () => payView(sampleState({ persisted: { pkg: 2, me: null, user: null }, booking: { ...draft, quote }, runtime: { route: { name: "pay", params: {}, query: {} } } }), route("pay", "/book/pay")),
  akunProfil: () => accountView(sampleState({ persisted: { me: 5, user } }), route("account", "/account", { tab: "profile" }), { invoiceUrl: () => "" }),
  akunBayar: () => accountView(sampleState({ persisted: { me: 5, user } }), route("account", "/account/payments", { tab: "pay" }), { invoiceUrl: () => "" }),
  masuk: () => loginView(sampleState({ persisted: { draft }, booking: { ...draft, quote: { total: 1 } }, runtime: { auth: { mode: "login", resetToken: "" } } }), route("auth", "/login", { mode: "login" })),
};

test("halaman pelanggan dan landing tanpa label bahasa Inggris (Book Now, Check Out, Join Sekarang, Contact Us, About, Home, Browse, login …)", () => {
  for (const [name, render] of Object.entries(pages)) {
    const text = visible(render());
    assert.ok(text.length > 50, name); // halamannya memang tergambar (riwayat kosong pun > 50 karakter)
    assert.doesNotMatch(text, ENGLISH, name);
  }
});

test("popup Belum Login dan Sesi Masuk Berakhir: judul, isi dan tombol berbahasa Indonesia", () => {
  for (const modal of [loginRequiredModal(), sessionExpiredModal()]) {
    const text = [modal.title, visible(modal.body), ...modal.buttons.map(button => button.label)].join(" ");
    assert.doesNotMatch(text, ENGLISH, modal.title);
  }
  assert.equal(sessionExpiredModal().title, "Sesi Masuk Berakhir");
  assert.match(String(loginRequiredModal().body), /Kamu belum masuk\. Silakan masuk terlebih dahulu untuk membooking sesi\./);
  assert.equal(String(sessionExpiredModal().body), "<p>Sesi masuk kamu sudah berakhir. Silakan masuk kembali untuk melanjutkan.</p>");
});

test("judul bilah atas seluler: tidak ada judul rute pelanggan yang memakai Browse/Home", () => {
  for (const item of ROUTES.filter(item => item.access !== "admin" && item.title)) assert.doesNotMatch(item.title, ENGLISH, item.path);
  assert.equal(ROUTES.find(item => item.path === "/browse").title, "Jelajahi Studio");
});

test("landing: menu Beranda, Tentang, Fasilitas, Keterangan, Kontak; label bagian, ajakan dan tagline baru", () => {
  assert.deepEqual(LANDING_SECTIONS, [["home", "Beranda"], ["about", "Tentang"], ["fasilitas", "Fasilitas"], ["keterangan", "Keterangan"], ["kontak", "Kontak"]]);
  const text = flat(pages.landing());
  assert.match(text, /<span class="tag">Studio foto mandiri<\/span>/);
  assert.match(text, /<span class="eyebrow">Tentang<\/span>/);
  assert.match(text, /SelfieBox Studio adalah studio foto mandiri: kamu memesan jadwal/);
  assert.match(text, /<h2>Siap bergaya\? Daftar Sekarang!<\/h2>/);
  assert.match(text, /<span class="eyebrow">Kontak<\/span><h2 class="sec-h">Ada pertanyaan\? Hubungi kami<\/h2>/);
  assert.equal(text.match(/>Daftar Sekarang</g).length, 3); // navbar, hero, ajakan di bawah
  // id bagian dan nama aksi tidak berubah
  assert.match(text, /<section id="about" class="sec">/);
  assert.match(text, /<section id="kontak" class="sec">/);
});

test("Detail Studio Pesan Sekarang, Bayar Sekarang, Jelajahi Studio, Ubah Profil", () => {
  assert.match(flat(pages.studio()), /data-action="booking:start" data-id="1">Pesan Sekarang<\/button>/);
  assert.match(flat(pages.pay()), /data-action="payment:confirm">Bayar Sekarang<\/button>/);
  assert.match(flat(pages.browse()), /<h1 class="h1">Jelajahi Studio<\/h1>/);
  assert.match(flat(pages.akunProfil()), /<h3 class="h3">Ubah Profil<\/h3>/);
  assert.match(flat(pages.akunBayar()), /<button class="" data-route="\/account">Ubah Profil<\/button>/);
  assert.match(visible(pages.masuk()), /Sesi foto mandiri, tinggal pilih dan datang\. .*Kamu belum masuk\. Silakan masuk terlebih dahulu/);
});
