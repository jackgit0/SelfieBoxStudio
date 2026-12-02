// Pengguna (/admin/users): daftar pelanggan dengan pencarian; klik baris membuka panel Detail Pengguna di kanan (seperti Detail Booking):
// data hanya-baca, Lihat booking (tab Booking disaring ke email pelanggan), Ubah Pengguna (nama + telepon, admin.editing = "customer-<id>"),
// ikon hapus akun. View murni (dulu V.acust di admin.js); isian yang gagal disimpan dibaca dari admin.drafts["customer-<id>"].
// imk/dev/admin-users-panel-plan.md: riwayat pembelian dan foto tidak lagi tampil di sini.
import { html } from "../../core/html.js";
import { formatRupiah } from "../../core/format.js";
import { matchesQuery } from "../../models/admin/search.js";
import { keyValueRows } from "../../components/keyValueRows.js";
import { icon } from "../../components/icon.js";
import { loadingCard } from "../../components/adminWidgets.js";

// klik baris membuka panel (klik baris yang terbuka menutupnya); nama berupa tombol agar bisa dicapai keyboard.
// Email dan Telepon (.bx) disembunyikan selama panel terbuka, karena panel sudah menampilkannya.
function customerRows(customers, query, openId) {
  const rows = customers.filter(user => matchesQuery(query, user.name, user.email, user.phone));
  if (!rows.length) {
    return html`<tr>
      <td colspan="5" class="m">Tidak ada pengguna.</td>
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
        <td class="bx">${user.email}</td>
        <td class="bx">${user.phone}</td>
        <td>${user.bookings}</td>
        <td>${formatRupiah(user.spent)}</td>
      </tr>`,
  );
}

// form Ubah Pengguna: nama + telepon (email = akun login, tetap hanya-baca); draf (isian yang gagal disimpan) menang atas data
function editForm(customer, draft) {
  const name = draft ? draft.name : customer.name;
  const phone = draft ? draft.phone : customer.phone;
  return html`<form novalidate data-submit="admin:saveCustomer" data-id="${customer.id}">
    <h4 class="bh">Ubah Pengguna</h4>
    <label for="cu-name">Nama</label
    ><input id="cu-name" name="name" value="${name ?? ""}" autocomplete="off" data-edit-focus />
    <label for="cu-phone">Telepon</label
    ><input id="cu-phone" name="phone" value="${phone ?? ""}" inputmode="numeric" autocomplete="off" />
    <p class="sm m" style="margin-top:6px">Telepon 8-15 digit. Email tidak dapat diubah karena dipakai untuk masuk.</p>
    <div class="row" style="margin-top:10px">
      <button class="btn sm" type="submit">Simpan Perubahan</button
      ><button class="btn sm ghost" type="button" data-action="admin:cancelEdit">Batal</button>
    </div>
  </form>`;
}

function detailPanel(customer, draft, editing) {
  const bookings = html`${customer.bookings} ·
    <button class="kvlink" type="button" data-action="admin:customerBookings" data-email="${customer.email}">
      Lihat booking
    </button>`;
  const rows = editing
    ? [
        ["Email", customer.email],
        ["Booking", bookings],
        ["Total belanja", formatRupiah(customer.spent)],
      ]
    : [
        ["Nama", customer.name],
        ["Email", customer.email],
        ["Telepon", customer.phone || "-"],
        ["Booking", bookings],
        ["Total belanja", formatRupiah(customer.spent)],
      ];
  const editSection = editing
    ? editForm(customer, draft)
    : html`<button
        class="btn sm soft"
        type="button"
        style="margin-top:12px;width:100%"
        data-action="admin:startEdit"
        data-key="customer-${customer.id}"
      >
        ${icon("edit", 16)} Ubah Pengguna
      </button>`;
  return html`<aside class="card bdet" aria-label="Detail pengguna ${customer.name}">
    <div class="row sp">
      <h3 class="h3">Detail Pengguna</h3>
      <div class="row" style="gap:6px">
        <button
          class="ibtn del"
          data-action="admin:deleteCustomer"
          data-id="${customer.id}"
          data-name="${customer.name}"
          title="Hapus akun"
          aria-label="Hapus akun ${customer.name}"
        >
          ${icon("trash", 18)}</button
        ><button class="ib" data-action="admin:closeCustomer" title="Tutup" aria-label="Tutup detail">✕</button>
      </div>
    </div>
    ${keyValueRows(rows)} ${editSection}
  </aside>`;
}

export function usersView(state) {
  const { customers, customerDetail: detail, query, drafts, editing } = state.admin;
  if (!customers) {
    return loadingCard();
  }
  const key = detail ? "customer-" + detail.id : "";
  return html`<div class="bgrid ${detail ? "open" : ""}">
    <div class="card">
      <div class="tbl">
        <table>
          <tr>
            <th>Nama</th>
            <th class="bx">Email</th>
            <th class="bx">Telepon</th>
            <th>Booking</th>
            <th>Total belanja</th>
          </tr>
          ${customerRows(customers, query, detail && detail.id)}
        </table>
      </div>
    </div>
    ${detail ? detailPanel(detail, drafts[key], editing == key) : ""}
  </div>`;
}
