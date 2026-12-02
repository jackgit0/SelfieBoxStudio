// Galeri Demo (/admin/demo-gallery): foto Mode Demo Session Assistant yang disimpan di akun admin yang masuk (bukan milik customer).
// Murni; api diberikan pemanggil.

// foto demo admin ini, terbaru dulu: [{ id, studio_id, studio_name, taken_at }]
export function loadDemoPhotos(api) {
  return api.get("/admin/demo-photos");
}

export function deleteDemoPhoto(api, photoId) {
  return api.del(`/admin/demo-photos/${photoId}`);
}

// tanggal WIB (YYYY-MM-DD) sebuah waktu ms
const wibDate = milliseconds => new Date(milliseconds + 7 * 3600e3).toISOString().slice(0, 10);

// kartu Galeri Demo: satu kelompok per tanggal (WIB) dan studio, urutan foto (terbaru dulu) dipertahankan
export function groupDemoPhotos(photos) {
  const groups = new Map();
  for (const photo of photos) {
    const date = wibDate(photo.taken_at);
    const key = `${date}|${photo.studio_id}`;
    if (!groups.has(key)) {
      groups.set(key, { key, date, studio_name: photo.studio_name, photos: [] });
    }
    groups.get(key).photos.push(photo);
  }
  return [...groups.values()];
}
