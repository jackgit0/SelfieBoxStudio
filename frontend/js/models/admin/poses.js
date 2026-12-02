// Pose panduan sesi foto di panel admin (dulu poseSave, poseDel di admin.js): foto contoh pose dan rentang jumlah orang, tanpa nama. Server menjawab POST dengan { id }.

export function loadPoses(api) {
  return api.get("/admin/poses");
}

// isian baris → body server; image = foto yang baru diunggah (wajib saat menambah, opsional saat mengubah: server memakai foto lama)
export function poseBody(values, image) {
  const body = { people_range_id: Number(values.people_range_id) };
  if (image) {
    body.img = image;
  }
  return body;
}

export function savePose(api, id, body) {
  return id ? api.patch("/admin/poses/" + id, body) : api.post("/admin/poses", body);
}

export function deletePose(api, id) {
  return api.del("/admin/poses/" + id);
}

// isi halaman Daftar Pose (tampilan seperti Properti, dev/pose-detail-plan.md) dari slice admin dan rentang jumlah orang data master:
// - tabs: satu tab per rentang jumlah orang dengan jumlah posenya; tab = pilihan admin.poseTab, selain itu tab pertama yang berisi
// - cards: pose tab itu; open = pose yang dibuka (admin.editing "pose-<id>") bila ada di tab ini, null saat menambah ("pose-new"),
//   selain itu kartu pertama, atau form baru bila tab kosong; openKey = kunci draf/gambar panel; fresh = isian awal pose baru
export function posePage(admin, peopleRanges) {
  const poses = admin.poses || [];
  const tabs = peopleRanges.map(range => ({
    id: range.id,
    label: range.range + " orang",
    count: poses.filter(pose => pose.people_range_id == range.id).length,
  }));
  const chosen = tabs.find(tab => tab.id == admin.poseTab);
  const active = chosen || tabs.find(tab => tab.count) || tabs[0] || null;
  const tab = active ? active.id : null;
  const cards = poses.filter(pose => pose.people_range_id == tab);
  const editing = String(admin.editing || "");
  const edited = cards.find(pose => editing == "pose-" + pose.id);
  const open = editing == "pose-new" ? null : edited || cards[0] || null;
  return {
    tabs,
    tab,
    label: active ? active.label : "",
    cards,
    open,
    openKey: open ? "pose-" + open.id : "pose-new",
    fresh: { people_range_id: tab || 1 },
  };
}
