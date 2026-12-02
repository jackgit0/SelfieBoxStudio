// Daftar Pose admin (/admin/poses), tampilan seperti Daftar Properti (dev/pose-detail-plan.md): tab per rentang jumlah orang dengan jumlah,
// kartu pose (foto, jumlah orang), kartu "+" dan tombol + Tambah, lalu panel kanan Detail Pose yang selalu tampil. View murni.
// Isi halaman dihitung models/admin/poses.js posePage (tab aktif, kartu, kartu terbuka); judul "Daftar Pose (n)" ada di header (router count).
// Panel = form pose yang terbuka (admin.editing "pose-<id|new>", tanpa pilihan = kartu pertama tab aktif, tab kosong = pose baru):
// foto (data-change="admin:uploadPoseImage"), Jumlah orang, Simpan/Tambah + hapus. Foto baru di admin.images["pose-<id|new>"],
// isian yang gagal disimpan di admin.drafts["pose-<id|new>"].
import { html } from "../../core/html.js";
import { posePage } from "../../models/admin/poses.js";
import { backgroundImage } from "../../components/propertyVisual.js";
import { icon } from "../../components/icon.js";
import { loadingCard, selectField } from "../../components/adminWidgets.js";

// satu tab per rentang jumlah orang, label "1-2 orang (n)"; kartu ada di #pose-cards
function rangeTabs(tabs, active) {
  return html`<div class="ptabs" role="tablist" aria-label="Jumlah orang">
    ${tabs.map(
      tab =>
        html`<button
          class="${tab.id == active ? "ptab on" : "ptab"}"
          type="button"
          role="tab"
          aria-selected="${tab.id == active ? "true" : "false"}"
          aria-controls="pose-cards"
          data-action="admin:setPoseTab"
          data-tab="${tab.id}"
        >
          ${tab.label} (${tab.count})
        </button>`,
    )}
  </div>`;
}

// kartu pose (tombol admin:openPose): foto atau ikon, jumlah orang; number = urutan di tab agar kartu yang sama labelnya bisa dibedakan
function poseCard(pose, label, number, open) {
  const image = pose.img_url;
  return html`<button
    class="${open ? "pcard on" : "pcard"}"
    type="button"
    data-action="admin:openPose"
    data-id="${pose.id}"
    aria-pressed="${open ? "true" : "false"}"
    aria-label="Pose ${number}, ${label}"
  >
    <span class="pcimg" style="${image ? backgroundImage(image) : ""}" aria-hidden="true"
      >${image ? "" : icon("images", 28)}</span
    ><b>${label}</b>
  </button>`;
}

// panel kanan: form pose terbuka (pose null = baru dengan isian fresh)
function posePanel(pose, fresh, admin, peopleRanges) {
  const key = pose ? String(pose.id) : "new";
  const values = admin.drafts["pose-" + key] || pose || fresh;
  const image = admin.images["pose-" + key] || (pose && pose.img_url);
  const ranges = peopleRanges.map(item => [item.id, item.range + " orang"]);
  const range = peopleRanges.find(item => item.id == (pose || values).people_range_id);
  const label = range ? range.range + " orang" : "";
  const id = "po" + key;
  const fields = html`<label class="pthumb big ppose" style="${image ? backgroundImage(image) : ""}"
      >${image ? "" : icon("upload", 28)}<input
        type="file"
        accept="image/*"
        hidden
        data-change="admin:uploadPoseImage"
        data-key="${key}"
        aria-label="${pose ? "Foto pose " + label : "Foto pose baru"}"
    /></label>
    <label class="sm m" for="${id}r">Jumlah orang</label
    >${selectField({ id: `${id}r`, name: "people_range_id", options: ranges, current: values.people_range_id || 1, attributes: html`data-edit-focus` })}
    <div class="row pact">
      <button class="btn sm" type="submit">${icon("check", 16)} ${pose ? "Simpan" : "Tambah"}</button>${
        pose
          ? html`<button
              class="ibtn del"
              type="button"
              data-action="admin:deletePose"
              data-id="${pose.id}"
              title="Hapus pose"
              aria-label="Hapus pose ${label}"
            >
              ${icon("trash", 18)}
            </button>`
          : ""
      }
    </div>
    ${pose ? "" : html`<p class="sm m" style="margin-top:10px">Foto wajib diunggah saat menambah pose.</p>`}`;
  const form = pose
    ? html`<form id="pose-form-${key}" novalidate data-submit="admin:savePose" data-id="${pose.id}">${fields}</form>`
    : html`<form id="pose-form-new" novalidate data-submit="admin:addPose">${fields}</form>`;
  return html`<aside class="card bdet pdet" aria-label="${pose ? "Detail pose " + label : "Pose baru"}">
    <h3 class="h3">${pose ? "Detail Pose" : "Pose Baru"}</h3>
    ${form}
  </aside>`;
}

export function posesView(state) {
  const admin = state.admin;
  if (!admin.poses) {
    return loadingCard();
  }
  const peopleRanges = state.master.peopleRanges;
  const view = posePage(admin, peopleRanges);
  return html`<div class="bgrid open">
    <div class="card">
      <div class="row sp ptop">${rangeTabs(view.tabs, view.tab)}</div>
      <div class="pgrid" id="pose-cards" role="tabpanel">
        ${view.cards.map((pose, index) =>
          poseCard(pose, view.label, index + 1, view.openKey == "pose-" + pose.id),
        )}<button
          class="${view.open ? "pcard add" : "pcard add on"}"
          type="button"
          data-action="admin:startEdit"
          data-key="pose-new"
          aria-label="Tambah pose"
        >
          ${icon("plus", 28)}
        </button>
      </div>
      <button class="btn sm" type="button" data-action="admin:startEdit" data-key="pose-new">
        ${icon("plus", 16)} Tambah
      </button>
      <p class="sm m" style="margin-top:8px">Pose tampil di Sesi Foto sebagai contoh gaya sesuai jumlah orang.</p>
    </div>
    ${posePanel(view.open, view.fresh, admin, peopleRanges)}
  </div>`;
}
