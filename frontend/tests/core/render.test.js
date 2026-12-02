import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../../js/core/store.js";
import { createRenderer, createPageHooks, layoutOf, shellMarkup, composeOutlet, installShellActions } from "../../js/core/render.js";
import { createInitialState } from "../../js/core/state.js";
import { createFakeStorage } from "../helpers/fakeStorage.js";
import { ROUTES } from "../../js/core/router.js";
import { html } from "../../js/core/html.js";
import { flat } from "../helpers/markup.js";

// elemen palsu: mencatat setiap penulisan innerHTML; root.querySelector("#outlet") memberi outlet yang dibuat saat shell dipasang
function fakeDom() {
  const writes = { root: 0, outlet: 0 };
  let outlet = null;
  const root = {
    markup: "",
    get innerHTML() {
      return this.markup;
    },
    set innerHTML(value) {
      writes.root++;
      this.markup = value;
      outlet = value.includes('id="outlet"') ? fakeOutlet() : null;
    },
    querySelector(selector) {
      return selector === "#outlet" ? outlet : null;
    },
  };
  function fakeOutlet() {
    return {
      markup: "",
      set innerHTML(value) {
        writes.outlet++;
        this.markup = value;
      },
      get innerHTML() {
        return this.markup;
      },
    };
  }
  return { root, writes, outlet: () => outlet };
}

const routeOf = path => ROUTES.find(route => route.path === path);

function setup({ path = "/browse", afterHook = null } = {}) {
  const dom = fakeDom();
  const store = createStore({ runtime: { count: 0 }, persisted: { name: "Dewi" } });
  let current = { route: { ...routeOf(path), after: afterHook }, path, params: {}, query: {} };
  const calls = { before: 0, after: 0 };
  const renderer = createRenderer({
    root: dom.root,
    resolve: () => current,
    before: () => calls.before++,
    shell: match => html`<header>${store.get().persisted.name}</header><main id="outlet" data-path="${match.path}"></main>`,
    outlet: () => html`<p>${store.get().runtime.count}</p>`,
    after: () => calls.after++,
  });
  return { dom, store, renderer, calls, go: (next, after = null) => (current = { route: { ...routeOf(next), after }, path: next, params: {}, query: {} }) };
}

test("render pertama memasang shell lalu mengisi outlet", () => {
  const { dom, renderer, calls } = setup();
  renderer.render();
  assert.equal(dom.writes.root, 1);
  assert.equal(dom.writes.outlet, 1);
  assert.equal(dom.outlet().innerHTML, "<p>0</p>");
  assert.deepEqual(calls, { before: 1, after: 1 });
});

test("perubahan store hanya merender ulang outlet", () => {
  const { dom, store, renderer } = setup();
  renderer.start(store);
  renderer.render();
  const outletBefore = dom.outlet();
  store.update("runtime", { count: 5 });
  assert.equal(dom.writes.root, 1);
  assert.equal(dom.writes.outlet, 2);
  assert.equal(dom.outlet(), outletBefore); // elemen yang sama: fokus di shell tidak hilang
  assert.equal(dom.outlet().innerHTML, "<p>5</p>");
  store.update("runtime", { count: 6 }, { silent: true });
  assert.equal(dom.writes.outlet, 2);
});

test("pindah rute memasang ulang shell", () => {
  const { dom, renderer, go } = setup();
  renderer.render();
  go("/bookings");
  renderer.render();
  assert.equal(dom.writes.root, 2);
  assert.match(dom.root.innerHTML, /data-path="\/bookings"/);
});

test("isi shell yang berubah (mis. nama di navbar) memasang ulang shell di rute yang sama", () => {
  const { dom, store, renderer } = setup();
  renderer.start(store);
  renderer.render();
  store.update("persisted", { name: "Dewi Baru" });
  assert.equal(dom.writes.root, 2);
  assert.match(dom.root.innerHTML, /Dewi Baru/);
});

test("renderOutlet tidak pernah memasang ulang shell", () => {
  const { dom, store, renderer } = setup();
  renderer.render();
  store.update("persisted", { name: "Lain" }, { silent: true });
  renderer.renderOutlet();
  assert.equal(dom.writes.root, 1);
  assert.equal(dom.writes.outlet, 2);
});

test("after() milik rute dijalankan setelah outlet terisi", () => {
  const seen = [];
  const { dom, renderer } = setup({ afterHook: match => seen.push([match.path, dom.outlet().innerHTML]) });
  renderer.render();
  assert.deepEqual(seen, [["/browse", "<p>0</p>"]]);
});

test("layoutOf: landing, form masuk, admin, customer", () => {
  assert.equal(layoutOf("landing", { admin: false }), "landing");
  assert.equal(layoutOf("auth", { admin: false }), "auth");
  assert.equal(layoutOf("adash", { admin: true }), "admin");
  assert.equal(layoutOf("home", { admin: false }), "customer");
});

test("shellMarkup: setiap layout punya satu outlet; customer dengan navbar dan bilah bawah, admin dengan sidebar", () => {
  const session = { user: { name: "Dewi" }, staff: false };
  const count = markup => (flat(markup).match(/id="outlet"/g) || []).length;
  const landing = shellMarkup({ layout: "landing", route: routeOf("/"), session });
  const auth = shellMarkup({ layout: "auth", route: routeOf("/login"), session });
  const customer = shellMarkup({ layout: "customer", route: routeOf("/browse"), session });
  const admin = shellMarkup({ layout: "admin", route: routeOf("/admin"), session });
  for (const markup of [landing, auth, customer, admin]) assert.equal(count(markup), 1);
  assert.equal(flat(landing), '<div id="outlet"></div>');
  assert.equal(flat(auth), '<main id="outlet" class="authwrap"></main>');
  assert.match(flat(customer), /^<header class="top">[^]*<main id="outlet" class="page"><\/main><nav class="bottom">/);
  assert.match(flat(admin), /^<div class="adm"><aside class="side" id="admin-side">[^]*<\/aside><main id="outlet" class="amain"><\/main><div class="side-scrim" data-action="ui:toggleSide" aria-hidden="true"><\/div><\/div>$/);
});

test("shellMarkup admin: kelas sidebar dari pilihan tersimpan (tanpa pilihan = otomatis menurut lebar layar)", () => {
  const admin = side => flat(shellMarkup({ layout: "admin", route: routeOf("/admin"), session: { user: null, side } }));
  assert.match(admin(undefined), /^<div class="adm">/);
  assert.match(admin("open"), /^<div class="adm side-open">/);
  assert.match(admin("closed"), /^<div class="adm side-closed">/);
  assert.match(admin("lain"), /^<div class="adm">/);
});

// sidebar admin palsu: .adm dengan classList, tombol buka/ciutkan dengan atribut; width = lebar layar untuk matchMedia
function sideSetup({ classes = [], width = 1280, saved = {} } = {}) {
  const set = new Set(["adm", ...classes]);
  const adm = {
    classList: {
      contains: name => set.has(name),
      add: (...names) => names.forEach(name => set.add(name)),
      remove: (...names) => names.forEach(name => set.delete(name)),
      toggle: (name, force) => (force ? set.add(name) : set.delete(name)),
    },
  };
  const button = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, focus() { this.focused = true; } };
  const listeners = {};
  const doc = {
    querySelector: selector => (selector === ".adm" ? adm : selector === '[data-action="ui:toggleSide"].side-tg' ? button : null),
    addEventListener: (type, listener) => (listeners[type] = listener),
  };
  const screen = { width };
  const matchMedia = query => ({ matches: screen.width <= Number(query.match(/\d+/)[0]) });
  const updates = [];
  const store = { update: (slice, patch, options) => updates.push([slice, patch, options]) };
  const actions = {};
  const shell = installShellActions({ registerActions: map => Object.assign(actions, map), document: doc, store, matchMedia });
  return { classes: () => [...set].sort().join(" "), button, listeners, updates, actions, shell, screen, saved };
}

test("ui:toggleSide di layar lebar: terbuka → ciut → terbuka, disimpan diam-diam (tanpa render ulang)", () => {
  const side = sideSetup({ width: 1280 });
  side.shell.syncSide();
  assert.equal(side.button.attributes["aria-expanded"], "true");
  side.actions["ui:toggleSide"]();
  assert.equal(side.classes(), "adm side-closed");
  assert.equal(side.button.attributes["aria-expanded"], "false");
  assert.equal(side.button.attributes["aria-label"], "Perluas menu");
  assert.deepEqual(side.updates, [["persisted", { side: "closed" }, { silent: true }]]);
  side.actions["ui:toggleSide"]();
  assert.equal(side.classes(), "adm side-open");
  assert.equal(side.button.attributes["aria-label"], "Ciutkan menu");
  assert.deepEqual(side.updates[1], ["persisted", { side: "open" }, { silent: true }]);
});

test("ui:toggleSide di tablet (≤1000px): tanpa pilihan mulai ciut (rail ikon), klik membuka dan menyimpan", () => {
  const side = sideSetup({ width: 900 });
  side.shell.syncSide();
  assert.equal(side.button.attributes["aria-expanded"], "false");
  side.actions["ui:toggleSide"]();
  assert.equal(side.classes(), "adm side-open");
  assert.deepEqual(side.updates, [["persisted", { side: "open" }, { silent: true }]]);
});

test("ui:toggleSide di ponsel (≤760px): laci sementara, tidak disimpan; Esc dan klik menu menutupnya", () => {
  const side = sideSetup({ width: 390, classes: ["side-open"] });
  side.shell.syncSide();
  assert.equal(side.button.attributes["aria-expanded"], "false"); // pilihan "open" dari desktop tidak berlaku di ponsel
  side.actions["ui:toggleSide"]();
  assert.equal(side.classes(), "adm side-drawer side-open");
  assert.equal(side.button.attributes["aria-expanded"], "true");
  assert.deepEqual(side.updates, []);
  side.listeners.keydown({ key: "Escape" });
  assert.equal(side.classes(), "adm side-open");
  assert.equal(side.button.focused, true);
  side.actions["ui:toggleSide"]();
  side.listeners.click({ target: { closest: selector => (selector === ".side [data-route]" ? {} : null) } });
  assert.equal(side.classes(), "adm side-open");
  side.listeners.keydown({ key: "Escape" }); // laci sudah tertutup: tidak apa-apa
  assert.deepEqual(side.updates, []);
});

test("syncSide: laci ponsel dilepas saat layar melebar; tanpa .adm tidak melakukan apa-apa", () => {
  const side = sideSetup({ width: 390 });
  side.actions["ui:toggleSide"]();
  assert.equal(side.classes(), "adm side-drawer");
  side.screen.width = 1280;
  side.shell.syncSide();
  assert.equal(side.classes(), "adm");
  assert.equal(side.button.attributes["aria-expanded"], "true");
  const empty = installShellActions({ registerActions: () => {}, document: { querySelector: () => null, addEventListener: () => {} } });
  assert.doesNotThrow(() => empty.syncSide());
});

test("composeOutlet: toast di atas isi; admin dengan header lebih dulu", () => {
  const content = html`<p>isi</p>`;
  const toast = { message: "OK", error: "" };
  assert.equal(flat(composeOutlet({ layout: "landing", content, toast })), "<p>isi</p>");
  assert.equal(flat(composeOutlet({ layout: "auth", content, toast })), "<p>isi</p>");
  assert.equal(flat(composeOutlet({ layout: "customer", content, toast })), '<div class="toast">OK</div><p>isi</p>');
  assert.equal(flat(composeOutlet({ layout: "admin", content, toast, header: html`<h1>H</h1>` })), '<h1>H</h1><div class="toast">OK</div><p>isi</p>');
});

test("ui:toggleMenu membuka/menutup menu akun; klik di luar menutupnya", () => {
  const menu = { hidden: true };
  const avatar = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, closest: () => avatar };
  const listeners = [];
  const doc = { querySelector: selector => (selector === "#menu" ? menu : selector === '[data-action="ui:toggleMenu"]' ? avatar : null), addEventListener: (type, listener) => listeners.push([type, listener]) };
  const actions = {};
  installShellActions({ registerActions: map => Object.assign(actions, map), document: doc });
  actions["ui:toggleMenu"]({}, { target: avatar });
  assert.equal(menu.hidden, false);
  assert.equal(avatar.attributes["aria-expanded"], "true");
  // klik pada tombol avatar sendiri tidak dihitung "di luar"
  listeners[0][1]({ target: avatar });
  assert.equal(menu.hidden, false);
  listeners[0][1]({ target: { closest: () => null } });
  assert.equal(menu.hidden, true);
  assert.equal(avatar.attributes["aria-expanded"], "false");
});

// kait halaman (dulu renderBefore/syncRoute, renderShell, renderContent di legacy/core.js)
function pageSetup({ admin = false, user = null } = {}) {
  const sessionStorage = createFakeStorage();
  const initial = { ...createInitialState(), admin: { studios: [{ id: 1 }, { id: 2 }], studioDone: { name: "Baru" }, query: "mawar", me: null } };
  const store = createStore(initial, { session: { storage: sessionStorage, key: "snapia_booking", slices: { booking: ["studio", "date", "slot", "rescheduleId"] } } });
  store.get().persisted.admin = admin;
  if (user) {
    store.get().persisted.user = user;
    store.get().persisted.me = true;
  }
  const calls = { reschedule: [], renders: 0 };
  store.subscribe(() => calls.renders++);
  const hooks = createPageHooks({ store, syncReschedule: id => calls.reschedule.push(id) });
  return { store, hooks, calls, sessionStorage };
}
const matchOf = (path, params = {}, query = {}, url = path) => ({ route: routeOf(path), path: url, params, query });

test("createPageHooks before: runtime.route dari rute aktif (id angka), tanpa render ulang; booking berjalan disimpan per tab", () => {
  const { store, hooks, calls, sessionStorage } = pageSetup({ user: { name: "Dewi" } });
  store.get().booking.studio = 3;
  hooks.before(matchOf("/bookings/:id", { id: "12" }, { tab: "history" }, "/bookings/12"));
  assert.deepEqual(store.get().runtime.route, { name: "bdetail", path: "/bookings/12", params: { id: 12 }, query: { tab: "history" }, title: "Detail Booking", tab: "my" });
  assert.equal(calls.renders, 0);
  assert.deepEqual(JSON.parse(sessionStorage.getItem("snapia_booking")).booking, { studio: 3 });
  assert.deepEqual(calls.reschedule, []);
});

test("createPageHooks before: form masuk mengikuti mode rute; Pilih Waktu menyinkronkan ubah jadwal dari URL", () => {
  const { store, hooks, calls } = pageSetup();
  hooks.before(matchOf("/register"));
  assert.equal(store.get().runtime.auth.mode, "register");
  hooks.before(matchOf("/bookings/:id/reschedule", { id: "7" }, {}, "/bookings/7/reschedule"));
  hooks.before(matchOf("/book/time"));
  assert.deepEqual(calls.reschedule, [7, undefined]);
});

test("createPageHooks before: notifikasi Studio berhasil ditambahkan hanya bertahan di halaman Studio admin", () => {
  const { store, hooks } = pageSetup({ admin: true });
  hooks.before(matchOf("/admin/studios"));
  assert.deepEqual(store.get().admin.studioDone, { name: "Baru" });
  hooks.before(matchOf("/admin/props"));
  assert.equal(store.get().admin.studioDone, null);
});

test("createPageHooks shell: layout dari rute + peran; nama user hanya bila masuk", () => {
  const customer = pageSetup({ user: { name: "Dewi" } });
  customer.hooks.before(matchOf("/browse"));
  assert.match(flat(customer.hooks.shell(matchOf("/browse"))), /Dewi[^]*<main id="outlet" class="page">/);
  const guest = pageSetup();
  guest.hooks.before(matchOf("/browse"));
  assert.doesNotMatch(flat(guest.hooks.shell(matchOf("/browse"))), /Dewi/);
  const admin = pageSetup({ admin: true });
  admin.hooks.before(matchOf("/admin/studios"));
  assert.match(flat(admin.hooks.shell(matchOf("/admin/studios"))), /class="adm"/);
  admin.store.get().persisted.side = "closed";
  assert.match(flat(admin.hooks.shell(matchOf("/admin/studios"))), /^<div class="adm side-closed">[^]*aria-expanded="false"/);
});

test("createPageHooks outlet: isi view rute + toast; admin dengan header (judul + jumlah, kotak cari)", () => {
  const admin = pageSetup({ admin: true });
  const match = { ...matchOf("/admin/studios"), route: { ...routeOf("/admin/studios"), view: state => html`<p>${state.admin.query}</p>` } };
  admin.hooks.before(match);
  admin.store.get().runtime.toast.message = "Studio disimpan.";
  const markup = flat(admin.hooks.outlet(match));
  assert.match(markup, /<h1>Daftar Studio \(2\)<\/h1>[^]*value="mawar"[^]*<div class="toast">Studio disimpan.<\/div><p>mawar<\/p>$/);
  const customer = pageSetup();
  const plain = matchOf("/packages");
  customer.hooks.before(plain);
  assert.equal(flat(customer.hooks.outlet(plain)), "");
});

test("layout kiosk: Session Assistant di tablet studio (admin) tanpa sidebar admin; satu #outlet, toast tetap tampil", () => {
  assert.equal(layoutOf("alive", { admin: true }), "kiosk");
  assert.equal(layoutOf("alive", { admin: false }), "customer"); // guard sudah mengalihkan non-admin; layout aman
  const route = ROUTES.find(item => item.name === "alive");
  const shell = flat(shellMarkup({ layout: "kiosk", route, session: { user: null } }));
  assert.equal(shell, '<main id="outlet" class="kiosk"></main>');
  assert.doesNotMatch(shell, /asb|adminSidebar|navbar/);
  const outlet = flat(composeOutlet({ layout: "kiosk", content: html`<p>isi</p>`, toast: { message: "", error: "Password admin salah" } }));
  assert.match(outlet, /Password admin salah[^]*<p>isi<\/p>$/);
});
