// Adaptor DOM tab properti Detail Studio untuk StudioController (pola sama dengan landingPage.js): gulir ke kategori,
// posisi kartu pertama tiap kategori, tab yang menyala, listener scroll. Tidak menyentuh document/window saat diimpor; main.js memberikan keduanya.
import { ALL_CATEGORIES } from "../views/customer/studio.js";

export function createPropertyNav({ document, window }) {
  const bar = () => document.querySelector(".tabsx");
  const anchors = () => [...document.querySelectorAll("[data-cat]")];
  return {
    // Semua → awal bagian Properti; kategori → kartu pertamanya (scroll-margin-top di booking.css menaruhnya tepat di bawah tab bar).
    // "instant" saat prefers-reduced-motion: landing.css memasang html{scroll-behavior:smooth} untuk semua halaman
    scrollToCategory(category) {
      const target =
        category === ALL_CATEGORIES
          ? document.getElementById("props")
          : anchors().find(element => element.dataset.cat === category);
      if (target) {
        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "start" });
      }
    },
    measure() {
      const element = bar();
      return {
        cats: anchors().map(anchor => ({ name: anchor.dataset.cat, top: anchor.getBoundingClientRect().top })),
        barBottom: element ? element.getBoundingClientRect().bottom : 0,
        innerHeight: window.innerHeight,
        scrollY: window.scrollY,
        scrollHeight: document.documentElement.scrollHeight,
      };
    },
    // tanpa render ulang; tab yang menyala digeser ke dalam tab bar lewat scrollLeft milik bar saja
    // (scrollIntoView bisa ikut menggerakkan halaman dan memotong gulir halus yang sedang berjalan)
    markCategory(category) {
      const element = bar();
      if (!element) {
        return;
      }
      let active = null;
      element.querySelectorAll(".tabx").forEach(tab => {
        const on = tab.dataset.category === category;
        tab.classList.toggle("on", on);
        if (on) {
          tab.setAttribute("aria-current", "true");
          active = tab;
        } else {
          tab.removeAttribute("aria-current");
        }
      });
      if (active) {
        const left = active.offsetLeft - element.clientLeft;
        const right = left + active.offsetWidth;
        if (left < element.scrollLeft) {
          element.scrollLeft = Math.max(0, left - 3);
        } else if (right > element.scrollLeft + element.clientWidth) {
          element.scrollLeft = right - element.clientWidth + 3;
        }
      }
    },
    listenScroll(handler) {
      window.addEventListener("scroll", handler, { passive: true });
      return () => window.removeEventListener("scroll", handler, { passive: true });
    },
  };
}
