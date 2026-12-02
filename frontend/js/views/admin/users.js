// Pengguna (/admin/users): daftar pelanggan dengan pencarian; klik baris membuka detail pelanggan (riwayat pembelian + foto + Hapus akun).
// View murni (dulu V.acust di admin.js). links = { adminPhotoUrl(id) } dari main.js (token tetap di models/api.js, decisions.md 50).
import { html } from "../../core/html.js";
import { formatDateTimeWib, formatRupiah } from "../../core/format.js";
import { matchesQuery } from "../../models/admin/search.js";
import { loadingCard } from "../../components/adminWidgets.js";
import { statusLabel } from "../../models/booking.js";

const statusTone = status =>
  ["Terbayar", "Selesai", "Sesi Berjalan"].includes(status) ? "ok" : status == "Dibatalkan" ? "no" : "";

// klik baris membuka detail pelanggan (klik baris yang terbuka menutupnya); nama berupa tombol agar bisa dicapai keyboard
function customerRows(customers, query, openId) {
  const rows = customers.filter(user => matchesQuery(query, user.name, user.email, user.phone));
  if (!rows.length) {
    return html`<tr>
      <td colspan="6" class="m">Tidak ada pengguna.</td>
    </tr>`;
  }
  return rows.map(
    user =>
      html`<tr class="click ${openId == user.id ? "on" : ""}" data-action="admin:openCustomer" data-id="${user.id}">
        <td>
          <button
            class="rowlink"
            type="button"
            data-action="admin:openCustomer"
            data-id="${user.id}"
            aria-label="Lihat detail ${user.name}"
            aria-expanded="${openId == user.id ? "true" : "false"}"
          >
            ${user.name}
          </button>
        </td>
        <td>${user.email}</td>
        <td>${user.phone}</td>
        <td>${user.bookings}</td>
        <td>${formatRupiah(user.spent)}</td>
        <td>${user.photos}</td>
      </tr>`,
  );
}

function purchaseRows(bookings) {
  if (!bookings.length) {
    return html`<tr>
      <td colspan="9" class="m">Belum ada pembelian.</td>
    </tr>`;
  }
  return bookings.map(
    booking =>
      html`<tr>
        <td>${formatDateTimeWib(booking.created_at)}</td>
        <td>${booking.package}</td>
        <td>${booking.studio}</td>
        <td>${booking.slot}</td>
        <td>${formatRupiah(booking.subtotal ?? booking.amount)}</td>
        <td>${booking.main_disc ? "-" + formatRupiah(booking.main_disc) : "-"}</td>
        <td><b>${formatRupiah(booking.amount)}</b></td>
        <td>${booking.method || "-"}</td>
        <td><span class="tag ${statusTone(booking.status)}">${statusLabel(booking.status)}</span></td>
      </tr>`,
  );
}

function photoGrid(photos, links) {
  if (!photos.length) {
    return html`<p class="m">Belum ada foto.</p>`;
  }
  return photos.map(
    photo =>
      html`<div class="ph">
        <a href="${links.adminPhotoUrl(photo.id)}" target="_blank" rel="noopener"
          ><img src="${links.adminPhotoUrl(photo.id)}" loading="lazy" alt="" /></a
        ><span class="f">${photo.fav ? "⭐" : ""}</span><small>${formatDateTimeWib(photo.taken_at)}</small>
      </div>`,
  );
}

function customerDetail(detail, links) {
  const customer = detail.customer;
  return html`<div class="card" style="margin-top:16px">
    <div class="row sp">
      <h3 class="h3">${customer.name} <small class="m">· ${customer.email} · ${customer.phone}</small></h3>
      <div class="row">
        <button
          class="btn sm ghost"
          data-action="admin:deleteCustomer"
          data-id="${customer.id}"
          data-name="${customer.name}"
        >
          Hapus akun
        </button>
        <button class="btn sm ghost" data-action="admin:closeCustomer">Tutup</button>
      </div>
    </div>
    <h4 style="margin:14px 0 6px">Riwayat pembelian</h4>
    <div class="tbl">
      <table>
        <tr>
          <th>Dipesan</th>
          <th>Paket</th>
          <th>Studio</th>
          <th>Jadwal</th>
          <th>Subtotal</th>
          <th>Diskon</th>
          <th>Total</th>
          <th>Metode</th>
          <th>Status</th>
        </tr>
        ${purchaseRows(detail.bookings)}
      </table>
    </div>
    <h4 style="margin:16px 0 8px">Foto (${detail.photos.length})</h4>
    <div class="gal">${photoGrid(detail.photos, links)}</div>
  </div>`;
}

export function usersView(state, match, links) {
  const { customers, customerDetail: detail, query } = state.admin;
  if (!customers) {
    return loadingCard();
  }
  return html`<div class="card">
      <div class="tbl">
        <table>
          <tr>
            <th>Nama</th>
            <th>Email</th>
            <th>Telepon</th>
            <th>Booking</th>
            <th>Total belanja</th>
            <th>Foto</th>
          </tr>
          ${customerRows(customers, query, detail?.customer.id)}
        </table>
      </div>
    </div>
    ${detail ? customerDetail(detail, links) : ""}`;
}
