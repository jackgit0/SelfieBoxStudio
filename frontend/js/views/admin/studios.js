// Daftar Studio admin (/admin/studios): accordion per studio dengan form Detail Studio + panel Detail Sesi, lalu Tambah studio:
// form Detail Studio Baru dengan galat isian (Figma 592:5056, 592:5140) → Ringkasan Studio (592:4329) → kartu Berhasil (592:4689).
// Studio yang dibuka tampil hanya-baca (Detail Studio + Ubah); form dengan Simpan + Batal hanya saat admin.editing = "studio-<id>" (dev/admin-edit-mode-plan.md).
// View murni (dulu studioForm, V.astudio, stDone, stSummary di admin.js). Form dikirim lewat data-submit (StudioController.edit / review);
// isian form ubah yang gagal disimpan di admin.drafts["studio-<id>"], isian Tambah Studio di admin.newStudio.
import { html } from "../../core/html.js";
import { formatRupiah, isoDate } from "../../core/format.js";
import { matchesQuery } from "../../models/admin/search.js";
import { backgroundImage } from "../../components/propertyVisual.js";
import { icon } from "../../components/icon.js";
import { loadingCard, selectField } from "../../components/adminWidgets.js";
import { sessionPanel } from "./sessions.js";
import { propertyForm, propertyFormState } from "./properties.js";
import { propertyCard } from "../../components/propertyCard.js";

// status tidak diisi admin: server menurunkannya dari slot kosong 14 hari ke depan (status + free_slots di baris daftar)
const isAvailable = studio => studio.status != "UNAVAILABLE";

const fieldError = (errors, field) =>
  errors && errors[field] ? html`<p class="ferr" id="ste_${field}">${errors[field]}</p>` : "";
const invalidAttributes = (errors, field) =>
  errors && errors[field] ? html` aria-invalid="true" aria-describedby="ste_${field}"` : "";
const invalidClass = (errors, field) => (errors && errors[field] ? "inv" : "");

function errorBanner(errors) {
  if (!errors) {
    return "";
  }
  return html`<div class="ferr-top" role="alert">
    ${icon("alert", 18)}<span>${errors.top}${errors.other ? ` (${errors.other})` : ""}</span>
  </div>`;
}

// baris <dl> data studio (Ringkasan Studio dan Detail Studio hanya-baca); status = teks baris Status
function studioFacts(values, master, status) {
  const capacity = master.peopleRanges.find(range => range.id == values.people_range_id);
  const budget = master.budgetRanges.find(range => range.id == values.budget_range_id);
  const row = (term, value) =>
    html`<dt>${term}</dt>
      <dd>${value}</dd>`;
  return html`<dl class="sumdl">
    ${row("Nama", String(values.name).trim())}${row("Deskripsi", values.description || "-")}${row("Status", status)}${row("Biaya sewa studio", formatRupiah(values.price))}${row("Kapasitas", capacity ? capacity.range + " orang" : "-")}${row("Rentang budget", budget ? budget.budget : "-")}
  </dl>`;
}

// Detail Studio hanya-baca (studio yang dibuka, belum diubah): data, gambar, tombol Hapus dan Ubah
// (hapus studio hanya dari sini, tidak di baris accordion: buka studionya dulu)
function studioDetail(studio, master) {
  const image = studio.img || "";
  return html`<div class="spanel">
    <div class="row sp">
      <h4>Detail Studio</h4>
      <div class="row">
        <button
          class="btn sm ghost"
          type="button"
          data-action="studio:delete"
          data-id="${studio.id}"
          title="Hapus studio"
          aria-label="Hapus ${studio.name}"
        >
          ${icon("trash", 16)} Hapus
        </button>
        <button
          class="btn sm ghost"
          type="button"
          data-action="admin:startEdit"
          data-key="studio-${studio.id}"
          aria-label="Ubah ${studio.name}"
        >
          ${icon("edit", 16)} Ubah
        </button>
      </div>
    </div>
    <div class="sgrid">
      ${studioFacts(studio, master, isAvailable(studio) ? "Tersedia" : "Tidak tersedia")}
      <div>
        <div class="thumb" style="${backgroundImage(image)}" role="img" aria-label="Gambar ${studio.name}">
          ${image ? "" : "Belum ada gambar"}
        </div>
      </div>
    </div>
  </div>`;
}

// studio = baris daftar (null untuk studio baru); values = isian yang tampil; image = gambar yang tampil; errors hanya untuk studio baru
function studioForm({ studio, values, image, errors, master }) {
  const id = studio ? studio.id : "N";
  const imageKey = studio ? studio.id : "new";
  const isNew = !studio;
  const capacity = master.peopleRanges.map(range => [range.id, range.range + " orang"]);
  const budgets = master.budgetRanges.map(range => [range.id, range.budget]);
  const intro = isNew
    ? html`<p class="sm m" style="margin-bottom:10px">
          Isi data studio. Nama dan gambar wajib diisi, dan nama tidak boleh sama dengan studio lain.
        </p>
        ${errorBanner(errors)}`
    : "";
  const buttons = isNew
    ? html`<button class="btn ghost" type="button" data-action="studio:cancelNew">Batal</button
        ><button class="btn" type="submit">Lihat Ringkasan</button>`
    : html`<button class="btn ghost" type="button" data-action="admin:cancelEdit">Batal</button
        ><button class="btn" type="submit">Simpan</button>`;
  const submit = isNew ? html`data-submit="studio:review"` : html`data-submit="studio:edit" data-id="${studio.id}"`;
  return html`<form class="spanel" novalidate ${submit}>
    <h4>${isNew ? "Detail Studio Baru" : "Detail Studio"}</h4>
    ${intro}
    <div class="sgrid">
      <div>
        <label for="st${id}n">Nama</label
        ><input
          id="st${id}n"
          name="name"
          class="${invalidClass(errors, "name")}"
          placeholder="Contoh: Studio Kreatif"
          ${isNew ? "" : "data-edit-focus"}
          value="${values.name || ""}"
          ${invalidAttributes(errors, "name")}
        />${fieldError(errors, "name")}<label for="st${id}d">Deskripsi</label
        ><textarea id="st${id}d" name="description">${values.description || ""}</textarea>
        <div class="row" style="flex-wrap:nowrap">
          <div class="grow">
            <label for="st${id}p">Biaya sewa studio (Rp)</label
            ><input
              id="st${id}p"
              name="price"
              type="number"
              min="0"
              step="1"
              class="${invalidClass(errors, "price")}"
              value="${values.price ?? 0}"
              ${invalidAttributes(errors, "price")}
            />${fieldError(errors, "price")}
          </div>
          <div class="grow">
            <label for="st${id}r">Kapasitas</label
            >${selectField({ id: `st${id}r`, name: "people_range_id", options: capacity, current: values.people_range_id || 1 })}
          </div>
          <div class="grow">
            <label for="st${id}b">Rentang budget</label
            >${selectField({ id: `st${id}b`, name: "budget_range_id", options: budgets, current: values.budget_range_id || 1 })}
          </div>
        </div>
      </div>
      <div>
        <label>Gambar</label>
        <div class="thumb ${invalidClass(errors, "img")}" style="${backgroundImage(image)}">
          ${image ? "" : "Belum ada gambar"}
        </div>
        ${fieldError(errors, "img")}
        <div class="row" style="margin-top:10px">
          <label class="btn sm soft" style="margin:0"
            >${icon("upload", 16)} ${image && isNew ? "Ganti gambar" : "Unggah gambar"}<input
              type="file"
              accept="image/*"
              hidden
              data-change="studio:uploadImage"
              data-studio="${imageKey}"
          /></label>
        </div>
        <div class="row" style="margin-top:18px">${buttons}</div>
      </div>
    </div>
  </form>`;
}

function summaryCard(values, image, master) {
  const name = String(values.name).trim();
  return html`<div class="body one">
    <div class="spanel">
      <h4>Ringkasan Studio</h4>
      <p class="sm m" style="margin-bottom:12px">
        Periksa data studio baru sebelum disimpan. Pilih Ubah untuk memperbaiki isian.
      </p>
      <div class="sgrid">
        ${studioFacts(values, master, "Otomatis dari slot kosong (14 hari ke depan)")}
        <div><div class="thumb" style="${backgroundImage(image)}" role="img" aria-label="Gambar ${name}"></div></div>
      </div>
      <div class="row" style="justify-content:flex-end;margin-top:18px">
        <button class="btn ghost" data-action="studio:backToForm">${icon("edit", 16)} Ubah</button
        ><button class="btn" data-action="studio:save">Simpan Studio</button>
      </div>
    </div>
  </div>`;
}

// bagian Properti di Detail Studio (rencana studio-properti decisions 21-23): grid kartu properti studio ini (kategori di kartu) + kartu "+",
// lalu form properti yang terbuka di bawah grid (admin.editing "property-<id>" milik studio ini, atau "property-new@<studio>"):
// Studio tetap studio ini (teks), Kategori awal properti baru Topi, Simpan + Batal + hapus. Simpan dan hapus lewat AdminController (admin:*)
function propertySection(studio, admin) {
  if (!admin.properties) {
    return html`<div class="spanel sprops">
      <h4>Properti</h4>
      <p class="sm m">Memuat properti…</p>
    </div>`;
  }
  const own = admin.properties.filter(property => property.studio_id == studio.id);
  const editing = String(admin.editing || "");
  const newKey = "new@" + studio.id;
  const open = own.find(property => editing == "property-" + property.id) || null;
  const adding = editing == "property-" + newKey;
  let form = "";
  if (open || adding) {
    const key = open ? String(open.id) : newKey;
    const fresh = { name: "", category: "Topi", qty: 1, studio_id: studio.id };
    const { values, image, error } = propertyFormState(admin, key, open, fresh);
    form = html`<section
      class="pdet pform"
      aria-label="${open ? "Detail properti " + open.name : "Properti baru di " + studio.name}"
    >
      <h5>${open ? "Detail Properti" : "Properti Baru"}</h5>
      ${error ? html`<div class="ferr-top" role="alert">${error}</div>` : ""}${propertyForm({ property: open, key, values, image, studio, cancel: true })}
    </section>`;
  }
  return html`<div class="spanel sprops">
    <h4>Properti</h4>
    ${own.length ? "" : html`<p class="sm m">Belum ada properti di studio ini.</p>`}
    <div class="pgrid">
      ${own.map(property => propertyCard(property, { open: property == open, note: property.category }))}<button
        class="${adding ? "pcard add on" : "pcard add"}"
        type="button"
        data-action="admin:startEdit"
        data-key="property-${newKey}"
        aria-label="Tambah properti di ${studio.name}"
      >
        ${icon("plus", 28)}
      </button>
    </div>
    ${form}
  </div>`;
}

function studioRow(studio, admin, master, today) {
  const open = Boolean(admin.openStudios[studio.id]);
  const free = Number.isInteger(studio.free_slots) ? ` · ${studio.free_slots} slot kosong (14 hari)` : "";
  const meta = formatRupiah(studio.price || 0) + ` · ${studio.sessions} sesi` + free;
  const editing = admin.editing == "studio-" + studio.id;
  const detail = editing
    ? studioForm({
        studio,
        values: admin.drafts["studio-" + studio.id] || studio,
        image: admin.images[studio.id] || studio.img || "",
        errors: null,
        master,
      })
    : studioDetail(studio, master);
  const body = open
    ? html`<div class="body one">${detail}${propertySection(studio, admin)}${sessionPanel(admin, studio, today)}</div>`
    : "";
  return html`<div class="acc">
    <div class="acc-h">
      <button class="acc-t" data-action="studio:toggleStudio" data-id="${studio.id}" aria-expanded="${String(open)}">
        <span>${studio.name}</span
        ><span class="tag ${isAvailable(studio) ? "ok" : "off"}"
          >${isAvailable(studio) ? "Tersedia" : "Tidak tersedia"}</span
        ><span class="meta">${meta}</span>
      </button>
      <button
        class="ibtn"
        data-route="/admin/studios/${studio.id}/live"
        title="Buka Session Assistant (tablet studio)"
        aria-label="Buka Session Assistant ${studio.name}"
      >
        ${icon("eye", 18)}</button
      ><button
        class="ibtn"
        data-action="studio:toggleStudio"
        data-id="${studio.id}"
        aria-label="Buka/tutup detail"
        aria-expanded="${String(open)}"
      >
        ${icon(open ? "up" : "down", 20)}
      </button>
    </div>
    ${body}
  </div>`;
}

function newStudioSection(admin, master) {
  const open = Boolean(admin.openStudios.new);
  const summary = open && admin.studioSummary && admin.newStudio;
  const image = admin.images.new || "";
  let body = "";
  if (summary) {
    body = summaryCard(admin.newStudio, image, master);
  } else if (open) {
    body = html`<div class="body one">
      ${studioForm({ studio: null, values: admin.newStudio || {}, image, errors: admin.studioErrors, master })}
    </div>`;
  }
  return html`<div class="acc">
    <button data-action="studio:openNew" aria-expanded="${String(open)}">
      <span>${icon("plus", 18)} Tambah studio${summary ? " · Ringkasan" : ""}</span
      >${icon(open ? "up" : "down", 20)}</button
    >${body}
  </div>`;
}

// kartu Berhasil: tampil di halaman Studio sampai aksi admin berikutnya
function doneCard(done) {
  return done
    ? html`<div class="toast okc" role="status">
        ${icon("check", 20)}
        <div><b>${done.title}</b><small>${done.text}</small></div>
      </div>`
    : "";
}

export function studiosView(state, match, now = new Date()) {
  const admin = state.admin;
  if (!admin.studios) {
    return loadingCard();
  }
  const today = isoDate(now);
  const rows = admin.studios
    .filter(studio => matchesQuery(admin.query, studio.name, studio.description))
    .map(studio => studioRow(studio, admin, state.master, today));
  return html`${doneCard(admin.studioDone)}${rows} ${newStudioSection(admin, state.master)}`;
}
