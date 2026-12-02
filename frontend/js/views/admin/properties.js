// Daftar Properti admin (/admin/props, Figma "Admin - Properti"): tab kategori dengan jumlah, saringan studio, kartu (foto, nama, Qty., studio),
// kartu "+" dan tombol + Tambah, lalu panel kanan yang selalu tampil (rencana studio-properti fase 3, decisions 14-20). View murni.
// Isi halaman dihitung models/admin/properties.js propertyPage (tab aktif, kartu, kartu terbuka); judul "Daftar Properti (n)" ada di header (router count).
// Panel = form properti yang terbuka (admin.editing "property-<id|new>", tanpa pilihan = kartu pertama tab aktif, tab kosong = properti baru):
// foto (data-change="admin:uploadPropertyImage"), Nama, Kategori, Jumlah, Studio, Simpan + hapus. Gambar baru di admin.images["property-<id|new>"],
// isian yang gagal disimpan di admin.drafts, galat Simpan di admin.propertyError ({ key, message }).
import { html } from "../../core/html.js";
import { CATEGORIES, propertyPage } from "../../models/admin/properties.js";
import { backgroundImage } from "../../components/propertyVisual.js";
import { icon } from "../../components/icon.js";
import { propertyCard } from "../../components/propertyCard.js";
import { loadingCard, selectField } from "../../components/adminWidgets.js";

// satu tab per kategori (Figma), label "Kategori (n)"; kartu ada di #prop-cards
function categoryTabs(tabs, active) {
  return html`<div class="ptabs" role="tablist" aria-label="Kategori properti">
    ${tabs.map(
      tab =>
        html`<button
          class="${tab.category == active ? "ptab on" : "ptab"}"
          type="button"
          role="tab"
          aria-selected="${tab.category == active ? "true" : "false"}"
          aria-controls="prop-cards"
          data-action="admin:setPropertyTab"
          data-tab="${tab.category}"
        >
          ${tab.category} (${tab.count})
        </button>`,
    )}
  </div>`;
}

// saringan studio: Semua studio + studio yang belum dihapus (decision 15)
function studioFilter(studios, current) {
  return html`<select class="pfilter" aria-label="Saring studio" data-change="admin:setPropertyStudio">
    <option value="" ${current ? "" : "selected"}>Semua studio</option>
    ${studios.map(studio => html`<option value="${studio.id}" ${studio.id == current ? "selected" : ""}>${studio.name}</option>`)}
  </select>`;
}

// isian awal / draf / gambar / galat Simpan satu form properti; key = kunci tanpa "property-" ("4", "new", "new@3")
export function propertyFormState(admin, key, property, fresh) {
  const full = "property-" + key;
  return {
    values: admin.drafts[full] || property || fresh,
    image: admin.images[full] || (property && property.img),
    error: admin.propertyError && admin.propertyError.key == full ? admin.propertyError.message : "",
  };
}

// form properti (panel halaman Properti dan bagian Properti di Detail Studio): foto, Nama, Kategori, Jumlah, Studio, Simpan/Tambah (+ Batal) + hapus.
// property null = properti baru; key = kunci gambar/draf tanpa "property-"; studios = pilihan Studio ([id, nama]);
// studio = studio tetap (teks + input hidden, bagian Properti di Detail Studio) menggantikan pilihan; cancel = tombol Batal (admin:cancelEdit)
export function propertyForm({ property, key, values, image, studios = [], studio = null, cancel = false }) {
  const id = "pr" + String(key).replace("@", "-");
  const studioField = studio
    ? html`<span class="sm m plab" id="${id}s">Studio</span>
        <p class="pfix" aria-labelledby="${id}s">${studio.name}</p>
        <input type="hidden" name="studio_id" value="${studio.id}" />`
    : html`<label class="sm m" for="${id}s">Studio</label
        >${selectField({ id: `${id}s`, name: "studio_id", options: [["", "Pilih studio"], ...studios], current: values.studio_id ?? "" })}`;
  const fields = html`<label class="pthumb big" style="${image ? backgroundImage(image) : ""}"
      >${image ? "" : icon("upload", 28)}<input
        type="file"
        accept="image/*"
        hidden
        data-change="admin:uploadPropertyImage"
        data-key="${key}"
        aria-label="Foto ${values.name || "properti baru"}"
    /></label>
    <label class="sm m" for="${id}n">Nama</label
    ><input id="${id}n" name="name" data-edit-focus value="${values.name || ""}" placeholder="Nama properti" />
    <label class="sm m" for="${id}c">Kategori</label
    >${selectField({ id: `${id}c`, name: "category", options: CATEGORIES.map(category => [category, category]), current: values.category })}
    <label class="sm m" for="${id}q">Jumlah</label
    ><input id="${id}q" name="qty" type="number" min="0" value="${values.qty ?? 1}" />
    ${studioField}
    <div class="row pact">
      <button class="btn sm" type="submit">${icon("check", 16)} ${property ? "Simpan" : "Tambah"}</button>${
        cancel ? html`<button class="btn sm ghost" type="button" data-action="admin:cancelEdit">Batal</button>` : ""
      }${
        property
          ? html`<button
              class="ibtn del"
              type="button"
              data-action="admin:deleteProperty"
              data-id="${property.id}"
              title="Hapus properti"
              aria-label="Hapus properti ${property.name}"
            >
              ${icon("trash", 18)}
            </button>`
          : ""
      }
    </div>`;
  if (property) {
    return html`<form id="property-form-${key}" novalidate data-submit="admin:saveProperty" data-id="${property.id}">
      ${fields}
    </form>`;
  }
  return key == "new"
    ? html`<form id="property-form-new" novalidate data-submit="admin:addProperty">${fields}</form>`
    : html`<form id="property-form-${key}" novalidate data-submit="admin:addProperty" data-key="${key}">
        ${fields}
      </form>`;
}

// panel kanan: form properti terbuka (property null = baru dengan isian fresh)
function propertyPanel(property, fresh, admin) {
  const key = property ? String(property.id) : "new";
  const { values, image, error } = propertyFormState(admin, key, property, fresh);
  const studios = admin.studios
    ? admin.studios.map(studio => [studio.id, studio.name])
    : property
      ? [[property.studio_id, property.studio_name]]
      : [];
  return html`<aside
    class="card bdet pdet"
    aria-label="${property ? "Detail properti " + property.name : "Properti baru"}"
  >
    <h3 class="h3">${property ? "Detail Properti" : "Properti Baru"}</h3>
    ${error ? html`<div class="ferr-top" role="alert">${error}</div>` : ""}${propertyForm({ property, key, values, image, studios })}
  </aside>`;
}

export function propertiesView(state) {
  const admin = state.admin;
  if (!admin.properties) {
    return loadingCard();
  }
  const view = propertyPage(admin);
  return html`<div class="bgrid open">
    <div class="card">
      <div class="row sp ptop">
        ${categoryTabs(view.tabs, view.tab)}${studioFilter(admin.studios || [], admin.propertyStudio)}
      </div>
      <div class="pgrid" id="prop-cards" role="tabpanel">
        ${view.cards.map(property =>
          propertyCard(property, { open: view.openKey == "property-" + property.id, note: property.studio_name }),
        )}<button
          class="pcard add"
          type="button"
          data-action="admin:startEdit"
          data-key="property-new"
          aria-label="Tambah properti"
        >
          ${icon("plus", 28)}
        </button>
      </div>
      <button class="btn sm" type="button" data-action="admin:startEdit" data-key="property-new">
        ${icon("plus", 16)} Tambah
      </button>
    </div>
    ${propertyPanel(view.open, view.fresh, admin)}
  </div>`;
}
