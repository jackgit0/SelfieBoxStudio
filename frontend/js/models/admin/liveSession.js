// Sesi foto di tablet studio (Admin → Studio → ikon mata, /admin/studios/:id/live) dan check-in di Admin → Booking. Murni; api diberikan pemanggil.
// Tablet masuk sebagai admin; customer tidak lagi memulai sesi atau mengambil foto dari perangkatnya sendiri.

// keadaan tablet: { studio, state: "idle" | "ready" | "running", booking (sudah check-in), next (booking berikutnya hari ini), session (bila berjalan) }
export function loadLive(api, studioId) {
  return api.get(`/admin/studios/${studioId}/live`);
}

// check-in di meja depan (hari sesi, sampai slot berakhir): jawaban = detail booking admin terbaru
export function checkIn(api, bookingId) {
  return api.post(`/admin/bookings/${bookingId}/checkin`);
}

// Mulai Sesi di tablet (sudah check-in, jam slot sudah tiba): jawaban = sesi berjalan
export function startSession(api, bookingId) {
  return api.post(`/admin/bookings/${bookingId}/start`);
}

// sisa waktu dan status terbaru: { left, status, photos, … }
export function syncSession(api, sessionId) {
  return api.get(`/admin/photo-sessions/${sessionId}`);
}

// unggah satu foto (data URL JPEG): jawaban = { id, t }
export function shoot(api, sessionId, image) {
  return api.post(`/admin/photo-sessions/${sessionId}/photos`, { img: image });
}

export function deletePhoto(api, photoId) {
  return api.del(`/admin/photos/${photoId}`);
}

// Akhiri Sesi: butuh password admin (customer sendirian di ruang studio bersama tablet)
export function endSession(api, sessionId, password) {
  return api.post(`/admin/photo-sessions/${sessionId}/end`, { password });
}

// Keluar dari layar tablet ke Admin → Studio: password admin dicek di server
export function verifyPassword(api, password) {
  return api.post("/admin/verify-password", { password });
}

// paling banyak foto yang boleh diambil: dua kali kuota paket (sama dengan server); Mode Demo memakai batas dari config.js (pkg.limit)
export function photoLimit(pkg) {
  return pkg.limit || pkg.photo_count * 2;
}

// ---------- Mode Demo (ikon mata saat tidak ada booking yang check-in) ----------
// sesi hanya ada di tablet: tanpa booking, sesi, atau slot di server; timer dan kuota dari config.js; bentuknya sama dengan sesi nyata
// (layar kamera tidak perlu tahu bedanya), demo: true memilih rute foto demo. Foto disimpan di akun admin yang masuk (Galeri Demo).
export function demoSession(studio, { minutes, limit, now }) {
  return {
    id: `demo-${now}`,
    demo: true,
    studio_id: studio.id,
    studio_name: studio.name,
    status: "Aktif",
    left: minutes * 60,
    end_at: now + minutes * 60000,
    customer: "Demo",
    package: { name: "Mode Demo", limit, dur: minutes },
    photos: [],
  };
}

// sisa detik demo dari jam tablet (interval 1 detik bisa melambat saat tab di latar belakang)
export function demoLeft(session, now) {
  return Math.max(0, Math.ceil((session.end_at - now) / 1000));
}

// foto demo: run = id demo di tablet (satu entri Galeri Demo per demo); jawaban = { id, t, studio_id }
export function shootDemo(api, studioId, run, image) {
  return api.post(`/admin/studios/${studioId}/demo-photos`, { img: image, run });
}

export { deleteDemoPhoto } from "./demoGallery.js";

// pilihan timer foto di kartu TIMER (Figma "camera preview"): 3 atau 5 detik
export const SELF_TIMERS = [3, 5];

// background dari properti admin (kategori Background), urut seperti data master
export function backgroundsOf(master) {
  return (master.properties || []).filter(item => item.type == "background" || item.category == "Background");
}

// warna datar sebuah background untuk foto simulasi (tanpa kamera): warna pertama dari "warna1,warna2"; null bila hanya gambar
export function backgroundFill(background) {
  return background && background.bg ? background.bg.split(",")[0].trim() : null;
}
