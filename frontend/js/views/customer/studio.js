// Detail Studio (/studios/:id): kartu studio, Pesan Sekarang, properti dikelompokkan per kategori dengan tab yang menggulir ke kategorinya; kartu "Studio tidak tersedia". View murni (dulu V.studio dan noStudio()).
import { html } from "../../core/html.js";
import { capacityLabel, isStudioShown, priceRange, studioOf } from "../../models/master.js";
import { icon, iconFilled } from "../../components/icon.js";
import { backgroundImage, propertyVisual } from "../../components/propertyVisual.js";

export const ALL_CATEGORIES = "Semua";
const OTHER_CATEGORY = "Lainnya";

const categoryOf = property => property.category || OTHER_CATEGORY;

// studio yang disembunyikan/dihapus tidak bisa dipesan; saat reschedule tombolnya kembali ke detail booking
export function studioUnavailable({ rescheduleId = null } = {}) {
  const back = rescheduleId
    ? html`<button class="btn" data-route="/bookings/${rescheduleId}">Kembali ke booking</button>`
    : html`<button class="btn" data-route="/browse">Cari studio lain</button>`;
  return html`<div class="panel">
    <div class="card center">
      <h1 class="h1">Studio tidak tersedia</h1>
      <p class="sub">Studio ini sedang tidak dapat dipesan.</p>
      <div style="margin-top:12px">${back}</div>
    </div>
  </div>`;
}

// anchor = { id, category } pada kartu pertama tiap kategori: target gulir tab dan awal baris grid baru (.pstart)
function propertyCard(property, anchor = null) {
  const soldOut = property.qty <= 0;
  const classes = ["prop", soldOut && "off", anchor && "pstart"].filter(Boolean).join(" ");
  const body = html`${propertyVisual(property)}
    <div class="pinfo"><b>${property.name}</b><small>${soldOut ? "Habis" : "Qty. " + property.qty}</small></div>`;
  return anchor
    ? html`<div class="${classes}" id="${anchor.id}" data-cat="${anchor.category}">${body}</div>`
    : html`<div class="${classes}">${body}</div>`;
}

// id jangkar kategori: pcat-<slug>, diberi akhiran -2, -3 … bila slug-nya sama dengan kategori sebelumnya
function anchorIds(categories) {
  const used = new Set();
  return categories.map(category => {
    const slug =
      category
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "kategori";
    let id = "pcat-" + slug;
    for (let count = 2; used.has(id); count++) {
      id = `pcat-${slug}-${count}`;
    }
    used.add(id);
    return id;
  });
}

// hanya properti milik studio ini (satu properti = satu studio, Jumlah sendiri); tanpa properti → pesan, tanpa tab.
// Satu grid berisi semua properti, dikelompokkan per kategori (urutan kemunculan pertama, tanpa judul kategori seperti Figma);
// tab = tombol gulir ke kartu pertama kategorinya (Semua → awal bagian #props), tab yang menyala diatur StudioController saat digulir.
function propertySection(master, studio) {
  const own = master.properties.filter(property => property.studio_id == studio.id);
  if (!own.length) {
    return html`<div>
      <h2 class="h2">Properti</h2>
      <p class="sub">Background dan aksesori yang tersedia di studio ini.</p>
      <div class="props"><p class="m">Belum ada properti untuk studio ini.</p></div>
    </div>`;
  }
  const categories = [...new Set(own.map(categoryOf))];
  const ids = anchorIds(categories);
  const cards = categories.flatMap((category, index) =>
    own
      .filter(property => categoryOf(property) === category)
      .map((property, position) => propertyCard(property, position === 0 ? { id: ids[index], category } : null)),
  );
  const tabs = [ALL_CATEGORIES, ...categories].map(category => {
    const on = category === ALL_CATEGORIES;
    return html`<button
      class="tabx${on ? " on" : ""}"
      data-action="studio:scrollToCategory"
      data-category="${category}"
      ${on ? html`aria-current="true"` : ""}
    >
      ${category}
    </button>`;
  });
  return html`<div id="props">
    <h2 class="h2">Properti</h2>
    <p class="sub">Background dan aksesori yang tersedia di studio ini.</p>
    <nav class="tabsx" aria-label="Kategori properti">${tabs}</nav>
    <div class="props">${cards}</div>
  </div>`;
}

export function studioView(state, match) {
  const { persisted, master } = state;
  if (!isStudioShown(master, match.params.id)) {
    return studioUnavailable();
  }
  const studio = studioOf(master, match.params.id);
  const bookmarked = (persisted.bm || []).includes(studio.id);
  return html`<button class="back" data-route="/browse">${icon("left", 16)} Kembali</button>
    <div class="sdet">
      <div class="left stack">
        <div class="bigcard">
          <div class="simg" style="${backgroundImage(studio.img)}"></div>
          <div class="sbody">
            <div class="row sp" style="flex-wrap:nowrap">
              <h1 class="h2">${studio.name}</h1>
              <button
                class="star ${bookmarked ? "on" : ""}"
                aria-label="Favorit"
                data-action="studio:toggleBookmark"
                data-id="${studio.id}"
              >
                ${iconFilled("star", 20)}
              </button>
            </div>
            <p class="desc" style="-webkit-line-clamp:6">${studio.description}</p>
            <div class="row sp" style="margin-top:12px">
              <button class="btn" data-action="booking:start" data-id="${studio.id}">Pesan Sekarang</button>
              <div class="meta" style="margin:0">
                <span>${icon("users", 14)} ${capacityLabel(master, studio)}</span
                ><span>${icon("tag", 14)} ${priceRange(master, studio)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      ${propertySection(master, studio)}
    </div>`;
}
