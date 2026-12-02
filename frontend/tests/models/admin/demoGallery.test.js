// Galeri Demo (/admin/demo-gallery): foto Mode Demo milik admin yang masuk, dikelompokkan per tanggal (WIB) dan studio
import { test } from "node:test";
import assert from "node:assert/strict";
import * as demo from "../../../js/models/admin/demoGallery.js";
import { createFakeApi } from "../../helpers/fakeApi.js";

test("endpoint Galeri Demo", async () => {
  const api = createFakeApi({ "GET /admin/demo-photos": { body: [{ id: 1 }] }, "DELETE /admin/demo-photos/1": { body: { ok: true } } });
  assert.deepEqual(await demo.loadDemoPhotos(api), [{ id: 1 }]);
  await demo.deleteDemoPhoto(api, 1);
  assert.deepEqual(api.calls.map(call => [call.method, call.path]), [["GET", "/admin/demo-photos"], ["DELETE", "/admin/demo-photos/1"]]);
});

test("groupDemoPhotos: per tanggal WIB dan studio, urutan terbaru dulu dipertahankan", () => {
  const wib = iso => Date.parse(iso) - 7 * 3600e3; // jam WIB → epoch
  const photos = [
    { id: 5, studio_id: 2, studio_name: "Melati", taken_at: wib("2026-12-02T10:05:00Z") },
    { id: 4, studio_id: 2, studio_name: "Melati", taken_at: wib("2026-12-02T10:00:00Z") },
    { id: 3, studio_id: 1, studio_name: "Mawar", taken_at: wib("2026-12-02T09:00:00Z") },
    { id: 2, studio_id: 2, studio_name: "Melati", taken_at: wib("2026-12-01T23:59:00Z") },
  ];
  assert.deepEqual(demo.groupDemoPhotos(photos).map(group => [group.key, group.date, group.studio_name, group.photos.map(item => item.id)]), [
    ["2026-12-02|2", "2026-12-02", "Melati", [5, 4]],
    ["2026-12-02|1", "2026-12-02", "Mawar", [3]],
    ["2026-12-01|2", "2026-12-01", "Melati", [2]],
  ]);
  assert.deepEqual(demo.groupDemoPhotos([]), []);
});
