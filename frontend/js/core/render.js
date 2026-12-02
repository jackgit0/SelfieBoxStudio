// Render (decisions.md 9 dan 39): shell (navbar + bilah bawah customer, sidebar admin, pembungkus form masuk, atau tanpa shell untuk landing)
// dipasang sekali per rute; perubahan store hanya merender ulang isi <main id="outlet">. Shell dipasang ulang bila path atau isinya berubah
// (judul, tab, nama user, login), jadi fokus di elemen shell tidak hilang saat outlet dirender ulang.
// Modul ini tidak menyentuh window/document saat diimpor; elemen akar dan document diberikan main.js.
import { html } from "./html.js";
import { navbar, bottomBar } from "../components/navbar.js";
import { adminHeader, adminSidebar, adminTitle } from "../components/adminSidebar.js";
import { renderToasts } from "../components/toast.js";

// nama rute + session = { admin } → "landing" | "auth" | "kiosk" | "admin" | "customer" (aturan render() lama);
// kiosk = Session Assistant di tablet studio, layar penuh tanpa sidebar admin
export function layoutOf(routeName, session) {
  if (routeName === "alive" && session.admin) {
    return "kiosk";
  }
  if (routeName === "landing") {
    return "landing";
  }
  if (routeName === "auth") {
    return "auth";
  }
  return session.admin ? "admin" : "customer";
}

// pilihan sidebar admin yang disimpan (persisted.side); nilai lain = otomatis menurut lebar layar
const SIDE_STATES = ["open", "closed"];

// options = { layout, route (entri tabel rute), session = { user, side } }; setiap shell memuat tepat satu #outlet
export function shellMarkup({ layout, route, session }) {
  if (layout === "landing") {
    return html`<div id="outlet"></div>`;
  }
  if (layout === "auth") {
    return html`<main id="outlet" class="authwrap"></main>`;
  }
  if (layout === "kiosk") {
    return html`<main id="outlet" class="kiosk"></main>`;
  }
  if (layout === "admin") {
    const side = SIDE_STATES.includes(session.side) ? session.side : null;
    // side-scrim = lapisan gelap di belakang laci sidebar di ponsel (hanya tampil saat .side-drawer, css/components.css)
    return html`<div class="${side ? `adm side-${side}` : "adm"}">
      ${adminSidebar(route, { side })}
      <main id="outlet" class="amain"></main>
      <div class="side-scrim" data-action="ui:toggleSide" aria-hidden="true"></div>
    </div>`;
  }
  return html`${navbar(route, session)}
    <main id="outlet" class="page"></main>
    ${bottomBar(route, session)}`;
}

// isi outlet: landing dan form masuk apa adanya (form masuk menampilkan toast-nya sendiri); customer dan kiosk = toast + isi; admin = header + toast + isi
export function composeOutlet({ layout, content, toast = {}, header = "" }) {
  if (layout === "landing" || layout === "auth") {
    return content;
  }
  if (layout === "admin") {
    return html`${header}${renderToasts(toast)}${content}`;
  }
  return html`${renderToasts(toast)}${content}`;
}

// root = elemen #app; resolve() = rute aktif setelah guard ({ route, path, params, query });
// before(match) = persiapan sebelum render; shell(match) dan outlet(match) = Safe; after(match) = setelah outlet terisi (lalu route.after)
export function createRenderer({ root, resolve, shell, outlet, before = () => {}, after = () => {} }) {
  let mounted = null;
  let outletElement = null;

  function mountShell(match, markup = String(shell(match))) {
    root.innerHTML = markup;
    outletElement = root.querySelector("#outlet");
    mounted = { path: match.path, markup };
  }

  function fillOutlet(match) {
    outletElement.innerHTML = String(outlet(match));
    after(match);
    if (match.route && typeof match.route.after === "function") {
      match.route.after(match);
    }
  }

  // render ulang outlet saja (shell dianggap tidak berubah); memasang shell hanya bila belum ada
  function renderOutlet() {
    const match = resolve();
    before(match);
    if (!outletElement) {
      mountShell(match);
    }
    fillOutlet(match);
  }

  function render() {
    const match = resolve();
    before(match);
    const markup = String(shell(match));
    if (!mounted || !outletElement || mounted.path !== match.path || mounted.markup !== markup) {
      mountShell(match, markup);
    }
    fillOutlet(match);
  }

  // setiap perubahan store (update/set tanpa silent) merender ulang
  function start(store) {
    return store.subscribe(() => render());
  }

  return { render, renderOutlet, mountShell, start };
}

// params rute berupa angka (id booking/studio) menjadi Number, seperti S.p.id lama
function numericParams(params) {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [key, /^\d+$/.test(value) ? Number(value) : value]),
  );
}

// Kait halaman untuk createRenderer (main.js): before = catat rute aktif di runtime.route (dibaca view dan controller), mode form masuk,
// ubah jadwal yang dibuka lewat URL (BookingController.syncReschedule), simpan booking berjalan per tab;
// shell = navbar/sidebar menurut layout; outlet = isi view rute (route.view) dengan toast, dan header admin di panel admin.
export function createPageHooks({ store, syncReschedule }) {
  const layoutNow = () => {
    const state = store.get();
    return layoutOf(state.runtime.route.name, { admin: state.persisted.admin });
  };
  return {
    before(match) {
      const route = match.route;
      const params = numericParams(match.params);
      const runtime = {
        route: { name: route.name, path: match.path, params, query: match.query, title: route.title, tab: route.tab },
      };
      if (route.name === "auth") {
        runtime.auth = { ...store.get().runtime.auth, mode: route.params.mode };
      }
      store.update("runtime", runtime, { silent: true });
      if (route.name === "time") {
        syncReschedule(params.id); // /bookings/:id/reschedule dibuka langsung; /book/time melepas ubah jadwal
      }
      store.persistSession();
      if (layoutNow() === "admin" && route.name !== "astudio") {
        store.update("admin", { studioDone: null }, { silent: true }); // notifikasi "Studio berhasil ditambahkan" hanya di halaman Studio
      }
    },
    shell(match) {
      const persisted = store.get().persisted;
      return shellMarkup({
        layout: layoutNow(),
        route: match.route,
        session: { user: persisted.me ? persisted.user : null, side: persisted.side },
      });
    },
    outlet(match) {
      const state = store.get();
      const layout = layoutNow();
      const content = typeof match.route.view === "function" ? match.route.view(state, match) : "";
      const admin = state.admin || {};
      const header =
        layout === "admin"
          ? adminHeader({
              route: match.route,
              title: adminTitle(match.route, admin),
              mustChange: Boolean(admin.me && admin.me.must_change),
              query: admin.query,
            })
          : "";
      return composeOutlet({ layout, content, toast: state.runtime.toast, header });
    },
  };
}

const MENU_BUTTON = '[data-action="ui:toggleMenu"]';
const SIDE_BUTTON = '[data-action="ui:toggleSide"].side-tg';
// batas lebar yang sama dengan css/components.css: ≤1000px sidebar ciut bila belum ada pilihan, ≤760px pilihan diabaikan (rail + laci sementara)
const NARROW = "(max-width:1000px)";
const PHONE = "(max-width:760px)";

// menu akun di navbar: data-action="ui:toggleMenu" membuka/menutup; klik di mana pun selain tombol avatar menutupnya.
// Sidebar admin: data-action="ui:toggleSide" membuka/menciutkan dengan mengganti kelas .adm langsung (tanpa render ulang, jadi form yang
// sedang diubah tidak kehilangan isinya); pilihan disimpan diam-diam di persisted.side kecuali di ponsel, tempat sidebar terbuka
// sebagai laci sementara (.side-drawer) yang tertutup oleh Esc, klik menu, klik lapisan gelap, atau pindah halaman (shell dipasang ulang).
// Mengembalikan { syncSide } untuk kait after renderer: menyelaraskan aria tombol dengan lebar layar.
export function installShellActions({ registerActions, document, store = null, matchMedia = null }) {
  const matches = query => Boolean(matchMedia && matchMedia(query).matches);

  function setOpen(menu, open) {
    menu.hidden = !open;
    const button = document.querySelector(MENU_BUTTON);
    if (button) {
      button.setAttribute("aria-expanded", String(open));
    }
  }

  // keadaan sidebar yang tampil sekarang: phone = laci ponsel, open = label terlihat
  function sideState(adm) {
    const list = adm.classList;
    if (matches(PHONE)) {
      return { phone: true, open: list.contains("side-drawer") };
    }
    if (list.contains("side-open") || list.contains("side-closed")) {
      return { phone: false, open: list.contains("side-open") };
    }
    return { phone: false, open: !matches(NARROW) };
  }

  function syncSide() {
    const adm = document.querySelector(".adm");
    if (!adm) {
      return;
    }
    if (!matches(PHONE)) {
      adm.classList.remove("side-drawer");
    }
    const { open } = sideState(adm);
    const button = document.querySelector(SIDE_BUTTON);
    if (button) {
      button.setAttribute("aria-expanded", String(open));
      button.setAttribute("aria-label", open ? "Ciutkan menu" : "Perluas menu");
    }
  }

  function toggleSide() {
    const adm = document.querySelector(".adm");
    if (!adm) {
      return;
    }
    const { phone, open } = sideState(adm);
    if (phone) {
      adm.classList.toggle("side-drawer", !open);
    } else {
      const side = open ? "closed" : "open";
      adm.classList.remove("side-open", "side-closed");
      adm.classList.add(`side-${side}`);
      if (store) {
        store.update("persisted", { side }, { silent: true });
      }
    }
    syncSide();
  }

  function closeDrawer() {
    const adm = document.querySelector(".adm");
    if (!adm || !adm.classList.contains("side-drawer")) {
      return false;
    }
    adm.classList.remove("side-drawer");
    syncSide();
    return true;
  }

  registerActions({
    "ui:toggleMenu": () => {
      const menu = document.querySelector("#menu");
      if (menu) {
        setOpen(menu, menu.hidden);
      }
    },
    "ui:toggleSide": toggleSide,
  });
  document.addEventListener("click", event => {
    const target = event.target;
    if (!target || typeof target.closest !== "function") {
      return;
    }
    if (target.closest(".side [data-route]")) {
      closeDrawer(); // klik menu di laci ponsel (rute yang sama tidak memasang ulang shell)
    }
    if (target.closest(MENU_BUTTON)) {
      return;
    }
    const menu = document.querySelector("#menu");
    if (menu && !menu.hidden) {
      setOpen(menu, false);
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && closeDrawer()) {
      const button = document.querySelector(SIDE_BUTTON);
      if (button) {
        button.focus();
      }
    }
  });
  if (matchMedia) {
    for (const query of [NARROW, PHONE]) {
      const list = matchMedia(query);
      if (list && typeof list.addEventListener === "function") {
        list.addEventListener("change", syncSide);
      }
    }
  }
  return { syncSide };
}
