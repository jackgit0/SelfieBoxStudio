// Kartu properti admin (tombol admin:openProperty): foto atau ikon, nama, Qty. n (tag Habis bila 0), catatan kecil.
// Dipakai halaman Properti (catatan = nama studio) dan bagian Properti di Detail Studio (catatan = kategori), rencana studio-properti decision 21.
import { html } from "../core/html.js";
import { backgroundImage } from "./propertyVisual.js";
import { icon } from "./icon.js";

// open = kartu yang sedang dibuka (disorot, aria-pressed); note = teks kecil di bawah Qty. (kosong = tanpa catatan)
export function propertyCard(property, { open = false, note = "" } = {}) {
  const image = property.img;
  return html`<button
    class="${open ? "pcard on" : "pcard"}"
    type="button"
    data-action="admin:openProperty"
    data-id="${property.id}"
    aria-pressed="${open ? "true" : "false"}"
  >
    <span class="pcimg" style="${image ? backgroundImage(image) : ""}" aria-hidden="true"
      >${image ? "" : icon("images", 28)}</span
    ><b>${property.name}</b
    ><span class="sm"
      >Qty. ${property.qty}${Number(property.qty) === 0 ? html` <span class="tag no">Habis</span>` : ""}</span
    >${note ? html`<small class="m">${note}</small>` : ""}
  </button>`;
}
