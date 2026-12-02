// Galeri Demo (/admin/demo-gallery): muat per demo, pilih untuk dicetak, favorit, hapus satu / massal (favorit dilewati), konfirmasi, unduh
import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../../js/core/store.js";
import { createAdminState } from "../../js/controllers/AdminController.js";
import { createDemoGalleryController } from "../../js/controllers/DemoGalleryController.js";
import * as adminModels from "../../js/models/admin/index.js";
import { createFakeApi } from "../helpers/fakeApi.js";
import { createFakeUi } from "../helpers/fakeUi.js";
import { createFakeStorage } from "../helpers/fakeStorage.js";
import { sampleState } from "../helpers/fixtures.js";
import { flat } from "../helpers/markup.js";

const runs = () => [
  { run: "demo-9", studio_id: 2, studio_name: "Melati", start: 9, confirmed: true, photos: [{ id: 5, t: 1, fav: false, sel: true }, { id: 6, t: 2, fav: true, sel: false }, { id: 7, t: 3, fav: false, sel: false }] },
  { run: "demo-3", studio_id: 1, studio_name: "Mawar", start: 3, confirmed: false, photos: [{ id: 2, t: 1, fav: false, sel: false }] },
];

function setup({ responses = {}, modalAnswers = [], admin = {} } = {}) {
  const store = createStore({ ...sampleState({ persisted: { admin: true, me: "admin" } }), admin: { ...createAdminState(), ...admin } }, { storage: createFakeStorage(), persistKey: "snapia" });
  const api = createFakeApi({ "GET /admin/demo-photos": { body: { quota: 10, runs: runs() } }, ...responses });
  const ui = createFakeUi({ modalAnswers });
  const log = [];
  store.subscribe(() => log.push("render"));
  const loads = [];
  const adminCore = {
    // seperti AdminController.load: muat sekali ke slice admin
    async load(key, request, fallback) {
      if (store.get().admin[key]) return;
      loads.push(key);
      let value;
      try { value = await request(); } catch (error) { value = fallback; }
      store.update("admin", { [key]: value });
    },
    handleAccessError: () => false,
  };
  const downloads = [];
  const controller = createDemoGalleryController({
    api, store, ui, models: { admin: adminModels }, admin: adminCore,
    files: { download: (url, name) => downloads.push([url, name]) },
    photoUrl: (id, download) => `/img/${id}${download ? "?dl" : ""}`,
  });
  return { store, api, ui, log, controller, downloads, loads };
}

const admin = store => store.get().admin;
const current = store => admin(store).demoGallery.runs.find(item => item.run == (admin(store).demoRun || "demo-9"));
const settle = () => new Promise(resolve => setImmediate(resolve));

test("load: daftar demo dimuat sekali ke admin.demoGallery; leave mengosongkannya (dimuat ulang saat kembali) dan menutup Mode Hapus", async () => {
  const { store, api, controller } = setup();
  await controller.load();
  await controller.load();
  assert.equal(api.calls.length, 1);
  assert.equal(admin(store).demoGallery.runs.length, 2);
  store.update("admin", { demoDeleteMode: true, demoDeleteSelection: new Set([5]), demoRun: "demo-3" }, { silent: true });
  controller.leave();
  assert.deepEqual([admin(store).demoGallery, admin(store).demoDeleteMode, admin(store).demoDeleteSelection.size, admin(store).demoRun], [null, false, 0, null]);
});

test("showRun: demo lain dipilih, tanda hapus dibuang, render", async () => {
  const { store, log, controller } = setup({ admin: { demoGallery: { quota: 10, runs: runs() }, demoDeleteSelection: new Set([5]) } });
  controller.showRun({}, { target: { value: "demo-3" } });
  assert.equal(admin(store).demoRun, "demo-3");
  assert.equal(admin(store).demoDeleteSelection.size, 0);
  assert.ok(log.includes("render"));
});

test("select: pilih / lepas untuk dicetak (PATCH sel), konfirmasi batal; galat → toast", async () => {
  const { store, api, controller } = setup({ admin: { demoGallery: { quota: 10, runs: runs() } }, responses: { "PATCH /admin/demo-photos/7": { body: { ok: true } } } });
  controller.select({ photo: "7" });
  await settle();
  assert.equal(current(store).photos[2].sel, true);
  assert.equal(current(store).confirmed, false);
  assert.deepEqual(api.calls.at(-1), { method: "PATCH", path: "/admin/demo-photos/7", body: { sel: true } });
  controller.select({ photo: "5" });
  await settle();
  assert.equal(current(store).photos[0].sel, false);
  assert.equal(store.get().runtime.toast.error, "Endpoint tidak ada");
});

test("toggleFavourite: bintang (PATCH fav), keluar dari tanda hapus; konfirmasi tetap", async () => {
  const { store, api, controller } = setup({ admin: { demoGallery: { quota: 10, runs: runs() }, demoDeleteSelection: new Set([7]) }, responses: { "PATCH /admin/demo-photos/7": { body: { ok: true } } } });
  controller.toggleFavourite({ photo: "7" });
  await settle();
  assert.equal(current(store).photos[2].fav, true);
  assert.equal(admin(store).demoDeleteSelection.has(7), false);
  assert.equal(current(store).confirmed, true);
  assert.deepEqual(api.calls.at(-1), { method: "PATCH", path: "/admin/demo-photos/7", body: { fav: true } });
});

test("deletePhoto: modal Konfirmasi Hapus Foto; Hapus → DELETE, foto keluar, foto terpilih membatalkan konfirmasi; Batal → tanpa permintaan; galat → modal gagal", async () => {
  const { store, api, ui, controller } = setup({ modalAnswers: [true], admin: { demoGallery: { quota: 10, runs: runs() } }, responses: { "DELETE /admin/demo-photos/5": { body: { ok: true } } } });
  await controller.deletePhoto({ photo: "5" });
  assert.equal(ui.modals[0].title, "Konfirmasi Hapus Foto");
  assert.deepEqual(current(store).photos.map(item => item.id), [6, 7]);
  assert.equal(current(store).confirmed, false);
  assert.equal(store.get().runtime.toast.message, "Foto dihapus.");
  const kept = setup({ modalAnswers: [false], admin: { demoGallery: { quota: 10, runs: runs() } } });
  await kept.controller.deletePhoto({ photo: "5" });
  assert.equal(kept.api.calls.length, 0);
  const failed = setup({ modalAnswers: [true, undefined], admin: { demoGallery: { quota: 10, runs: runs() } } });
  await failed.controller.deletePhoto({ photo: "5" });
  assert.equal(failed.ui.modals[1].title, "Foto Gagal Dihapus");
  assert.equal(current(failed.store).photos.length, 3);
});

test("Mode Hapus: klik menandai foto (favorit ditolak dengan toast), Pilih semua non-favorit, hapus massal → daftar dimuat ulang, toast jumlah", async () => {
  const { store, api, ui, controller, loads } = setup({ modalAnswers: [true], admin: { demoGallery: { quota: 10, runs: runs() } }, responses: { "POST /admin/demo-photos/bulk-delete": { body: { deleted: 2, skipped_favorites: 0 } } } });
  controller.toggleDeleteMode();
  assert.equal(admin(store).demoDeleteMode, true);
  controller.select({ photo: "7" });
  assert.deepEqual([...admin(store).demoDeleteSelection], [7]);
  controller.select({ photo: "6" });
  assert.match(store.get().runtime.toast.message, /Foto favorit tidak dapat dihapus massal/);
  controller.select({ photo: "7" });
  assert.equal(admin(store).demoDeleteSelection.size, 0);
  controller.selectAllNonFavourite();
  assert.deepEqual([...admin(store).demoDeleteSelection].sort(), [5, 7]);
  await controller.deleteSelected();
  assert.match(flat(ui.modals[0].body), /Hapus 2 foto terpilih/);
  assert.ok(api.calls.some(call => call.path == "/admin/demo-photos/bulk-delete" && call.body.ids.join() == "5,7"));
  assert.deepEqual([admin(store).demoDeleteMode, admin(store).demoDeleteSelection.size], [false, 0]);
  assert.deepEqual(loads, ["demoGallery"]);
  assert.equal(store.get().runtime.toast.message, "2 foto dihapus.");
  controller.toggleDeleteMode();
  controller.toggleDeleteMode();
  assert.equal(admin(store).demoDeleteMode, false);
});

test("confirmSelection: POST /admin/demo-runs/:run/confirm, demo dikonfirmasi + toast; galat → toast", async () => {
  const { store, api, controller } = setup({ admin: { demoGallery: { quota: 10, runs: runs() }, demoRun: "demo-3" }, responses: { "POST /admin/demo-runs/demo-3/confirm": { body: { ok: true } } } });
  await controller.confirmSelection();
  assert.deepEqual(api.calls.at(-1), { method: "POST", path: "/admin/demo-runs/demo-3/confirm", body: {} });
  assert.equal(current(store).confirmed, true);
  assert.equal(store.get().runtime.toast.message, "Pilihan dikonfirmasi.");
  const failed = setup({ admin: { demoGallery: { quota: 10, runs: runs() } }, responses: { "POST /admin/demo-runs/demo-9/confirm": { status: 400, body: { error: "Pilih minimal satu foto" } } } });
  await failed.controller.confirmSelection();
  assert.equal(failed.store.get().runtime.toast.error, "Pilih minimal satu foto");
});

test("download: satu unduhan per foto terpilih di demo yang dibuka", () => {
  const { controller, downloads } = setup({ admin: { demoGallery: { quota: 10, runs: runs() } } });
  controller.download();
  assert.deepEqual(downloads, [["/img/5?dl", "selfiebox-demo-5.jpg"]]);
});
