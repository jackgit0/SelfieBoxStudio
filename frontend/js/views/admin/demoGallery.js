// Galeri Demo (/admin/demo-gallery): foto Mode Demo Session Assistant yang disimpan di akun admin yang masuk (ikon mata di Admin → Studio
// saat tidak ada booking yang check-in). Tampilan dan alurnya sama dengan Galeri customer (views/session/gallery.js): pilih demo, klik foto
// untuk dicetak sesuai kuota demo, ⭐ favorit, 🗑 hapus, Mode Hapus, Konfirmasi Pilihan, Unduh Foto Terpilih. Aksi: DemoGalleryController.
// View murni. links = { demoPhotoUrl(id, download) } dari main.js (token tetap di models/api.js, decisions.md 50).
import { html } from "../../core/html.js";
import { groupSimilar } from "../../models/gallery.js";
import { runOf } from "../../models/admin/demoGallery.js";
import { loadingCard } from "../../components/adminWidgets.js";
import { icon } from "../../components/icon.js";

function photoTile(photo, { demoDeleteMode, demoDeleteSelection }, links) {
  const marked = demoDeleteMode ? (demoDeleteSelection.has(photo.id) ? "dsel" : "") : photo.sel ? "sel" : "";
  return html`<div class="ph ${marked}" data-action="demo:select" data-photo="${photo.id}">
    <img src="${links.demoPhotoUrl(photo.id)}" alt="Foto demo ${photo.id}" /><span
      class="f"
      data-stop
      data-action="demo:toggleFavourite"
      data-photo="${photo.id}"
      >${photo.fav ? "⭐" : "☆"}</span
    ><span class="f d" title="Hapus foto" data-stop data-action="demo:deletePhoto" data-photo="${photo.id}">🗑</span>
  </div>`;
}

export function demoGalleryView(state, match, links) {
  const admin = state.admin;
  const gallery = admin.demoGallery;
  if (!gallery) {
    return loadingCard();
  }
  const run = runOf(gallery, admin.demoRun);
  if (!run) {
    return html`<div class="card center m">
      Belum ada foto demo. Buka Studio → ikon mata saat tidak ada booking yang check-in, lalu ambil foto.
    </div>`;
  }
  const quota = gallery.quota;
  const selected = run.photos.filter(item => item.sel).length;
  const favourites = run.photos.filter(item => item.fav).length;
  const size = admin.demoDeleteSelection.size;
  const options = gallery.runs.map(
    item =>
      html`<option value="${item.run}" ${item.run == run.run ? "selected" : ""}>
        ${new Date(item.start).toLocaleString("id-ID")} · ${item.studio_name}
      </option>`,
  );
  const deleteTools = admin.demoDeleteMode
    ? html`<button class="btn sm soft" data-action="demo:selectAllNonFavourite">Pilih semua non-favorit</button
        ><button class="btn sm danger" ${size ? "" : "disabled"} data-action="demo:deleteSelected">
          Hapus ${size} foto
        </button>`
    : "";
  const groups = groupSimilar(run.photos).map(
    (group, index) =>
      html`<h3 class="h3" style="margin:14px 0 8px">
          Kelompok ${index + 1} ${group.length > 1 ? html`<small class="m">(foto mirip)</small>` : ""}
        </h3>
        <div class="gal">${group.map(item => photoTile(item, admin, links))}</div>`,
  );
  return html`<p class="sub">
      Pilih foto terbaik sesuai kuota, tandai favorit, lalu unduh. Foto berasal dari Mode Demo di tablet studio.
    </p>
    <div class="card" style="margin-top:14px">
      <div class="row sp">
        <select style="width:auto;max-width:100%" data-change="demo:showRun">
          ${options}
        </select>
        <div class="row">
          <button class="btn sm ghost" data-action="demo:toggleDeleteMode">
            ${admin.demoDeleteMode ? html`${icon("check", 16)} Selesai` : html`${icon("trash", 16)} Mode Hapus`}</button
          >${deleteTools}
        </div>
      </div>
      <p style="margin:12px 0">
        Terpilih untuk dicetak:
        <b>${selected}/${quota}</b> ${selected > quota ? html`<span class="tag no">Melebihi kuota</span>` : ""} · ⭐
        Favorit: <b>${favourites}</b> <small class="m">(tanpa batas)</small><br /><small class="m"
          >${admin.demoDeleteMode ? "Mode hapus: klik foto yang ingin dihapus. Foto favorit ⭐ tidak akan terhapus." : "Klik foto untuk memilih, ⭐ untuk favorit."}</small
        >
      </p>
      ${groups.length ? groups : html`<p class="m">Belum ada foto pada demo ini.</p>`}
      <div class="row" style="margin-top:16px">
        <button class="btn" data-action="demo:confirmSelection">Konfirmasi Pilihan</button>${
          run.confirmed
            ? html`<button class="btn ghost" data-action="demo:download">
                ${icon("download", 16)} Unduh Foto Terpilih
              </button>`
            : ""
        }
      </div>
    </div>`;
}
