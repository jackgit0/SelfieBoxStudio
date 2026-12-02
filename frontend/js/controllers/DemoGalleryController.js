// DemoGalleryController: Galeri Demo (/admin/demo-gallery), foto Mode Demo Session Assistant di akun admin yang masuk.
// Perilakunya sama dengan GalleryController (Galeri customer): pilih demo, klik foto = pilih untuk dicetak (kuota demo), ⭐ favorit,
// hapus satu foto, Mode Hapus (foto favorit dilewati), Konfirmasi Pilihan, Unduh Foto Terpilih. Data di admin.demoGallery diubah di tempat.
// Adaptor dari main.js: admin = inti AdminController (load, handleAccessError), files = { download(url, nama) },
// photoUrl(id, download) = api.demoPhotoUrl.
import { deleteFailedModal, deletePhotoModal, deleteSelectedModal } from "../views/session/gallery.js";

export function createDemoGalleryController({ api, store, ui, models, admin: adminCore, files, photoUrl }) {
  const demo = models.admin.demoGallery;
  const state = () => store.get();
  const admin = () => state().admin;
  const render = () => store.update("runtime", {});

  function setToast(toast, options) {
    store.update("runtime", { toast: { message: "", error: "", ...toast } }, options);
  }

  function failWith(error) {
    if (adminCore.handleAccessError(error)) {
      return;
    }
    setToast({ error: error.message });
  }

  const currentRun = () => demo.runOf(admin().demoGallery, admin().demoRun);
  const photoOf = photoId => currentRun().photos.find(item => item.id == photoId);

  function load() {
    return adminCore.load("demoGallery", () => demo.loadDemoGallery(api), { quota: 10, runs: [] });
  }

  // muat ulang setelah hapus massal (seperti refreshData di Galeri customer)
  function reload() {
    store.update("admin", { demoGallery: null }, { silent: true });
    return load();
  }

  // Mode Hapus: tandai / lepas foto; foto favorit tidak bisa dihapus massal
  function toggleForDelete(photoId) {
    const item = photoOf(photoId);
    if (item.fav) {
      return setToast({
        message: "Foto favorit tidak dapat dihapus massal. Hilangkan bintangnya dulu bila ingin menghapusnya.",
      });
    }
    const selection = admin().demoDeleteSelection;
    if (selection.has(item.id)) {
      selection.delete(item.id);
    } else {
      selection.add(item.id);
    }
    setToast({ message: "", error: state().runtime.toast.error });
  }

  return {
    // kait after() rute: muat sekali
    load,

    // kait leave() rute: foto baru dari tablet terlihat saat Galeri Demo dibuka lagi
    leave() {
      store.update(
        "admin",
        { demoGallery: null, demoRun: null, demoDeleteMode: false, demoDeleteSelection: new Set() },
        { silent: true },
      );
    },

    // data-change pada pilihan demo
    showRun(dataset, event) {
      store.update("admin", { demoRun: event.target.value, demoDeleteSelection: new Set() });
    },

    // klik foto: pilih untuk dicetak (konfirmasi pilihan batal), atau tandai untuk dihapus di Mode Hapus
    select({ photo: photoId }) {
      if (admin().demoDeleteMode) {
        return toggleForDelete(photoId);
      }
      const item = photoOf(photoId);
      item.sel = !item.sel;
      currentRun().confirmed = false;
      render();
      demo.setSelected(api, item.id, item.sel).catch(failWith);
    },

    toggleFavourite({ photo: photoId }) {
      const item = photoOf(photoId);
      item.fav = !item.fav;
      if (item.fav) {
        admin().demoDeleteSelection.delete(item.id);
      }
      render();
      demo.setFavourite(api, item.id, item.fav).catch(failWith);
    },

    async deletePhoto({ photo: photoId }) {
      if ((await ui.modal(deletePhotoModal())) !== true) {
        return;
      }
      const run = currentRun();
      const item = photoOf(photoId);
      try {
        await demo.deleteDemoPhoto(api, item.id);
      } catch (error) {
        if (!adminCore.handleAccessError(error)) {
          await ui.modal(deleteFailedModal(error.message));
        }
        return;
      }
      run.photos = run.photos.filter(other => other.id != item.id);
      if (item.sel) {
        run.confirmed = false;
      }
      setToast({ message: "Foto dihapus." });
    },

    toggleDeleteMode() {
      store.update(
        "admin",
        { demoDeleteMode: !admin().demoDeleteMode, demoDeleteSelection: new Set() },
        { silent: true },
      );
      setToast({});
    },

    selectAllNonFavourite() {
      currentRun().photos.forEach(item => {
        if (!item.fav) {
          admin().demoDeleteSelection.add(item.id);
        }
      });
      render();
    },

    async deleteSelected() {
      const selection = admin().demoDeleteSelection;
      if (!selection.size || (await ui.modal(deleteSelectedModal(selection.size))) !== true) {
        return;
      }
      setToast({}, { silent: true });
      try {
        const answer = await demo.removeMany(api, [...selection]);
        store.update("admin", { demoDeleteMode: false, demoDeleteSelection: new Set() }, { silent: true });
        await reload();
        setToast(
          {
            message: `${answer.deleted} foto dihapus${answer.skipped_favorites ? `, ${answer.skipped_favorites} foto favorit dilewati` : ""}.`,
          },
          { silent: true },
        );
      } catch (error) {
        failWith(error);
      }
      render();
    },

    async confirmSelection() {
      const run = currentRun();
      try {
        await demo.confirmRun(api, run.run);
        run.confirmed = true;
        setToast({ message: "Pilihan dikonfirmasi." }, { silent: true });
      } catch (error) {
        failWith(error);
      }
      render();
    },

    // Unduh Foto Terpilih: satu unduhan per foto yang dipilih untuk dicetak
    download() {
      currentRun()
        .photos.filter(item => item.sel)
        .forEach(item => files.download(photoUrl(item.id, true), demo.downloadName(item.id)));
    },
  };
}
