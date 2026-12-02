// AdminController: inti panel admin (dulu aLoad, aDo, aAuthErr, aDenied, aModal di admin.js) dan halaman admin umum.
// - load(key, request, fallback): muat sekali ke slice admin (penanda loading), galat lewat handleError
// - run(action, okMessage, what, { draft }): aksi admin dengan toast hasil; galat lewat handleError, isian form yang gagal disimpan sebagai draf
// - handleError: 401 → keluar; 403 "Hanya admin" → dialog Akses ditolak; 403 "Ganti password" → Akun Admin; selain itu toast galat
// logout = AuthController.logout (main.js). Studio + Detail Sesi = StudioController, Booking = AdminBookingController (memakai inti ini);
// Properti dan Pose di sini (fase 8b). files.readImage(file) → data URL yang sudah diperkecil (components/imageFile.js)
// - startEdit / cancelEdit / stopEditing: data admin tampil hanya-baca dulu; Ubah membuka form satu record (admin.editing), Simpan hanya di form itu
//   (dev/admin-edit-mode-plan.md). Membuka record lain menutup yang pertama dan membuang isian serta gambar yang belum disimpan.
import {
  DEFAULT_DENIED,
  accessDeniedModal,
  confirmModal,
  deleteCustomerBody,
  deleteOperationBody,
  deletePackageBody,
  deletePoseBody,
  deletePropertyBody,
} from "../views/admin/dialogs.js";

// nilai kembali aksi run() yang dibatalkan admin di dialog konfirmasi: tidak ada yang berubah, jadi halaman tidak dirender ulang
// (fokus kembali ke tombol yang membuka dialog) dan toast tidak diubah
export const CANCELLED = Symbol("dibatalkan");

// isi awal slice admin (dulu objek AD dan adminReset)
export function createAdminState() {
  return {
    me: null,
    loading: {},
    drafts: {},
    // record yang sedang diubah, kunci sama dengan kunci draf: "property-4", "property-new", "pose-<id|new>", "package-<id|new>",
    // "discount", "studio-3", "booking-12", "operation" (Tambah item, atau Ubah item bila editingOperation terisi); null = semua hanya-baca
    editing: null,
    query: "",
    revenue: null,
    operations: null,
    operationsPeriod: "month",
    editingOperation: null,
    customers: null,
    customerDetail: null,
    transactions: null,
    packages: null,
    discount: null,
    // Studio + Detail Sesi (StudioController): daftar, accordion terbuka (id / "new"), gambar yang baru diunggah (id / "new" / "property-<id>"),
    // isian Tambah Studio, langkah Ringkasan, galat isian, kartu Berhasil; sesi per "<studio>|<bulan>", bulan dan hari per studio, form sesi terbuka
    studios: null,
    openStudios: {},
    images: {},
    newStudio: null,
    studioSummary: false,
    studioErrors: null,
    studioDone: null,
    sessions: {},
    sessionMonths: {},
    sessionDays: {},
    editingSession: null,
    addingSessionFor: null,
    // mode Pilih (hapus beberapa sesi): studio yang sedang memilih + id sesi terpilih (boleh lintas tanggal); form Hapus berulang terbuka
    selectingSessionsFor: null,
    selectedSessions: [],
    deletingRangeFor: null,
    // Booking (AdminBookingController): daftar, saringan status, panel detail
    bookings: null,
    bookingFilter: "",
    bookingDetail: null,
    // Properti (Figma "Admin - Properti"): saringan studio ("" = semua), tab kategori (null = tab pertama yang berisi), galat Simpan di panel
    // ({ key, message }); daftar studio untuk pilihan Studio memakai admin.studios
    properties: null,
    propertyStudio: "",
    propertyTab: null,
    propertyError: null,
    // Pose (tampilan seperti Properti, dev/pose-detail-plan.md): daftar, tab rentang jumlah orang (id people_range; null = tab pertama yang berisi)
    poses: null,
    poseTab: null,
  };
}

export function createAdminController({ api, store, ui, router, models, logout, files = null }) {
  const state = () => store.get();
  const admin = () => state().admin;
  const pages = models.admin;
  // dialog Akses ditolak yang sedang terbuka (handleError, load dan run menunggunya selesai)
  let denial = Promise.resolve();

  function setToast(toast, { silent = true } = {}) {
    store.update("runtime", { toast: { message: "", error: "", ...toast } }, { silent });
  }

  // drafts tanpa satu form (setelah berhasil disimpan atau form dibuka ulang)
  function withoutDraft(key) {
    const { [key]: dropped, ...rest } = admin().drafts;
    return rest;
  }

  // gambar unggahan milik record yang diubah: studio memakai id saja (admin.images[3]), properti dan pose memakai kunci draf
  const imageKeyFor = key => (key.startsWith("studio-") ? key.slice("studio-".length) : key);

  // patch yang menutup form yang terbuka: isian dan gambar yang belum disimpan dibuang
  function closedEditPatch() {
    const key = admin().editing;
    if (!key) {
      return { editing: null, editingOperation: null, propertyError: null };
    }
    const { [imageKeyFor(key)]: droppedImage, ...images } = admin().images;
    return { editing: null, editingOperation: null, propertyError: null, drafts: withoutDraft(key), images };
  }

  function setLoading(key, flag) {
    store.update("admin", { loading: { ...admin().loading, [key]: flag } }, { silent: true });
  }

  const controller = {
    // galat akses (dulu aAuthErr + alur "Ganti password"): true bila sudah ditangani
    handleAccessError(error, what) {
      if (error.status == 401) {
        logout();
        return true;
      }
      if (error.status == 403 && /Hanya admin/.test(error.message)) {
        denial = controller.showAccessDenied(what);
        return true;
      }
      if (error.status == 403 && /Ganti password/.test(error.message)) {
        const me = admin().me;
        if (me) {
          store.update("admin", { me: { ...me, must_change: true } }, { silent: true });
        }
        router.navigate("/admin/account");
        return true;
      }
      return false;
    },

    // galat lain = toast galat, login tetap
    async handleError(error, what) {
      if (controller.handleAccessError(error, what)) {
        return denial;
      }
      setToast({ error: error.message }, { silent: false });
    },

    // dialog Akses ditolak: keluar dulu (data admin tidak tertinggal di balik dialog); Escape / klik di luar → form masuk
    async showAccessDenied(what = DEFAULT_DENIED) {
      if (state().runtime.accessDeniedOpen) {
        return;
      }
      store.update("runtime", { accessDeniedOpen: true }, { silent: true });
      logout();
      const answer = await ui.modal(accessDeniedModal(what));
      store.update("runtime", { accessDeniedOpen: false }, { silent: true });
      if (answer !== "home") {
        router.navigate("/login");
      }
    },

    // konfirmasi "Konfirmasi Hapus …": true hanya bila tombol aksi ditekan
    async confirm({ title, body, okLabel }) {
      return (await ui.modal(confirmModal({ title, body, okLabel }))) === true;
    },

    async load(key, request, fallback) {
      if (admin()[key] || admin().loading[key]) {
        return;
      }
      setLoading(key, true);
      let value;
      try {
        value = await request();
      } catch (error) {
        setLoading(key, false);
        if (controller.handleAccessError(error)) {
          return denial;
        }
        setToast({ error: error.message });
        value = fallback;
      }
      store.update("admin", { [key]: value, loading: { ...admin().loading, [key]: false } });
    },

    // aksi: toast lama dihapus; okMessage menggantikan toast yang diisi aksi sendiri. true = berhasil
    async run(action, okMessage = "", what, { draft } = {}) {
      const previousToast = state().runtime.toast;
      setToast({});
      store.update("admin", { studioDone: null }, { silent: true });
      try {
        if ((await action()) === CANCELLED) {
          setToast(previousToast);
          return false;
        }
      } catch (error) {
        if (controller.handleAccessError(error, what)) {
          await denial;
          return false;
        }
        if (draft) {
          store.update("admin", { drafts: { ...admin().drafts, [draft.key]: draft.values } }, { silent: true });
        }
        setToast({ error: error.message }, { silent: false });
        return false;
      }
      const toast = state().runtime.toast;
      setToast(okMessage ? { message: okMessage } : toast, { silent: false });
      return true;
    },

    // ---------- mode ubah (semua halaman admin) ----------
    // tombol Ubah / + Tambah … (data-key = kunci draf record itu): form lain yang terbuka ditutup tanpa bertanya
    startEdit({ key }) {
      store.update("admin", { ...closedEditPatch(), editing: key });
      focusEditForm();
    },

    // tombol Batal: kembali hanya-baca, isian dan gambar yang belum disimpan dibuang
    cancelEdit() {
      store.update("admin", closedEditPatch());
    },

    // setelah Simpan berhasil, saat panel ditutup dan saat halaman ditinggalkan (kait leave di main.js); tidak me-render ulang
    stopEditing() {
      if (admin().editing || admin().editingOperation) {
        store.update("admin", closedEditPatch(), { silent: true });
      }
    },

    // kotak cari di header admin (data-change="admin:search")
    setSearch(query) {
      store.update("admin", { query });
    },

    // ---------- Dashboard (/admin) ----------
    loadDashboard() {
      return Promise.all([
        controller.load("revenue", () => pages.dashboard.loadRevenue(api), {}),
        controller.load("operations", () => pages.dashboard.loadOperations(api, admin().operationsPeriod), {
          period: "",
          items: [],
        }),
      ]);
    },

    // periode rekap: rekap dikosongkan lalu dimuat ulang oleh kait after halaman
    setOperationsPeriod(period) {
      store.update("admin", { operationsPeriod: period, operations: null });
    },

    editOperation({ id }) {
      const item = admin().operations.items.find(entry => entry.id == id);
      const patch = closedEditPatch();
      const { operation: droppedDraft, ...drafts } = patch.drafts || admin().drafts;
      store.update("admin", { ...patch, drafts, editing: "operation", editingOperation: item });
      ui.scrollToEnd();
      focusEditForm();
    },

    cancelOperationEdit() {
      controller.cancelEdit();
    },

    // values = isian form Tambah/Ubah item (data-submit, formValues)
    saveOperation(values) {
      const editing = admin().editingOperation;
      return controller.run(
        async () => {
          await pages.dashboard.saveOperation(api, editing && editing.id, pages.dashboard.operationBody(values));
          store.update(
            "admin",
            { editing: null, editingOperation: null, operations: null, drafts: withoutDraft("operation") },
            { silent: true },
          );
        },
        "Rekap operasional disimpan.",
        undefined,
        { draft: { key: "operation", values } },
      );
    },

    async deleteOperation({ id }) {
      if (
        !(await controller.confirm({
          title: "Konfirmasi Hapus Item Rekap",
          body: deleteOperationBody(),
          okLabel: "Ya, Hapus Item",
        }))
      ) {
        return;
      }
      await controller.run(async () => {
        await pages.dashboard.deleteOperation(api, id);
        store.update(
          "admin",
          { operations: null, ...(admin().editingOperation ? closedEditPatch() : {}) },
          { silent: true },
        );
      }, "Item dihapus.");
    },

    // ---------- Pengguna (/admin/users) ----------
    loadUsers() {
      return controller.load("customers", () => pages.users.loadCustomers(api), []);
    },

    // klik baris pelanggan: panel Detail Pengguna dari baris daftar (tanpa permintaan); klik baris yang terbuka = tutup.
    // Form Ubah yang terbuka ditutup (isiannya dibuang); layar sempit: panel di bawah tabel, jadi digulir ke sana
    openCustomer({ id }) {
      if (admin().customerDetail && admin().customerDetail.id == id) {
        controller.closeCustomer();
        return;
      }
      const customer = (admin().customers || []).find(user => user.id == id);
      if (!customer) {
        return;
      }
      store.update("admin", { ...closedEditPatch(), customerDetail: customer });
      if (ui.revealDetailPanel) {
        ui.revealDetailPanel();
      }
    },

    closeCustomer() {
      store.update("admin", { ...closedEditPatch(), customerDetail: null });
    },

    // halaman Pengguna ditinggalkan (kait leave di main.js): panel dan form ditutup, tanpa render
    leaveUsers() {
      store.update("admin", { ...closedEditPatch(), customerDetail: null }, { silent: true });
    },

    // values = { name, phone } dari form Ubah Pengguna. Berhasil → baris daftar dan panel diperbarui di tempat (tanpa memuat ulang),
    // form ditutup. Galat (400 isian, 409 telepon ganda) → isian tetap sebagai draf, form tetap terbuka
    async saveCustomer({ id }, values) {
      const detail = admin().customerDetail;
      if (!detail || detail.id != id) {
        return false;
      }
      const key = "customer-" + detail.id;
      const body = pages.users.customerBody(detail, values);
      if (!Object.keys(body).length) {
        setToast({ error: "Tidak ada perubahan." }, { silent: false });
        return false;
      }
      return controller.run(
        async () => {
          const answer = await pages.users.updateCustomer(api, detail.id, body);
          const changed = { name: answer.name, phone: answer.phone };
          const customers = (admin().customers || []).map(user =>
            user.id == detail.id ? { ...user, ...changed } : user,
          );
          store.update(
            "admin",
            { customers, customerDetail: { ...detail, ...changed }, editing: null, drafts: withoutDraft(key) },
            { silent: true },
          );
        },
        "Data pengguna disimpan.",
        undefined,
        { draft: { key, values } },
      );
    },

    // Lihat booking: tab Booking dengan kotak cari = email pelanggan (admin.query dipakai semua halaman admin), semua status, dimuat ulang
    customerBookings({ email }) {
      store.update("admin", { query: email, bookingFilter: "", bookings: null, bookingDetail: null }, { silent: true });
      router.navigate("/admin/bookings");
    },

    // hapus akun beserta seluruh booking, pembayaran dan fotonya; data turunan (ringkasan, studio, booking, transaksi) dimuat ulang
    deleteCustomer({ id, name }) {
      return controller.run(async () => {
        const answer = await pages.confirmable.withConfirm(
          confirmed => pages.users.deleteCustomer(api, id, confirmed),
          {
            ui,
            title: "Konfirmasi Hapus Akun",
            okLabel: "Ya, Hapus Akun",
            describeImpact: () => deleteCustomerBody(name),
            known: null,
          },
        );
        if (!answer) {
          return CANCELLED;
        }
        store.update(
          "admin",
          {
            customers: null,
            customerDetail: null,
            revenue: null,
            operations: null,
            studios: null,
            bookings: null,
            transactions: null,
            sessions: {},
          },
          { silent: true },
        );
        setToast({ message: `Akun dihapus (${answer.photos_deleted} foto ikut terhapus).` });
      });
    },

    // ---------- Transaksi (/admin/transactions) ----------
    loadTransactions() {
      return controller.load("transactions", () => pages.transactions.loadTransactions(api), {
        rows: [],
        paid: 0,
        refunded: 0,
      });
    },

    // ---------- Paket & Diskon (/admin/packages) ----------
    loadPackagesPage() {
      return Promise.all([
        controller.load("packages", () => pages.packages.loadPackages(api), []),
        controller.load("discount", () => pages.packages.loadDiscount(api), { pct: 0, label: "" }),
      ]);
    },

    // values = isian baris paket (form package-form-<id>)
    savePackage({ id }, values) {
      return savePackageForm(
        "package-" + id,
        values,
        () => pages.packages.savePackage(api, id, pages.packages.packageBody(values)),
        "Paket disimpan. Harga baru berlaku untuk booking berikutnya.",
      );
    },

    addPackage(values) {
      return savePackageForm(
        "package-new",
        values,
        () => pages.packages.addPackage(api, pages.packages.packageBody(values)),
        "Paket baru ditambahkan.",
      );
    },

    activatePackage({ id }) {
      return controller.run(async () => {
        await pages.packages.activatePackage(api, id);
        store.update("admin", { packages: null }, { silent: true });
      }, "Paket diaktifkan.");
    },

    async deletePackage({ id }) {
      if (
        !(await controller.confirm({
          title: "Konfirmasi Hapus Paket",
          body: deletePackageBody(),
          okLabel: "Ya, Hapus Paket",
        }))
      ) {
        return;
      }
      await controller.run(async () => {
        const answer = await pages.packages.deletePackage(api, id);
        store.update("admin", { packages: null }, { silent: true });
        setToast({
          message: answer.deactivated
            ? "Paket pernah dibeli, jadi dinonaktifkan (riwayat tetap utuh)."
            : "Paket dihapus.",
        });
      });
    },

    saveDiscount(values) {
      return controller.run(
        async () => {
          await pages.packages.saveDiscount(api, pages.packages.discountBody(values));
          store.update("admin", { discount: null, drafts: withoutDraft("discount"), editing: null }, { silent: true });
        },
        "Diskon utama disimpan.",
        undefined,
        { draft: { key: "discount", values } },
      );
    },

    // ---------- Properti (/admin/props, Figma "Admin - Properti") ----------
    // daftar studio (yang belum dihapus) dimuat juga: pilihan Studio di panel dan saringan studio
    loadProperties() {
      return Promise.all([
        controller.load("properties", () => pages.properties.loadProperties(api), []),
        controller.load("studios", () => pages.studios.loadStudios(api), []),
      ]);
    },

    // klik kartu: panel kanan menampilkan properti itu; isian/gambar kartu lain yang belum disimpan dibuang
    openProperty({ id }) {
      store.update("admin", { ...closedEditPatch(), editing: "property-" + id });
    },

    // tab kategori / saringan studio: panel kembali ke kartu pertama (decision 18), isian yang belum disimpan dibuang
    setPropertyTab({ tab }) {
      store.update("admin", { ...closedEditPatch(), propertyTab: tab });
    },

    setPropertyStudio(dataset, event) {
      store.update("admin", { ...closedEditPatch(), propertyStudio: event.target.value });
    },

    // values = isian panel (form property-form-<id>); gambar baru dari admin.images["property-<id>"]
    saveProperty({ id }, values) {
      return savePropertyForm(id, values);
    },

    // dataset.key = kunci form properti baru: "new" (halaman Properti) atau "new@<studio>" (bagian Properti di Detail Studio)
    addProperty(values, { key = "new" } = {}) {
      return savePropertyForm(null, values, key);
    },

    // foto baris properti (data-change pada input file berform=): isian baris saat itu disimpan sebagai draf agar tidak hilang saat dirender ulang
    // kartu yang fotonya diunggah menjadi kartu yang diubah, jadi gambar kartu lain yang belum disimpan dibuang
    uploadPropertyImage({ key }, file, values = {}) {
      if (file && admin().editing != "property-" + key) {
        store.update("admin", { ...closedEditPatch(), editing: "property-" + key }, { silent: true });
      }
      return uploadRowImage("property-" + key, file, values);
    },

    async deleteProperty({ id }) {
      if (
        !(await controller.confirm({
          title: "Konfirmasi Hapus Properti",
          body: deletePropertyBody(),
          okLabel: "Ya, Hapus Properti",
        }))
      ) {
        return;
      }
      await controller.run(async () => {
        await pages.properties.deleteProperty(api, id);
        if (admin().editing == "property-" + id) {
          store.update("admin", closedEditPatch(), { silent: true });
        }
        await reloadProperties();
      }, "Properti dihapus.");
    },

    // ---------- Pose (/admin/poses) ----------
    loadPoses() {
      return controller.load("poses", () => pages.poses.loadPoses(api), []);
    },

    // klik kartu: panel kanan menampilkan pose itu; isian/foto kartu lain yang belum disimpan dibuang
    openPose({ id }) {
      store.update("admin", { ...closedEditPatch(), editing: "pose-" + id });
    },

    // tab rentang jumlah orang: panel kembali ke kartu pertama tab itu, isian yang belum disimpan dibuang
    setPoseTab({ tab }) {
      store.update("admin", { ...closedEditPatch(), poseTab: tab });
    },

    savePose({ id }, values) {
      return savePoseForm(id, values);
    },

    // foto pose di panel (sama seperti properti): gambar baru di admin.images["pose-<id|new>"], diterapkan saat Simpan / Tambah;
    // kartu yang fotonya diunggah menjadi kartu yang dibuka, jadi foto kartu lain yang belum disimpan dibuang
    uploadPoseImage({ key }, file, values = {}) {
      if (file && admin().editing != "pose-" + key) {
        store.update("admin", { ...closedEditPatch(), editing: "pose-" + key }, { silent: true });
      }
      return uploadRowImage("pose-" + key, file, values);
    },

    addPose(values) {
      return savePoseForm(null, values);
    },

    async deletePose({ id }) {
      if (
        !(await controller.confirm({
          title: "Konfirmasi Hapus Pose",
          body: deletePoseBody(),
          okLabel: "Ya, Hapus Pose",
        }))
      ) {
        return;
      }
      await controller.run(async () => {
        await pages.poses.deletePose(api, id);
        if (admin().editing == "pose-" + id) {
          store.update("admin", closedEditPatch(), { silent: true });
        }
        await reloadPoses();
      }, "Pose dihapus.");
    },

    // ---------- Akun Admin (/admin/account) ----------
    // values = { username, current_password, new_password, new_password_repeat }; setelah galat hanya username yang tetap
    async saveAccount(values) {
      const draft = { key: "account", values: { username: values.username } };
      const fail = error => {
        store.update("admin", { drafts: { ...admin().drafts, account: draft.values } }, { silent: true });
        setToast({ error }, { silent: false });
      };
      if (values.new_password !== values.new_password_repeat) {
        return fail("Pengulangan password baru tidak sama.");
      }
      if (admin().me && admin().me.must_change && !values.new_password) {
        return fail("Password baru wajib diisi.");
      }
      await controller.run(
        async () => {
          const answer = await pages.account.saveAccount(api, values);
          api.token = answer.token;
          store.update(
            "admin",
            { me: { username: answer.username, must_change: false }, drafts: withoutDraft("account") },
            { silent: true },
          );
        },
        "Akun admin diperbarui.",
        undefined,
        { draft },
      );
    },
  };

  // fokus ke isian pertama form yang baru dibuka (view menandainya dengan data-edit-focus), agar fokus tidak hilang saat tombol Ubah diganti form
  function focusEditForm() {
    if (ui.focus) {
      ui.focus("[data-edit-focus]");
    }
  }

  // unggah foto satu baris tabel admin (properti, pose); key = "property-<id|new>" / "pose-<id|new>"
  async function uploadRowImage(key, file, values) {
    if (!file) {
      return;
    }
    setToast({});
    store.update("admin", { drafts: { ...admin().drafts, [key]: values } }, { silent: true });
    try {
      const url = await pages.uploads.uploadImage(api, await files.readImage(file));
      store.update("admin", { images: { ...admin().images, [key]: url } }, { silent: true });
      setToast({ message: "Gambar diunggah. Klik Simpan untuk menerapkan." });
    } catch (error) {
      setToast({ error: error.message });
    }
    store.update("admin", {});
  }

  // daftar pose dimuat ulang, pose di data master (layar Sesi Foto) juga
  async function reloadPoses() {
    store.update("admin", { poses: null }, { silent: true });
    store.update("master", await models.master.loadMaster(api), { silent: true });
  }

  // daftar properti dimuat ulang, properti di data master (halaman studio pelanggan) juga
  async function reloadProperties() {
    store.update("admin", { properties: null }, { silent: true });
    store.update("master", await models.master.loadMaster(api), { silent: true });
  }

  // simpan properti dari panel (id null = baru). Berhasil → panel tetap di properti itu (properti baru menjadi kartu terbuka, decision 17):
  // tab mengikuti kategorinya, saringan studio pindah ke studionya bila saringan menyembunyikannya.
  // Galat (mis. 400 "Studio wajib dipilih", 409 nama ganda di studio itu) → isian jadi draf, pesan tampil di panel (admin.propertyError), bukan toast
  async function savePropertyForm(id, values, newKey = "new") {
    const key = "property-" + (id || newKey);
    const saved = await controller.run(
      async () => {
        const answer = await pages.properties.saveProperty(
          api,
          id,
          pages.properties.propertyBody(values, admin().images[key]),
        );
        const { [key]: droppedImage, ...images } = admin().images;
        const filter = admin().propertyStudio;
        store.update(
          "admin",
          {
            images,
            drafts: withoutDraft(key),
            editing: "property-" + (id || answer.id),
            propertyError: null,
            propertyTab: values.category || admin().propertyTab,
            propertyStudio:
              filter && values.studio_id && filter != values.studio_id ? String(values.studio_id) : filter,
          },
          { silent: true },
        );
        await reloadProperties();
      },
      "Properti disimpan.",
      undefined,
      { draft: { key, values } },
    );
    const message = state().runtime.toast.error;
    if (!saved && message) {
      setToast({});
      store.update("admin", { editing: key, propertyError: { key, message } });
    }
    return saved;
  }

  // simpan pose dari panel (id null = baru). Berhasil → panel tetap di pose itu (pose baru menjadi kartu terbuka), tab mengikuti jumlah orangnya.
  // Galat → isian panel disimpan sebagai draf dan panel tetap di pose itu, foto yang diunggah tetap di admin.images
  function savePoseForm(id, values) {
    const key = "pose-" + (id || "new");
    return controller.run(
      async () => {
        const answer = await pages.poses.savePose(api, id, pages.poses.poseBody(values, admin().images[key]));
        const { [key]: droppedImage, ...images } = admin().images;
        store.update(
          "admin",
          {
            images,
            drafts: withoutDraft(key),
            editing: "pose-" + (id || answer.id),
            poseTab: Number(values.people_range_id) || admin().poseTab,
          },
          { silent: true },
        );
        await reloadPoses();
      },
      "Pose disimpan.",
      undefined,
      { draft: { key, values } },
    );
  }

  // simpan satu baris paket: daftar dimuat ulang; galat → isian baris itu disimpan sebagai draf
  function savePackageForm(key, values, request, okMessage) {
    return controller.run(
      async () => {
        await request();
        store.update("admin", { packages: null, drafts: withoutDraft(key), editing: null }, { silent: true });
      },
      okMessage,
      undefined,
      { draft: { key, values } },
    );
  }
  return controller;
}
