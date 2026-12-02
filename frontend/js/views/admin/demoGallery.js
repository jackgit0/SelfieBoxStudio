// Galeri Demo (/admin/demo-gallery): foto Mode Demo Session Assistant yang disimpan di akun admin yang masuk (ikon mata di Admin → Studio
// saat tidak ada booking yang check-in). Satu kartu per tanggal (WIB) dan studio; tiap foto: buka di tab baru, Unduh, Hapus.
// View murni. links = { demoPhotoUrl(id, download) } dari main.js (token tetap di models/api.js, decisions.md 50).
import { html } from "../../core/html.js";
import { dateFromIso, formatDateTimeWib } from "../../core/format.js";
import { groupDemoPhotos } from "../../models/admin/demoGallery.js";
import { loadingCard } from "../../components/adminWidgets.js";
import { icon } from "../../components/icon.js";

const longDate = iso =>
  dateFromIso(iso).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

function photoItem(photo, links) {
  const url = links.demoPhotoUrl(photo.id);
  return html`<div class="demo-ph">
    <div class="ph">
      <a href="${url}" target="_blank" rel="noopener"><img src="${url}" loading="lazy" alt="Foto demo ${photo.id}" /></a
      ><small>${formatDateTimeWib(photo.taken_at)}</small>
    </div>
    <div class="row">
      <a class="btn sm ghost" href="${links.demoPhotoUrl(photo.id, true)}" download="selfiebox-demo-${photo.id}.jpg"
        >${icon("download", 14)} Unduh</a
      >
      <button
        class="btn sm ghost"
        data-action="admin:deleteDemoPhoto"
        data-id="${photo.id}"
        aria-label="Hapus foto demo ${photo.id}"
      >
        ${icon("trash", 14)} Hapus
      </button>
    </div>
  </div>`;
}

export function demoGalleryView(state, match, links) {
  const photos = state.admin.demoPhotos;
  if (!photos) {
    return loadingCard();
  }
  if (!photos.length) {
    return html`<div class="card m">
      Belum ada foto demo. Buka Studio → ikon mata saat tidak ada booking yang check-in, lalu ambil foto.
    </div>`;
  }
  return html`${groupDemoPhotos(photos).map(
    group =>
      html`<div class="card demo-card">
        <h3 class="h3">
          ${group.studio_name} <small class="m">· ${longDate(group.date)} · ${group.photos.length} foto</small>
        </h3>
        <div class="gal" style="margin-top:12px">${group.photos.map(photo => photoItem(photo, links))}</div>
      </div>`,
  )}`;
}
