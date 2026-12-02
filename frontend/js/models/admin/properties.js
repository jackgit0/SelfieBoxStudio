// Properti studio di panel admin (dulu CATS, propBody, propSave, propDel di admin.js). Kategori "Background" menjadi background, selain itu aksesori.
// Setiap properti milik satu studio (studio_id; nama yang sama boleh ada di studio lain sebagai baris sendiri dengan Jumlah sendiri).
import { matchesQuery } from "./search.js";

export const CATEGORIES = ["Background", "Topi", "Rompi", "Kalung", "Kacamata", "Lainnya"];

export function loadProperties(api) {
  return api.get("/admin/properties");
}

// isian form (teks) → body server; image = gambar yang baru diunggah (opsional). studio_id hanya dikirim bila form memilikinya
// (kosong = null, server menjawab "Studio wajib dipilih"); PATCH tanpa studio_id mempertahankan studio lama
export function propertyBody(values, image) {
  const body = { name: values.name, category: values.category, qty: Number(values.qty) };
  if ("studio_id" in values) {
    body.studio_id = values.studio_id ? Number(values.studio_id) : null;
  }
  if (image) {
    body.img = image;
  }
  return body;
}

// id = properti yang diubah; tanpa id = properti baru (server menjawab { id })
export function saveProperty(api, id, body) {
  return id ? api.patch("/admin/properties/" + id, body) : api.post("/admin/properties", body);
}

export function deleteProperty(api, id) {
  return api.del("/admin/properties/" + id);
}

// kategori di luar daftar ditampilkan di tab Lainnya
const categoryOf = property => (CATEGORIES.includes(property.category) ? property.category : "Lainnya");

// isi halaman Daftar Properti (Figma "Admin - Properti") dari slice admin, tanpa mengubah urutan server:
// - list: properti setelah saringan studio (admin.propertyStudio, "" = semua) dan kotak cari (nama, kategori, studio); dipakai judul "(n)"
// - tabs: satu tab per kategori dengan jumlahnya (Lainnya hanya bila berisi); tab = pilihan admin.propertyTab, selain itu tab pertama yang berisi
// - cards: properti tab itu; openKey: kartu yang sedang diubah (admin.editing) bila ada di tab ini, "property-new" saat menambah,
//   selain itu kartu pertama, atau form baru bila tab kosong; open = properti itu (null = baru); fresh = isian awal properti baru
export function propertyPage(admin) {
  const list = (admin.properties || []).filter(
    property =>
      (!admin.propertyStudio || property.studio_id == admin.propertyStudio) &&
      matchesQuery(admin.query, property.name, property.category, property.studio_name),
  );
  const tabs = CATEGORIES.map(category => ({
    category,
    count: list.filter(property => categoryOf(property) == category).length,
  })).filter(tab => tab.category != "Lainnya" || tab.count);
  const chosen = tabs.find(tab => tab.category == admin.propertyTab);
  const tab = (chosen || tabs.find(entry => entry.count) || tabs[0]).category;
  const cards = list.filter(property => categoryOf(property) == tab);
  const editing = String(admin.editing || "");
  const edited = cards.find(property => editing == "property-" + property.id);
  const open = editing == "property-new" ? null : edited || cards[0] || null;
  return {
    list,
    tabs,
    tab,
    cards,
    open,
    openKey: open ? "property-" + open.id : "property-new",
    fresh: { name: "", category: tab, qty: 1, studio_id: admin.propertyStudio || "" },
  };
}
