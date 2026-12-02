// View panel Detail Sesi admin: kalender bulan (titik = ada sesi), chip jam per hari, form ubah dan tambah sesi
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdminState } from "../../../js/controllers/AdminController.js";
import { sessionPanel } from "../../../js/views/admin/sessions.js";
import { flat } from "../../helpers/markup.js";

const today = "2026-11-25";
const studio = { id: 3, name: "Melati" };
const list = [
  { id: 7, date: "2026-11-25", start: "09:00", end: "09:50", status: "AVAILABLE", past: false, booking: null, impact: {} },
  { id: 8, date: "2026-11-25", start: "10:00", end: "10:50", status: "UNAVAILABLE", past: false, booking: { id: 12, customer: "Budi <b>", status: "Terbayar" }, impact: {} },
  { id: 9, date: "2026-11-25", start: "08:00", end: "08:50", status: "AVAILABLE", past: true, booking: null, impact: {} },
  { id: 10, date: "2026-11-25", start: "11:00", end: "11:50", status: "UNAVAILABLE", past: false, booking: { id: 13, customer: "Sari", status: "Sesi Berjalan" }, impact: {} },
  { id: 11, date: "2026-11-27", start: "09:00", end: "09:50", status: "AVAILABLE", past: false, booking: null, impact: {} },
];
const render = admin => flat(sessionPanel({ ...createAdminState(), sessions: { "3|2026-11": list }, ...admin }, studio, today));

test("sesi: Memuat… sampai sesi bulan itu ada", () => {
  assert.match(flat(sessionPanel(createAdminState(), studio, today)), /Detail Sesi<\/h4><p class="m">Memuat…/);
});

test("sesi: kalender November 2026 (Senin pertama, 6 kotak kosong, 30 hari), titik pada hari bersesi, hari ini dan hari terpilih", () => {
  const out = render({});
  assert.match(out, /November 2026/);
  assert.equal((out.match(/<i><\/i>/g) || []).length, 6);
  assert.equal((out.match(/data-action="studio:pickSessionDay"/g) || []).length, 30);
  assert.match(out, /<button class="cd on dot now" data-action="studio:pickSessionDay" data-studio="3" data-date="2026-11-25" aria-label="2026-11-25, 4 sesi" aria-pressed="true">25<\/button>/);
  assert.match(out, /<button class="cd  dot " data-action="studio:pickSessionDay" data-studio="3" data-date="2026-11-27" aria-label="2026-11-27, 1 sesi" aria-pressed="false">27<\/button>/);
  assert.match(out, /aria-label="Bulan sebelumnya" data-action="studio:moveSessionMonth" data-studio="3" data-step="-1"/);
  assert.match(out, /aria-label="Bulan berikutnya" data-action="studio:moveSessionMonth" data-studio="3" data-step="1"/);
  for (const day of ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]) assert.ok(out.includes(`<small>${day}</small>`), day);
});

test("sesi: chip jam hari terpilih dengan status (Tersedia, Terisi + pelanggan, lewat, Berlangsung) dan tombol TAMBAH", () => {
  const out = render({});
  assert.match(out, /Rabu, 25 November · 4 sesi/);
  assert.match(out, /<button class="schip   " data-action="studio:toggleSession" data-studio="3" data-id="7" aria-expanded="false">09:00 - 09:50<small>Tersedia<\/small><\/button>/);
  assert.match(out, /<button class="schip full  "[^>]*data-id="8"[^>]*>10:00 - 10:50<small>Terisi · #12 Budi &lt;b&gt;<\/small>/);
  assert.match(out, /<button class="schip  past "[^>]*data-id="9"[^>]*>08:00 - 08:50<small>lewat<\/small>/);
  assert.match(out, /data-id="10"[^>]*>11:00 - 11:50<small>Berlangsung · #13 Sari<\/small>/);
  assert.match(out, /<button class="schip add" data-action="studio:toggleAddSession" data-studio="3" aria-expanded="false">.*TAMBAH<\/button>/s);
  assert.ok(!out.includes("Belum ada sesi pada tanggal ini."));
});

test("sesi: hari tanpa sesi → keterangan kosong", () => {
  const out = render({ sessionDays: { 3: "2026-11-26" } });
  assert.match(out, /0 sesi/);
  assert.ok(out.includes("Belum ada sesi pada tanggal ini."));
});

test("sesi: chip terbuka → form ubah (data-submit studio:saveSession) dengan hapus, Simpan, Tutup", () => {
  const out = render({ editingSession: 8 });
  assert.match(out, /data-id="8" aria-expanded="true"/);
  assert.match(out, /class="schip full  on"/);
  assert.match(out, /<b>Sesi 2026-11-25 · 10:00 - 10:50<\/b>/);
  assert.match(out, /data-action="studio:deleteSession" data-studio="3" data-id="8"[^>]*aria-label="Hapus sesi 10:00"/);
  assert.ok(out.includes("Booking #12 · Budi &lt;b&gt; · Akan Datang"));
  assert.match(out, /<form class="sform" novalidate data-submit="studio:saveSession" data-studio="3" data-id="8" data-span="50">/);
  assert.match(out, /data-action="studio:openRangeDelete" data-studio="3" data-id="8">Hapus berulang<\/button>/);
  assert.match(out, /name="date" type="date" value="2026-11-25"/);
  assert.match(out, /name="start" type="time" value="10:00"/);
  assert.match(out, /name="end" type="time" value="10:50"/);
  assert.match(out, /type="submit">Simpan<\/button>/);
  assert.match(out, /data-action="studio:closeSessionForm"[^>]*>Tutup<\/button>/);
});

test("sesi: draf ubah yang gagal disimpan tampil; sesi lewat atau berlangsung tidak dapat diubah", () => {
  assert.match(render({ editingSession: 7, drafts: { "session-7": { date: "2026-11-26", start: "09:30", end: "10:20" } } }), /name="start" type="time" value="09:30"/);
  const past = render({ editingSession: 9 });
  assert.ok(past.includes("Belum ada booking pada sesi ini."));
  assert.ok(past.includes("Sesi sudah lewat sehingga tidak dapat diubah."));
  assert.ok(!past.includes("studio:saveSession"));
  assert.ok(render({ editingSession: 10 }).includes("Sesi foto sedang berlangsung sehingga tidak dapat diubah."));
});

test("sesi: TAMBAH terbuka → form tambah (data-submit studio:addSession), tanggal minimal hari ini, berulang", () => {
  const out = render({ addingSessionFor: 3 });
  assert.match(out, /data-action="studio:toggleAddSession" data-studio="3" aria-expanded="true"/);
  assert.match(out, /<form class="sform" novalidate data-submit="studio:addSession" data-studio="3" data-span="50"><b>Tambah sesi<\/b>/);
  assert.match(out, /name="date" type="date" min="2026-11-25" value="2026-11-25"/);
  assert.match(out, /name="start" type="time" value="09:00"/);
  assert.match(out, /name="end" type="time" value="09:50"/);
  assert.match(out, /name="repeat" type="number" min="1" max="30" value="1"/);
  assert.ok(out.includes("Berulang 1 = hanya tanggal ini; lebih dari 1 = jam yang sama pada hari-hari berikutnya (tanggal yang bertabrakan dilewati)."));
  assert.match(out, /type="submit">Tambah<\/button>/);
  assert.match(out, /data-action="studio:closeSessionForm"[^>]*>Batal<\/button>/);
  // hari terpilih yang sudah lewat → tanggal awal hari ini; draf gagal → isiannya
  assert.match(render({ addingSessionFor: 3, sessionDays: { 3: "2026-11-02" } }), /min="2026-11-25" value="2026-11-25"/);
  assert.match(render({ addingSessionFor: 3, drafts: { "session-new-3": { date: "2026-11-28", start: "13:00", end: "13:50", repeat: "4" } } }), /name="repeat" type="number" min="1" max="30" value="4"/);
});

test("sesi: jam Mulai dan Selesai memakai data-input syncSessionTime; data-span = lama sesi isian (bawaan 50 bila tidak valid)", () => {
  const out = render({ addingSessionFor: 3, drafts: { "session-new-3": { date: "2026-11-28", start: "13:00", end: "14:30", repeat: "1" } } });
  assert.match(out, /data-span="90"/);
  assert.match(out, /name="start" type="time" value="13:00" data-input="studio:syncSessionTime"/);
  assert.match(out, /name="end" type="time" value="14:30" data-input="studio:syncSessionTime"/);
  assert.match(render({ addingSessionFor: 3, drafts: { "session-new-3": { date: "2026-11-28", start: "13:00", end: "12:00", repeat: "1" } } }), /data-span="50"/);
  assert.match(render({ editingSession: 7 }), /name="start" type="time" value="09:00" data-input="studio:syncSessionTime"/);
});

test("sesi: kepala daftar punya Pilih dan Hapus berulang", () => {
  const out = render({});
  assert.match(out, /<div class="row sp shead"><p class="sm m">Rabu, 25 November · 4 sesi<\/p>/);
  assert.match(out, /data-action="studio:startSelectSessions" data-studio="3">Pilih<\/button>/);
  assert.match(out, /data-action="studio:openRangeDelete" data-studio="3" aria-expanded="false">Hapus berulang<\/button>/);
});

test("sesi: mode Pilih → chip jadi pilihan (aria-pressed, centang), yang berlangsung tidak bisa dipilih, tanpa TAMBAH dan form", () => {
  const out = render({ selectingSessionsFor: 3, selectedSessions: [7, 11], editingSession: 8 });
  assert.ok(!out.includes("studio:startSelectSessions") && !out.includes("studio:toggleAddSession") && !out.includes("studio:saveSession"));
  assert.match(out, /<button class="schip   sel" data-action="studio:toggleSelectSession" data-studio="3" data-id="7" aria-pressed="true"><span class="schk"><svg/);
  assert.match(out, /data-id="8" aria-pressed="false"><span class="schk"><\/span>10:00 - 10:50<small>Terisi<\/small>/);
  assert.match(out, /data-id="10" aria-pressed="false" disabled title="Sesi yang sedang berlangsung tidak dapat dihapus">/);
  assert.match(out, /<div class="sbar" role="status"><span class="sm"><b>2<\/b> sesi dipilih<\/span>/);
  assert.match(out, /data-action="studio:selectDaySessions" data-studio="3">Pilih semua hari ini<\/button>/);
  assert.match(out, /class="btn sm danger" type="button" data-action="studio:deleteSelectedSessions" data-studio="3"\s*>Hapus<\/button>/);
  assert.match(out, /data-action="studio:stopSelectSessions">Batal<\/button>/);
  // semua sesi hari ini (selain yang berlangsung) terpilih → Batal pilih hari ini; tidak ada pilihan → Hapus nonaktif
  assert.match(render({ selectingSessionsFor: 3, selectedSessions: [7, 8, 9] }), />Batal pilih hari ini<\/button>/);
  assert.match(render({ selectingSessionsFor: 3, selectedSessions: [] }), /data-action="studio:deleteSelectedSessions" data-studio="3" disabled>/);
});

test("sesi: form Hapus berulang dari draf session-del-<studio> (tanggal, jam, berulang), tombol Hapus merah", () => {
  const out = render({ deletingRangeFor: 3, drafts: { "session-del-3": { date: "2026-11-25", start: "09:00", end: "12:00", repeat: "7" } } });
  assert.match(out, /aria-expanded="true">Hapus berulang<\/button>/);
  assert.match(out, /<form class="sform" novalidate data-submit="studio:deleteSessionRange" data-studio="3" data-span="180"><b>Hapus sesi berulang<\/b>/);
  assert.match(out, /id="sd3d" name="date" type="date" value="2026-11-25"/);
  assert.match(out, /id="sd3e" name="end" type="time" value="12:00" data-input="studio:syncSessionTime"/);
  assert.match(out, /id="sd3r" name="repeat" type="number" min="1" max="30" value="7"/);
  assert.ok(out.includes("Menghapus setiap sesi yang seluruhnya berada di antara jam Mulai dan Selesai"));
  assert.match(out, /<button class="btn sm danger" type="submit">Hapus<\/button>/);
  assert.ok(!render({ deletingRangeFor: 3 }).includes("deleteSessionRange"), "tanpa draf tidak ada form");
});
