// Sidebar dan header halaman admin (dulu adminShell(), AMENU, ATITLE dan SEARCHABLE di admin.js), dibangun dari tabel rute (core/router.js).
// Sidebar = bagian shell (dipasang sekali per rute); header = bagian atas outlet, karena judul "(n)" dan peringatan password berubah tanpa pindah rute.
import { html } from "../core/html.js";
import { BRAND } from "../config.js";
import { ROUTES } from "../core/router.js";
import { icon } from "./icon.js";

const MUST_CHANGE =
  "⚠ Anda masih memakai password bawaan. Ganti password sekarang — fitur admin lain terkunci sampai password diganti.";

// options = { side }: pilihan tersimpan persisted.side ("open" | "closed"; tanpa pilihan = otomatis menurut lebar layar, lihat css/components.css).
// Label tetap di DOM saat sidebar ciut (rail ikon): disembunyikan secara visual saja, jadi pembaca layar tetap membacanya;
// data-tip = tooltip label di rail. aria-expanded tombol diselaraskan setelah dipasang (core/render.js syncSide) karena lebar layar tidak diketahui view.
export function adminSidebar(route, { side } = {}, routes = ROUTES) {
  const open = side !== "closed";
  const items = routes
    .filter(item => item.menu)
    .map(
      item =>
        html`<button
          class="${item.name === route.name ? "on" : ""}"
          data-route="${item.path}"
          data-tip="${item.menu.label}"
        >
          ${icon(item.menu.icon, 20)} <span class="lbl">${item.menu.label}</span>
        </button>`,
    );
  return html`<aside class="side" id="admin-side">
    <div class="side-top">
      <h3>Admin</h3>
      <button
        class="side-tg"
        data-action="ui:toggleSide"
        aria-controls="admin-side"
        aria-expanded="${String(open)}"
        aria-label="${open ? "Ciutkan menu" : "Perluas menu"}"
      >
        ${icon("menu", 20)}
      </button>
    </div>
    <nav aria-label="Menu admin">${items}</nav>
    <div class="foot">
      <div class="sm m side-brand">${BRAND}</div>
      <button data-action="auth:logout" data-tip="Keluar">${icon("logout", 20)} <span class="lbl">Keluar</span></button>
    </div>
  </aside>`;
}

// judul halaman; rute dengan count menambahkan jumlah isi slice admin itu bila sudah dimuat. count berupa fungsi (admin) → daftar | null
// bila jumlahnya mengikuti saringan halaman (Daftar Properti: saringan studio dan kotak cari)
export function adminTitle(route, admin = {}) {
  const list = typeof route.count === "function" ? route.count(admin) : route.count ? admin[route.count] : null;
  return route.title + (list ? ` (${list.length})` : "");
}

// options = { route, title, mustChange, query }; kotak cari hanya di rute searchable, nilainya dikirim lewat data-change="admin:search"
export function adminHeader({ route, title, mustChange = false, query = "" }) {
  const search = route.searchable
    ? html`<div class="search">
        ${icon("search", 18)}<input
          placeholder="Search..."
          aria-label="Cari"
          value="${query}"
          data-change="admin:search"
        />
      </div>`
    : "";
  return html`${mustChange ? html`<div class="toast err">${MUST_CHANGE}</div>` : ""}
    <div class="ahead">
      <h1>${title}</h1>
      ${search}
    </div>`;
}
