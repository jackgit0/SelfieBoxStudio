// View halaman admin umum: Dashboard, Pengguna, Transaksi (teks kunci, escaping, keadaan kosong/memuat)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdminState } from "../../../js/controllers/AdminController.js";
import { dashboardView } from "../../../js/views/admin/dashboard.js";
import { usersView } from "../../../js/views/admin/users.js";
import { transactionsView } from "../../../js/views/admin/transactions.js";
import { sampleState } from "../../helpers/fixtures.js";
import { flat } from "../../helpers/markup.js";

const stateWith = admin => ({ ...sampleState(), admin: { ...createAdminState(), ...admin } });
const render = view => flat(view);
const total = (total, n) => ({ total, n });
const revenue = { today: total(50000, 1), week: total(140000, 3), month: total(1600000, 20), all: total(2290000, 30), first_date: "2026-10-01", daily: [{ date: "2026-11-25", n: 1, total: 50000 }] };
const operations = { period: "month", booking_revenue: 1600000, other_income: 0, gross: 1600000, costs: 200000, net: 1400000, items: [{ id: 4, date: "2026-11-20", label: "Sewa <b>studio</b>", kind: "biaya", amount: 200000, note: "" }] };

test("dashboard: memuat sampai pendapatan dan rekap ada", () => {
  assert.match(render(dashboardView(stateWith({}))), /Memuat…/);
  assert.match(render(dashboardView(stateWith({ revenue }))), /Memuat…/);
});

test("dashboard: kartu pendapatan, tabel 7 hari, rekap operasional, periode terpilih, item di-escape, tombol + Tambah item (form tertutup)", () => {
  let out = render(dashboardView(stateWith({ revenue, operations })));
  for (const text of ["Hari ini", "7 hari terakhir", "30 hari terakhir", "Sejak pemesanan pertama", " · mulai 2026-10-01", "Pendapatan 7 hari terakhir", "Rp50.000", "Rekapitulasi Operasional", "Omset bersih", "Rp1.400.000"]) assert.ok(out.includes(text), text);
  assert.match(out, /data-action="admin:startEdit" data-key="operation"><svg[^]*<\/svg> Tambah item<\/button>/);
  assert.ok(!out.includes("<form"));
  assert.match(out, /<option value="month" selected>30 hari terakhir<\/option>/);
  assert.match(out, /data-change="admin:setOperationsPeriod"/);
  assert.ok(out.includes("Sewa &lt;b&gt;studio&lt;/b&gt;"));
  assert.match(out, /data-action="admin:editOperation" data-id="4"/);
  assert.match(out, /data-action="admin:deleteOperation" data-id="4"/);
  assert.match(out, /color:var\(--green\)/);
  out = render(dashboardView(stateWith({ revenue, operations, editing: "operation" })));
  assert.match(out, /<form[^>]*data-submit="admin:saveOperation"/);
  assert.ok(out.includes(">Tambah item</h3>"));
  assert.match(out, /<button class="btn" type="submit">Tambah<\/button><button class="btn ghost" type="button" data-action="admin:cancelOperationEdit">Batal<\/button>/);
  assert.match(out, /name="label" data-edit-focus/);
  assert.ok(!out.includes('data-key="operation"'));
  for (const name of ["date", "label", "kind", "amount", "note"]) assert.match(out, new RegExp(`name="${name}"`), name);
  assert.match(out, /color:var\(--green\)/);
});

test("dashboard: rekap tanpa item → keadaan kosong; omset bersih negatif merah", () => {
  const out = render(dashboardView(stateWith({ revenue, operations: { ...operations, items: [], net: -5 } })));
  assert.ok(out.includes("Belum ada item pada periode ini."));
  assert.match(out, /color:var\(--red\)/);
});

test("dashboard: mode ubah mengisi form dari item, tombol Simpan perubahan + Batal; draf yang gagal disimpan menang", () => {
  const editing = operations.items[0];
  let out = render(dashboardView(stateWith({ revenue, operations, editing: "operation", editingOperation: editing })));
  assert.ok(out.includes("Ubah item"));
  assert.ok(out.includes("Simpan perubahan"));
  assert.match(out, /data-action="admin:cancelOperationEdit"/);
  assert.match(out, /name="amount"[^>]*value="200000"/);
  out = render(dashboardView(stateWith({ revenue, operations, editing: "operation", editingOperation: editing, drafts: { operation: { date: "2026-11-21", label: "Listrik", kind: "pemasukan", amount: "abc", note: "x" } } })));
  assert.match(out, /name="label"[^>]*value="Listrik"/);
  assert.match(out, /<option value="pemasukan" selected>/);
});

test("pengguna: memuat, tabel dengan pencarian (tanpa kolom Foto), klik baris (dan tombol nama) membuka panel, tanpa tombol di baris", () => {
  assert.match(render(usersView(stateWith({}))), /Memuat…/);
  const customers = [{ id: 3, name: "Dewi <i>", email: "d@x.id", phone: "0812", bookings: 2, spent: 90000, photos: 1 }, { id: 4, name: "Budi", email: "b@x.id", phone: "0813", bookings: 0, spent: 0, photos: 0 }];
  let out = render(usersView(stateWith({ customers })));
  assert.ok(out.includes("Dewi &lt;i&gt;"));
  assert.ok(out.includes("Rp90.000"));
  assert.ok(!out.includes("<th>Foto</th>"));
  assert.match(out, /<div class="bgrid ">/);
  assert.ok(!out.includes("bdet"));
  assert.match(out, /<th class="bx">Email<\/th>\s*<th class="bx">Telepon<\/th>/);
  assert.match(out, /<td class="bx">d@x.id<\/td>\s*<td class="bx">0812<\/td>\s*<td>2<\/td>\s*<td>Rp90.000<\/td>\s*<\/tr>/);
  assert.match(out, /<tr class="click " data-action="admin:openCustomer" data-id="3">/);
  assert.match(out, /<button class="rowlink" type="button" data-action="admin:openCustomer" data-id="3" aria-label="Lihat detail Dewi &lt;i&gt;" aria-expanded="false">/);
  assert.ok(!out.includes("admin:deleteCustomer"));
  assert.ok(!/>\s*Detail\s*</.test(out));
  assert.ok(!out.includes("<th></th>"));
  const opened = render(usersView(stateWith({ customers, customerDetail: customers[0] })));
  assert.match(opened, /<div class="bgrid open">/);
  assert.match(opened, /<tr class="click on" data-action="admin:openCustomer" data-id="3">/);
  assert.match(opened, /<tr class="click " data-action="admin:openCustomer" data-id="4">/);
  assert.match(opened, /data-id="3" aria-label="Lihat detail Dewi &lt;i&gt;" aria-expanded="true"/);
  out = render(usersView(stateWith({ customers, query: "budi" })));
  assert.ok(!out.includes("Dewi"));
  assert.ok(out.includes("Budi"));
  out = render(usersView(stateWith({ customers, query: "zzz" })));
  assert.match(out, /<td colspan="5" class="m">Tidak ada pengguna.<\/td>/);
});

test("pengguna: panel Detail Pengguna hanya-baca (data, Lihat booking, Ubah Pengguna, ikon hapus + tutup), tanpa riwayat dan foto", () => {
  const customer = { id: 3, name: "Dewi <i>", email: "d@x.id", phone: "0812", bookings: 2, spent: 90000, photos: 4 };
  const out = render(usersView(stateWith({ customers: [customer], customerDetail: customer })));
  assert.match(out, /<aside class="card bdet" aria-label="Detail pengguna Dewi &lt;i&gt;">/);
  assert.match(out, /<h3 class="h3">Detail Pengguna<\/h3>/);
  for (const [label, value] of [["Nama", "Dewi &lt;i&gt;"], ["Email", "d@x.id"], ["Telepon", "0812"], ["Total belanja", "Rp90.000"]]) {
    assert.ok(out.includes(`<div class="kv "><span>${label}</span><b>${value}</b></div>`), label);
  }
  assert.match(out, /<div class="kv "><span>Booking<\/span><b>2 ·<button class="kvlink" type="button" data-action="admin:customerBookings" data-email="d@x.id">Lihat booking<\/button><\/b><\/div>/);
  assert.match(out, /<button class="ibtn del" data-action="admin:deleteCustomer" data-id="3" data-name="Dewi &lt;i&gt;" title="Hapus akun" aria-label="Hapus akun Dewi &lt;i&gt;">/);
  assert.match(out, /data-action="admin:closeCustomer" title="Tutup" aria-label="Tutup detail"/);
  assert.match(out, /data-action="admin:startEdit" data-key="customer-3"[^>]*>.*Ubah Pengguna/);
  assert.ok(!out.includes("<form"));
  for (const text of ["Riwayat pembelian", "Foto", "/api/admin/photos", "Hapus akun</button>"]) assert.ok(!out.includes(text), text);
});

test("pengguna: Ubah Pengguna membuka form Nama + Telepon (email tetap hanya-baca); draf menang atas data", () => {
  const customer = { id: 3, name: "Dewi <i>", email: "d@x.id", phone: "0812", bookings: 0, spent: 0 };
  let out = render(usersView(stateWith({ customers: [customer], customerDetail: customer, editing: "customer-3" })));
  assert.match(out, /<form novalidate data-submit="admin:saveCustomer" data-id="3">/);
  assert.match(out, /<input id="cu-name" name="name" value="Dewi &lt;i&gt;" autocomplete="off" data-edit-focus>/);
  assert.match(out, /<input id="cu-phone" name="phone" value="0812" inputmode="numeric" autocomplete="off">/);
  assert.match(out, /<button class="btn sm" type="submit">Simpan Perubahan<\/button>/);
  assert.match(out, /data-action="admin:cancelEdit"/);
  assert.ok(!out.includes("Ubah Pengguna</button>"));
  assert.ok(!out.includes("<span>Nama</span>"));
  assert.ok(!out.includes("<span>Telepon</span>"));
  assert.ok(out.includes('<div class="kv "><span>Email</span><b>d@x.id</b></div>'));
  out = render(usersView(stateWith({ customers: [customer], customerDetail: customer, editing: "customer-3", drafts: { "customer-3": { name: "Dewi B", phone: "12<3" } } })));
  assert.match(out, /name="name" value="Dewi B"/);
  assert.match(out, /name="phone" value="12&lt;3"/);
  out = render(usersView(stateWith({ customers: [customer], customerDetail: customer, editing: "customer-4" })));
  assert.ok(!out.includes("<form"));
});

test("transaksi: memuat, total masuk/refund, baris dengan label status, pencarian, kosong", () => {
  assert.match(render(transactionsView(stateWith({}))), /Memuat…/);
  const transactionsData = { paid: 150000, refunded: 50000, rows: [{ invoice: "INV-1", paid_at: 0, customer: "Dewi", email: "d@x.id", method: "qris", amount: 50000, status: "refunded", refunded_at: 0 }, { invoice: "INV-2", paid_at: 0, customer: "<Budi>", email: "b@x.id", method: null, amount: 100000, status: "paid", refunded_at: null }] };
  let out = render(transactionsView(stateWith({ transactions: transactionsData })));
  for (const text of ["Total pembayaran masuk", "Rp150.000", "Total refund", "Rp50.000", "INV-1", "&lt;Budi&gt;"]) assert.ok(out.includes(text), text);
  assert.match(out, /<span class="tag ok">Berhasil<\/span>/);
  out = render(transactionsView(stateWith({ transactions: transactionsData, query: "inv-2" })));
  assert.ok(!out.includes("INV-1"));
  out = render(transactionsView(stateWith({ transactions: { paid: 0, refunded: 0, rows: [] } })));
  assert.ok(out.includes("Belum ada transaksi."));
});
