// Pengguna (pelanggan) di panel admin: daftar, ubah nama + telepon (panel Detail Pengguna) dan hapus akun beserta seluruh datanya.
// Riwayat pembelian dan foto tidak lagi tampil di sini (imk/dev/admin-users-panel-plan.md): Lihat booking membuka tab Booking.
import { confirmPath } from "./confirmable.js";

export function loadCustomers(api) {
  return api.get("/admin/customers");
}

// PATCH /api/admin/customers/:id { name, phone } → { id, name, email, phone }; aturan sama dengan profil pelanggan (PATCH /api/me)
export function updateCustomer(api, id, body) {
  return api.patch("/admin/customers/" + id, body);
}

// isian form Ubah Pengguna → body PATCH. Server butuh nama dan telepon sekaligus, jadi keduanya dikirim (dirapikan) bila salah satu
// berubah; {} = tidak ada perubahan (controller menampilkan "Tidak ada perubahan." tanpa permintaan)
export function customerBody(customer, values) {
  const name = String(values.name ?? "").trim();
  const phone = String(values.phone ?? "").trim();
  if (name == (customer.name || "") && phone == (customer.phone || "")) {
    return {};
  }
  return { name, phone };
}

// confirmed = ulangi dengan ?confirm=1 (withConfirm; server saat ini tidak meminta konfirmasi untuk akun)
export function deleteCustomer(api, id, confirmed = false) {
  const path = "/admin/customers/" + id;
  return api.del(confirmed ? confirmPath(path) : path);
}
