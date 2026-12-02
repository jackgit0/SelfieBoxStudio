// Sesi studio di panel admin (panel "Detail Sesi", dulu sMonth, sessLoad, sNav, sAdd, sSave, sDel di admin.js).
// Bulan "YYYY-MM" dan hari "YYYY-MM-DD" yang tampil disimpan per studio di slice admin (sessionMonths, sessionDays); bawaan = hari ini.
// Sesi dimuat per bulan dan disimpan di admin.sessions["<studio>|<bulan>"].
import { padTwo } from "../../core/format.js";
import { confirmPath } from "./confirmable.js";

export function shownMonth(admin, studioId, today) {
  return admin.sessionMonths[studioId] || today.slice(0, 7);
}

export function shownDay(admin, studioId, today) {
  return admin.sessionDays[studioId] || today;
}

export function sessionsKey(admin, studioId, today) {
  return studioId + "|" + shownMonth(admin, studioId, today);
}

// "2026-12" + 1 → "2027-01" (tanpa batas mundur: admin boleh melihat sesi bulan lalu)
export function shiftMonth(month, step) {
  const [year, monthNumber] = month.split("-").map(Number);
  const target = year * 12 + (monthNumber - 1) + Number(step);
  return `${Math.floor(target / 12)}-${padTwo((target % 12) + 1)}`;
}

// hari terpilih setelah pindah bulan: hari ini bila bulannya bulan sekarang, selain itu tanggal 1
export function dayForMonth(month, today) {
  return today.startsWith(month) ? today : month + "-01";
}

// isian form Tambah sesi → body server; berulang kosong = 1 hari
export function addBody(values) {
  return {
    date: values.date,
    start: values.start,
    end: values.end,
    repeat: values.repeat === "" || values.repeat === undefined ? 1 : Number(values.repeat),
  };
}

// isian form Hapus berulang → body server (sama dengan Tambah sesi: tanggal, jam, jumlah hari)
export const rangeDeleteBody = addBody;

// ---- jam Selesai mengikuti jam Mulai (seperti Google Calendar) ----
const DAY_END = 23 * 60 + 59;
const DEFAULT_SPAN = 50; // lama sesi bawaan (menit) bila jam Selesai belum valid

function minutes(time) {
  const match = /^(\d{2}):(\d{2})$/.exec(time || "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function clock(total) {
  return `${padTwo(Math.floor(total / 60))}:${padTwo(total % 60)}`;
}

// lama sesi (menit) dari jam mulai ke jam selesai; null bila salah satu kosong atau selesai tidak lebih akhir
export function sessionSpan(start, end) {
  const from = minutes(start);
  const to = minutes(end);
  return from === null || to === null || to <= from ? null : to - from;
}

// jam Selesai baru setelah jam Mulai berubah: lama sesi dipertahankan, paling lambat 23:59; null bila jam Mulai belum lengkap
export function followEnd(start, span) {
  const from = minutes(start);
  if (from === null) {
    return null;
  }
  return clock(Math.min(from + (Number(span) > 0 ? Number(span) : DEFAULT_SPAN), DAY_END));
}

export function changeBody(values) {
  return { date: values.date, start: values.start, end: values.end };
}

export function loadSessions(api, studioId, month) {
  return api.get(`/admin/studios/${studioId}/sessions?month=${month}`);
}

// jawaban { created: [...], skipped: ["YYYY-MM-DD", ...] }
export function addSessions(api, studioId, body) {
  return api.post(`/admin/studios/${studioId}/sessions`, body);
}

export function updateSession(api, id, body, confirmed = false) {
  const path = "/admin/sessions/" + id;
  return api.patch(confirmed ? confirmPath(path) : path, body);
}

// hapus banyak sesi satu studio: body { ids } (sesi terpilih) atau { date, start, end, repeat } (hapus berulang).
// Server selalu membalas 409 needs_confirm + dampak lebih dulu; jawaban akhir { deleted, skipped_running, cancelled, refunded, refund_failed }
export function deleteSessions(api, studioId, body, confirmed = false) {
  const path = `/admin/studios/${studioId}/sessions/delete`;
  return api.post(confirmed ? confirmPath(path) : path, body);
}

export function deleteSession(api, id, confirmed = false) {
  const path = "/admin/sessions/" + id;
  return api.del(confirmed ? confirmPath(path) : path);
}
