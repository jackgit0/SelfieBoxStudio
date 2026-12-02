// Galeri Demo (/admin/demo-gallery): foto Mode Demo Session Assistant yang disimpan di akun admin yang masuk (bukan milik customer).
// Seperti Galeri customer: satu entri per demo (run), pilih untuk dicetak sesuai kuota demo, favorit, hapus satu / massal, konfirmasi, unduh.
// Murni; api diberikan pemanggil.

// { quota, runs: [{ run, studio_id, studio_name, start, confirmed, photos: [{ id, t, fav, sel }] }] }, demo terbaru dulu
export function loadDemoGallery(api) {
  return api.get("/admin/demo-photos");
}

export function setSelected(api, photoId, selected) {
  return api.patch(`/admin/demo-photos/${photoId}`, { sel: selected });
}

export function setFavourite(api, photoId, favourite) {
  return api.patch(`/admin/demo-photos/${photoId}`, { fav: favourite });
}

export function deleteDemoPhoto(api, photoId) {
  return api.del(`/admin/demo-photos/${photoId}`);
}

// jawaban = { deleted, skipped_favorites } (foto favorit tidak ikut terhapus)
export function removeMany(api, photoIds) {
  return api.post("/admin/demo-photos/bulk-delete", { ids: photoIds });
}

export function confirmRun(api, run) {
  return api.post(`/admin/demo-runs/${run}/confirm`);
}

// demo yang dibuka: pilihan admin, selain itu demo terbaru (pertama di daftar); null bila belum ada foto demo
export function runOf(gallery, selectedRun) {
  const runs = (gallery && gallery.runs) || [];
  return runs.find(item => item.run == selectedRun) || runs[0] || null;
}

export function downloadName(photoId) {
  return `selfiebox-demo-${photoId}.jpg`;
}
