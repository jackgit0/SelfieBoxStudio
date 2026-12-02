// StudioController, sisi pelanggan (tabel MVC APS: StudioController = studio + sesi): filter Browse, bookmark, tab properti (gulir ke kategori + scroll-spy),
// ketersediaan sesi (prefetch setelah render Browse dan Pilih Waktu) dan muat ulang data master.
// Sisi admin (fase 8b, dulu bagian Studio dan Sesi di admin.js): Daftar Studio dengan Tambah Studio → Ringkasan Studio → Berhasil, ubah dan hapus studio,
// panel Detail Sesi (kalender bulan, tambah/ubah/hapus sesi, hapus beberapa sesi lewat mode Pilih, Hapus berulang; jam Selesai mengikuti jam Mulai). Aksi admin lewat AdminController (admin.run / admin.load / handleAccessError).
// Metode yang dipanggil dari atribut data-* menerima (dataset, event) dari core/events.js.
import { isoDate } from "../core/format.js";
import { shiftMonth } from "../components/calendar.js";
import { sessionChangeBody, sessionImpactBody, sessionsBulkBody, studioImpactBody } from "../views/admin/dialogs.js";
import { CANCELLED } from "./AdminController.js";
import { ALL_CATEGORIES } from "../views/customer/studio.js";

// rute yang menampilkan jam kosong (Browse dan langkah Pilih Waktu, juga saat reschedule)
const AVAILABILITY_ROUTES = ["home", "time"];

// tab properti yang menyala: kategori terakhir yang kartu pertamanya sudah sampai bawah tab bar (selisih 1 px untuk pembulatan);
// sudah digulir sampai bawah halaman = kategori terakhir (kategori pendek di akhir tidak bisa naik sampai tab bar);
// di atas kartu pertama, atau halaman yang tidak bisa digulir, = Semua. cats = [{ name, top }] berurutan seperti di grid.
export function activeCategory({ cats, barBottom, innerHeight, scrollY, scrollHeight }) {
  let current = ALL_CATEGORIES;
  for (const cat of cats) {
    if (cat.top <= barBottom + 1) {
      current = cat.name;
    }
  }
  if (cats.length && scrollY > 0 && innerHeight + scrollY >= scrollHeight - 6) {
    current = cats[cats.length - 1].name;
  }
  return current;
}

// admin = AdminController (run, load, handleAccessError); files.readImage(file) → data URL yang sudah diperkecil (components/imageFile.js)
// propertyNav = adaptor DOM tab properti Detail Studio (components/propertyNav.js): scrollToCategory, measure, markCategory, listenScroll
export function createStudioController({
  api,
  store,
  ui,
  router,
  models,
  admin: adminCore = null,
  files = null,
  propertyNav = null,
  now = () => new Date(),
}) {
  const { studio: studioModel, master: masterModel } = models;
  // scroll-spy tab properti: pelepas listener, tab yang sedang menyala, dan tab yang diklik selama halaman masih menuju ke sana
  let stopPropertyListener = null;
  let markedCategory = null;
  let pendingCategory = null;

  function markCategory(category) {
    if (category !== markedCategory) {
      markedCategory = category;
      propertyNav.markCategory(category);
    }
  }

  // tab yang diklik tetap menyala selama gulir menuju ke sana (melewati kategori lain) atau bila bawah halaman berhenti sebelum sampai;
  // dilepas begitu kategorinya tercapai atau pengguna menggulir ke arah sebaliknya
  function propertySpy() {
    const position = propertyNav.measure();
    const active = activeCategory(position);
    if (pendingCategory) {
      const moved = position.scrollY - pendingCategory.lastY;
      pendingCategory.lastY = position.scrollY;
      if (active === pendingCategory.name || moved * pendingCategory.direction < 0) {
        pendingCategory = null;
      }
    }
    markCategory(pendingCategory ? pendingCategory.name : active);
  }

  // bulan sekarang (batas mundur kalender)
  function currentMonth() {
    const today = now();
    return { year: today.getFullYear(), month: today.getMonth() };
  }

  // studio dan tanggal yang perlu data ketersediaan untuk rute aktif
  function availabilityTargets(state) {
    const today = isoDate(now());
    if (state.runtime.route.name === "home") {
      return {
        date: studioModel.filterDate(state.persisted.hDate, today),
        studioIds: state.master.studios.map(studio => studio.id),
      };
    }
    const studioIds = state.booking.studio ? [state.booking.studio] : [];
    return { date: state.booking.date || today, studioIds };
  }

  // ---------- sisi admin ----------
  const adminState = () => store.get().admin;
  const adminModels = () => models.admin;
  const today = () => isoDate(now());

  function updateAdmin(patch, { silent = true } = {}) {
    store.update("admin", patch, { silent });
  }

  // toast yang dibaca AdminController.run setelah aksi selesai (okMessage kosong)
  function setToast(toast) {
    store.update("runtime", { toast: { message: "", error: "", ...toast } }, { silent: true });
  }

  function without(object, key) {
    const { [key]: dropped, ...rest } = object;
    return rest;
  }

  // data master (studio untuk pelanggan) dimuat ulang tanpa render
  async function reloadMaster() {
    store.update("master", await masterModel.loadMaster(api), { silent: true });
  }

  function findSession(studioId, id) {
    const list = adminState().sessions[adminModels().sessions.sessionsKey(adminState(), studioId, today())] || [];
    return list.find(session => session.id == id);
  }

  // setelah sesi berubah: cache sesi studio itu dibuang, ringkasan dikosongkan, daftar studio (jumlah sesi, dampak hapus) dimuat ulang tanpa layar Memuat
  async function refreshSessions(studioId) {
    const prefix = studioId + "|";
    const sessions = Object.fromEntries(
      Object.entries(adminState().sessions).filter(([key]) => !key.startsWith(prefix)),
    );
    updateAdmin({ sessions, bookings: null, transactions: null, revenue: null, operations: null });
    try {
      updateAdmin({ studios: await adminModels().studios.loadStudios(api) });
    } catch (error) {
      updateAdmin({ studios: null }); // gagal muat ulang: daftar dimuat lagi saat render
    }
  }

  // hapus banyak sesi: server selalu meminta konfirmasi dulu (409 + dampak), jadi tanpa dialog awal
  function bulkDelete(studioId, body, title) {
    return adminModels().confirmable.withConfirm(
      confirmed => adminModels().sessions.deleteSessions(api, studioId, body, confirmed),
      { ui, title, okLabel: "Ya, Hapus Sesi", describeImpact: sessionsBulkBody, askFirst: false },
    );
  }

  function bulkSummary(answer) {
    const skipped = answer.skipped_running ? ` ${answer.skipped_running} sesi yang sedang berlangsung dilewati.` : "";
    return `${answer.deleted} sesi dihapus.${skipped}` + adminModels().studios.cancelledSummary(answer);
  }

  // form yang terbuka milik studio ini: Detail Studio, properti studio ini (property-<id>) atau properti baru di sini (property-new@<id>)
  function editsInStudio(id) {
    const editing = String(adminState().editing || "");
    const own = (adminState().properties || []).filter(property => property.studio_id == id);
    return (
      editing == "studio-" + id ||
      editing == "property-new@" + id ||
      own.some(property => editing == "property-" + property.id)
    );
  }

  const controller = {
    // kalender Filter Jadwal (data-context="home"): pilih tanggal
    pickDate(dataset) {
      store.update("persisted", { hDate: dataset.date });
    },

    // panah bulan kalender Filter Jadwal; tidak bisa mundur melewati bulan sekarang
    moveMonth(dataset) {
      const calendars = store.get().runtime.calendar;
      const next = shiftMonth(calendars.home || currentMonth(), dataset.step, currentMonth());
      if (!next) {
        return;
      }
      store.update("runtime", { calendar: { ...calendars, home: next } });
    },

    setHourFrom(dataset, event) {
      store.update("persisted", { hFrom: Number(event.target.value) });
    },

    setHourTo(dataset, event) {
      store.update("persisted", { hTo: Number(event.target.value) });
    },

    // bintang di kartu studio dan Detail Studio; daftar bookmark disimpan (localStorage)
    toggleBookmark(dataset) {
      const bookmarks = studioModel.toggleBookmark(store.get().persisted.bm, Number(dataset.id));
      store.update("persisted", { bm: bookmarks });
    },

    // tab kategori properti di Detail Studio: langsung menyala, lalu halaman digulir ke kartu pertama kategorinya (Semua → awal bagian)
    scrollToCategory({ category }) {
      if (!propertyNav) {
        return;
      }
      const position = propertyNav.measure();
      const target = position.cats.find(cat => cat.name === category);
      const direction = target && target.top > position.barBottom + 1 ? 1 : -1;
      pendingCategory =
        activeCategory(position) === category ? null : { name: category, direction, lastY: position.scrollY };
      markCategory(category);
      propertyNav.scrollToCategory(category);
    },

    // kait after() rute /studios/:id: dipanggil setiap render (markup baru menyalakan Semua), jadi listener lama dilepas dulu
    startPropertySpy() {
      if (!propertyNav) {
        return;
      }
      if (stopPropertyListener) {
        stopPropertyListener();
      }
      stopPropertyListener = propertyNav.listenScroll(propertySpy);
      markedCategory = null;
      propertySpy();
    },

    // kait leave() rute /studios/:id
    stopPropertySpy() {
      if (stopPropertyListener) {
        stopPropertyListener();
        stopPropertyListener = null;
      }
      markedCategory = null;
      pendingCategory = null;
    },

    // ambil jam kosong yang belum ada di cache (dulu prefetch() di core.js); render ulang sekali,
    // dan hanya bila halaman masih menampilkan jam kosong
    async prefetchAvailability() {
      const { date, studioIds } = availabilityTargets(store.get());
      const fetched = {};
      for (const studioId of studioIds) {
        const key = studioModel.availabilityKey(studioId, date);
        if (store.get().runtime.availability[key] || key in fetched) {
          continue;
        }
        try {
          fetched[key] = await studioModel.availability(api, studioId, date);
        } catch (error) {
          // jaringan/server bermasalah: kartu memakai perkiraan jam (freeHours) sampai render berikutnya
        }
      }
      if (!Object.keys(fetched).length) {
        return;
      }
      const availability = { ...store.get().runtime.availability, ...fetched };
      const stillShown = AVAILABILITY_ROUTES.includes(store.get().runtime.route.name);
      store.update("runtime", { availability }, { silent: !stillShown });
    },

    // muat ulang data master (admin mungkin mengubah studio/properti/paket); render ulang hanya bila berbeda.
    // true = data berubah
    async refreshMaster() {
      try {
        const master = await masterModel.loadMaster(api);
        if (master.json === store.get().master.json) {
          return false;
        }
        store.update("master", master);
        return true;
      } catch (error) {
        return false;
      }
    },

    // ---------- admin: Daftar Studio (/admin/studios) ----------
    // kait after halaman: daftar studio sekali, lalu sesi bulan yang tampil untuk setiap studio yang terbuka
    // properti (bagian Properti di Detail Studio) dimuat sekali begitu ada studio yang terbuka
    loadStudios() {
      const loading = adminCore.load("studios", () => adminModels().studios.loadStudios(api), []);
      const opened = (adminState().studios || []).filter(studio => adminState().openStudios[studio.id]);
      for (const studio of opened) {
        controller.loadSessions(studio.id);
      }
      if (opened.length) {
        adminCore.load("properties", () => adminModels().properties.loadProperties(api), []);
      }
      return loading;
    },

    // menutup studio yang sedang diubah = Batal (isian dan gambar yang belum disimpan dibuang); juga properti studio itu yang sedang diubah
    toggleStudio({ id }) {
      const open = adminState().openStudios;
      if (open[id] && editsInStudio(id)) {
        adminCore.stopEditing();
      }
      updateAdmin({ openStudios: { ...open, [id]: !open[id] } }, { silent: false });
    },

    // tombol "Tambah studio" (buka/tutup); kartu Berhasil hilang
    openNew() {
      const open = adminState().openStudios;
      updateAdmin({ openStudios: { ...open, new: !open.new }, studioDone: null }, { silent: false });
    },

    cancelNew() {
      setToast({});
      updateAdmin(
        {
          newStudio: null,
          studioSummary: false,
          studioErrors: null,
          images: without(adminState().images, "new"),
          openStudios: { ...adminState().openStudios, new: false },
        },
        { silent: false },
      );
    },

    // unggah gambar (data-change pada input file di dalam form studio). key = "new" atau id studio; values = isian form saat itu,
    // disimpan agar tidak hilang saat halaman dirender ulang. Studio baru: galat isian lama dihapus (dicek ulang di Lihat Ringkasan)
    async uploadImage({ studio: key }, file, values = {}) {
      if (!file) {
        return;
      }
      setToast({});
      const isNew = key === "new";
      if (isNew) {
        updateAdmin({ newStudio: adminModels().studios.studioBody(values) });
      } else {
        updateAdmin({ drafts: { ...adminState().drafts, ["studio-" + key]: values } });
      }
      try {
        const url = await adminModels().uploads.uploadImage(api, await files.readImage(file));
        updateAdmin({ images: { ...adminState().images, [key]: url } });
        if (isNew) {
          updateAdmin({ studioErrors: null });
        }
        setToast({ message: isNew ? "Gambar diunggah." : "Gambar diunggah. Klik Simpan untuk menerapkan." });
      } catch (error) {
        setToast({ error: error.message });
      }
      updateAdmin({}, { silent: false });
    },

    // Lihat Ringkasan: validasi lokal (nama, nama ganda, biaya, gambar wajib); lolos → Ringkasan Studio, gagal → galat isian + fokus ke field pertama
    review(values) {
      const body = adminModels().studios.studioBody(values);
      const errors = adminModels().studios.newStudioErrors(body, adminState().studios, adminState().images.new);
      setToast({});
      updateAdmin(
        { newStudio: body, studioDone: null, studioErrors: errors, studioSummary: !errors },
        { silent: false },
      );
      if (errors) {
        ui.focus(".amain .inv");
      }
    },

    // "Ubah" di Ringkasan Studio: kembali ke form, isian tetap
    backToForm() {
      updateAdmin({ studioSummary: false }, { silent: false });
    },

    // Simpan Studio: hanya dari Ringkasan Studio. Galat isian dari server → kembali ke form (409 nama ganda: daftar dimuat ulang)
    save() {
      const draft = adminState().newStudio;
      if (!adminState().studioSummary || !draft) {
        return Promise.resolve(false);
      }
      return adminCore.run(
        async () => {
          const name = String(draft.name).trim();
          let created;
          try {
            // draf lama (tersimpan sebelum status diturunkan server) bisa masih membawa status: tidak dikirim
            const { status, ...fields } = draft;
            created = await adminModels().studios.createStudio(api, { ...fields, name, img: adminState().images.new });
          } catch (error) {
            const errors = adminModels().studios.serverStudioErrors(error);
            if (!errors) {
              throw error;
            }
            updateAdmin({
              studioErrors: errors,
              studioSummary: false,
              ...(error.status == 409 ? { studios: null } : {}),
            });
            return;
          }
          // studio baru belum punya booking, jadi slotnya kosong: status turunannya Tersedia
          const text = `${name} tersedia dan tampil di daftar studio pelanggan.`;
          updateAdmin({
            images: without(adminState().images, "new"),
            openStudios: { ...adminState().openStudios, new: false, [created.id]: true },
            newStudio: null,
            studioSummary: false,
            studioErrors: null,
            studioDone: { title: "Studio berhasil ditambahkan", text },
            studios: null,
          });
          await reloadMaster();
        },
        "",
        "Hanya admin yang dapat menambahkan studio.",
      );
    },

    // simpan form Detail Studio sebuah studio (satu langkah), lalu kembali hanya-baca; gagal → isian baris itu disimpan sebagai draf, form tetap terbuka
    edit({ id }, values) {
      const key = "studio-" + id;
      return adminCore.run(
        async () => {
          const body = adminModels().studios.studioBody(values, adminState().images[id]);
          body.price = body.price || 0;
          await adminModels().studios.updateStudio(api, id, body);
          updateAdmin({
            images: without(adminState().images, id),
            drafts: without(adminState().drafts, key),
            studios: null,
            properties: null, // nama studio di daftar properti ikut berubah
          });
          adminCore.stopEditing();
          await reloadMaster();
        },
        "Studio disimpan.",
        "Hanya admin yang dapat mengubah studio.",
        { draft: { key, values } },
      );
    },

    // hapus studio: dialog dampak (withConfirm), booking aktif dibatalkan dan di-refund oleh server
    delete({ id }) {
      const studio = (adminState().studios || []).find(entry => entry.id == id);
      if (!studio) {
        return Promise.resolve(false);
      }
      return adminCore.run(async () => {
        const answer = await adminModels().confirmable.withConfirm(
          confirmed => adminModels().studios.deleteStudio(api, id, confirmed),
          {
            ui,
            title: `Hapus ${studio.name}?`,
            okLabel: "Ya, Hapus Studio",
            describeImpact: studioImpactBody,
            known: studio.impact,
          },
        );
        if (!answer) {
          return CANCELLED;
        }
        updateAdmin({
          studios: null,
          properties: null, // properti studio yang dihapus disembunyikan server
          bookings: null,
          transactions: null,
          revenue: null,
          operations: null,
          sessions: {},
          openStudios: without(adminState().openStudios, id),
        });
        await reloadMaster();
        setToast({ message: `Studio "${studio.name}" dihapus.` + adminModels().studios.cancelledSummary(answer) });
      });
    },

    // ---------- admin: panel Detail Sesi ----------
    // sesi bulan yang tampil, sekali per studio|bulan; galat akses lewat AdminController (401 keluar, 403 Akses ditolak)
    async loadSessions(studioId) {
      const sessionModel = adminModels().sessions;
      const key = sessionModel.sessionsKey(adminState(), studioId, today());
      const flag = "s" + key;
      if (adminState().sessions[key] || adminState().loading[flag]) {
        return;
      }
      updateAdmin({ loading: { ...adminState().loading, [flag]: true } });
      let list;
      try {
        list = await sessionModel.loadSessions(api, studioId, sessionModel.shownMonth(adminState(), studioId, today()));
      } catch (error) {
        updateAdmin({ loading: { ...adminState().loading, [flag]: false } });
        if (adminCore.handleAccessError(error)) {
          return;
        }
        setToast({ error: error.message });
        list = [];
      }
      updateAdmin(
        { sessions: { ...adminState().sessions, [key]: list }, loading: { ...adminState().loading, [flag]: false } },
        { silent: false },
      );
    },

    // panah bulan (tanpa batas mundur); hari terpilih ikut pindah bulan; form sesi ditutup
    moveSessionMonth({ studio, step }) {
      const sessionModel = adminModels().sessions;
      const month = sessionModel.shiftMonth(sessionModel.shownMonth(adminState(), studio, today()), step);
      updateAdmin(
        {
          sessionMonths: { ...adminState().sessionMonths, [studio]: month },
          sessionDays: { ...adminState().sessionDays, [studio]: sessionModel.dayForMonth(month, today()) },
          editingSession: null,
          addingSessionFor: null,
          deletingRangeFor: null,
        },
        { silent: false },
      );
    },

    pickSessionDay({ studio, date }) {
      updateAdmin(
        {
          sessionDays: { ...adminState().sessionDays, [studio]: date },
          editingSession: null,
          addingSessionFor: null,
          deletingRangeFor: null,
        },
        { silent: false },
      );
    },

    // chip jam: buka/tutup form ubah sesi itu
    toggleSession({ id }) {
      updateAdmin(
        {
          editingSession: adminState().editingSession == id ? null : Number(id),
          addingSessionFor: null,
          deletingRangeFor: null,
        },
        { silent: false },
      );
    },

    // chip TAMBAH: buka/tutup form tambah sesi studio itu
    toggleAddSession({ studio }) {
      updateAdmin(
        {
          addingSessionFor: adminState().addingSessionFor == studio ? null : Number(studio),
          editingSession: null,
          deletingRangeFor: null,
        },
        { silent: false },
      );
    },

    closeSessionForm() {
      updateAdmin({ editingSession: null, addingSessionFor: null, deletingRangeFor: null }, { silent: false });
    },

    // data-input pada jam Mulai dan Selesai (form tambah, ubah, hapus berulang), tanpa render ulang:
    // Mulai berubah → Selesai digeser dengan lama sesi yang sama (data-span form); Selesai diubah manual → lama sesi baru dicatat
    syncSessionTime(dataset, event) {
      const field = event && event.target;
      const form = field && field.form;
      if (!form || !form.elements.start || !form.elements.end) {
        return;
      }
      const sessionModel = adminModels().sessions;
      const { start, end } = form.elements;
      if (field.name == "end") {
        const span = sessionModel.sessionSpan(start.value, end.value);
        if (span) {
          form.dataset.span = String(span);
        }
        return;
      }
      const next = sessionModel.followEnd(start.value, form.dataset.span);
      if (next) {
        end.value = next;
      }
    },

    // ---------- mode Pilih: hapus beberapa sesi sekaligus ----------
    startSelectSessions({ studio }) {
      updateAdmin(
        {
          selectingSessionsFor: Number(studio),
          selectedSessions: [],
          editingSession: null,
          addingSessionFor: null,
          deletingRangeFor: null,
        },
        { silent: false },
      );
    },

    stopSelectSessions() {
      updateAdmin({ selectingSessionsFor: null, selectedSessions: [] }, { silent: false });
    },

    toggleSelectSession({ id }) {
      const selected = adminState().selectedSessions;
      const number = Number(id);
      updateAdmin(
        {
          selectedSessions: selected.includes(number) ? selected.filter(item => item != number) : [...selected, number],
        },
        { silent: false },
      );
    },

    // semua sesi hari yang tampil (kecuali yang sedang berlangsung); bila semuanya sudah terpilih → dilepas
    selectDaySessions({ studio }) {
      const sessionModel = adminModels().sessions;
      const list = adminState().sessions[sessionModel.sessionsKey(adminState(), studio, today())] || [];
      const day = sessionModel.shownDay(adminState(), studio, today());
      const ids = list
        .filter(session => session.date == day && !(session.booking && session.booking.status == "Sesi Berjalan"))
        .map(session => session.id);
      const selected = adminState().selectedSessions;
      const allOn = ids.length > 0 && ids.every(id => selected.includes(id));
      updateAdmin(
        {
          selectedSessions: allOn
            ? selected.filter(id => !ids.includes(id))
            : [...selected, ...ids.filter(id => !selected.includes(id))],
        },
        { silent: false },
      );
    },

    // dialog selalu memakai dampak dari server (jumlah sesi, tanggal, booking aktif); berhasil → mode Pilih ditutup
    deleteSelectedSessions({ studio }) {
      const ids = adminState().selectedSessions;
      if (!ids.length) {
        return Promise.resolve(false);
      }
      return adminCore.run(async () => {
        const answer = await bulkDelete(studio, { ids }, `Hapus ${ids.length} sesi terpilih?`);
        if (!answer) {
          return CANCELLED;
        }
        updateAdmin({ selectingSessionsFor: null, selectedSessions: [], editingSession: null });
        await refreshSessions(studio);
        setToast({ message: bulkSummary(answer) });
      });
    },

    // ---------- Hapus berulang ----------
    // tombol di kepala daftar (buka/tutup) atau di form ubah sesi (data-id: isian awal = sesi itu). Isian awal: tanggal yang tampil,
    // jam sesi pertama yang belum lewat pada hari itu (atau 09:00 - 09:50), berulang 1
    openRangeDelete({ studio, id }) {
      const key = "session-del-" + studio;
      if (!id && adminState().deletingRangeFor == studio) {
        updateAdmin({ deletingRangeFor: null, drafts: without(adminState().drafts, key) }, { silent: false });
        return;
      }
      const sessionModel = adminModels().sessions;
      const day = sessionModel.shownDay(adminState(), studio, today());
      const list = adminState().sessions[sessionModel.sessionsKey(adminState(), studio, today())] || [];
      const source =
        (id && findSession(studio, id)) || list.find(session => session.date == day && !session.past) || {};
      updateAdmin(
        {
          deletingRangeFor: Number(studio),
          editingSession: null,
          addingSessionFor: null,
          drafts: {
            ...adminState().drafts,
            [key]: {
              date: source.date || day,
              start: source.start || "09:00",
              end: source.end || "09:50",
              repeat: "1",
            },
          },
        },
        { silent: false },
      );
    },

    deleteSessionRange({ studio }, values) {
      const key = "session-del-" + studio;
      return adminCore.run(
        async () => {
          const answer = await bulkDelete(
            studio,
            adminModels().sessions.rangeDeleteBody(values),
            `Hapus sesi ${values.start} - ${values.end}?`,
          );
          if (!answer) {
            updateAdmin({ drafts: { ...adminState().drafts, [key]: values } });
            return CANCELLED;
          }
          updateAdmin({ deletingRangeFor: null, drafts: without(adminState().drafts, key) });
          await refreshSessions(studio);
          setToast({ message: bulkSummary(answer) });
        },
        "",
        undefined,
        { draft: { key, values } },
      );
    },

    // tambah sesi (berulang n hari; tanggal yang bertabrakan dilewati server). Galat (mis. bertabrakan) → toast, form tetap dengan isiannya
    addSession({ studio }, values) {
      const key = "session-new-" + studio;
      return adminCore.run(
        async () => {
          const answer = await adminModels().sessions.addSessions(api, studio, adminModels().sessions.addBody(values));
          updateAdmin({
            addingSessionFor: null,
            drafts: without(adminState().drafts, key),
            sessionDays: { ...adminState().sessionDays, [studio]: values.date },
            sessionMonths: { ...adminState().sessionMonths, [studio]: values.date.slice(0, 7) },
          });
          await refreshSessions(studio);
          let message =
            answer.created.length > 1
              ? `${answer.created.length} sesi berhasil ditambahkan.`
              : "Sesi berhasil ditambahkan.";
          if (answer.skipped.length) {
            message += ` ${answer.skipped.length} tanggal dilewati karena bertabrakan: ${answer.skipped.join(", ")}.`;
          }
          setToast({ message });
        },
        "",
        undefined,
        { draft: { key, values } },
      );
    },

    // ubah jam sesi: tanpa dialog awal (server memvalidasi jam dulu); dialog hanya bila server meminta konfirmasi. Dibatalkan → isian tetap
    saveSession({ studio, id }, values) {
      const session = findSession(studio, id);
      if (!session) {
        return Promise.resolve(false);
      }
      const key = "session-" + id;
      return adminCore.run(
        async () => {
          const answer = await adminModels().confirmable.withConfirm(
            confirmed =>
              adminModels().sessions.updateSession(api, id, adminModels().sessions.changeBody(values), confirmed),
            {
              ui,
              title: `Ubah sesi ${session.start} - ${session.end}?`,
              okLabel: "Ya, Ubah Sesi",
              describeImpact: sessionChangeBody,
              known: session.impact,
              askFirst: false,
            },
          );
          if (!answer) {
            updateAdmin({ drafts: { ...adminState().drafts, [key]: values } });
            return CANCELLED;
          }
          updateAdmin({
            editingSession: null,
            drafts: without(adminState().drafts, key),
            sessionDays: { ...adminState().sessionDays, [studio]: answer.date },
            sessionMonths: { ...adminState().sessionMonths, [studio]: answer.date.slice(0, 7) },
          });
          await refreshSessions(studio);
          setToast({
            message:
              "Sesi berhasil diperbarui." +
              (answer.notified
                ? ` Pelanggan dari ${answer.notified} booking terdampak sudah diberi tahu lewat email.`
                : ""),
          });
        },
        "",
        undefined,
        { draft: { key, values } },
      );
    },

    deleteSession({ studio, id }) {
      const session = findSession(studio, id);
      if (!session) {
        return Promise.resolve(false);
      }
      return adminCore.run(async () => {
        const answer = await adminModels().confirmable.withConfirm(
          confirmed => adminModels().sessions.deleteSession(api, id, confirmed),
          {
            ui,
            title: `Hapus sesi ${session.date} ${session.start} - ${session.end}?`,
            okLabel: "Ya, Hapus Sesi",
            describeImpact: sessionImpactBody,
            known: session.impact,
          },
        );
        if (!answer) {
          return CANCELLED;
        }
        updateAdmin({ editingSession: null });
        await refreshSessions(studio);
        setToast({ message: "Sesi dihapus." + adminModels().studios.cancelledSummary(answer) });
      });
    },
  };
  return controller;
}
