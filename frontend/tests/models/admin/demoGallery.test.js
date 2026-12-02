// Galeri Demo (/admin/demo-gallery): foto Mode Demo milik admin yang masuk, satu entri per demo (run), seperti Galeri customer
import { test } from "node:test";
import assert from "node:assert/strict";
import * as demo from "../../../js/models/admin/demoGallery.js";
import { createFakeApi } from "../../helpers/fakeApi.js";

test("endpoint Galeri Demo: daftar per demo, pilih, favorit, hapus, hapus massal, konfirmasi", async () => {
  const api = createFakeApi({
    "GET /admin/demo-photos": { body: { quota: 10, runs: [] } },
    "PATCH /admin/demo-photos/4": { body: { ok: true } },
    "DELETE /admin/demo-photos/4": { body: { ok: true } },
    "POST /admin/demo-photos/bulk-delete": { body: { deleted: 2, skipped_favorites: 0 } },
    "POST /admin/demo-runs/demo-5/confirm": { body: { ok: true } },
  });
  assert.deepEqual(await demo.loadDemoGallery(api), { quota: 10, runs: [] });
  await demo.setSelected(api, 4, true);
  await demo.setFavourite(api, 4, false);
  await demo.deleteDemoPhoto(api, 4);
  assert.equal((await demo.removeMany(api, [4, 5])).deleted, 2);
  await demo.confirmRun(api, "demo-5");
  assert.deepEqual(api.calls.map(call => [call.method, call.path, call.body]), [
    ["GET", "/admin/demo-photos", undefined],
    ["PATCH", "/admin/demo-photos/4", { sel: true }],
    ["PATCH", "/admin/demo-photos/4", { fav: false }],
    ["DELETE", "/admin/demo-photos/4", undefined],
    ["POST", "/admin/demo-photos/bulk-delete", { ids: [4, 5] }],
    ["POST", "/admin/demo-runs/demo-5/confirm", {}],
  ]);
});

test("runOf: demo terpilih, selain itu demo terbaru (pertama); null bila kosong", () => {
  const gallery = { quota: 10, runs: [{ run: "demo-9" }, { run: "demo-5" }] };
  assert.equal(demo.runOf(gallery, "demo-5").run, "demo-5");
  assert.equal(demo.runOf(gallery, null).run, "demo-9");
  assert.equal(demo.runOf(gallery, "demo-hilang").run, "demo-9");
  assert.equal(demo.runOf({ quota: 10, runs: [] }, null), null);
  assert.equal(demo.downloadName(7), "selfiebox-demo-7.jpg");
});
