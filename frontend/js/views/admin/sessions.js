// Panel "Detail Sesi" di accordion studio admin (Figma): kalender bulan (titik = ada sesi) + chip jam per hari, form ubah dan tambah sesi,
// mode Pilih (hapus beberapa sesi sekaligus) dan form Hapus berulang. Jam Selesai mengikuti jam Mulai (data-input="studio:syncSessionTime",
// lama sesi di data-span form).
// View murni (dulu sessCal, sChip, sessEdit, sessAdd, sessPanel di admin.js). Form dikirim lewat data-submit (StudioController.saveSession / addSession);
// isian yang gagal disimpan dibaca dari admin.drafts ("session-<id>", "session-new-<studio>", "session-del-<studio>").
import { html } from "../../core/html.js";
import { formatDate, padTwo } from "../../core/format.js";
import { sessionSpan, sessionsKey, shownDay, shownMonth } from "../../models/admin/sessions.js";
import { icon } from "../../components/icon.js";
import { statusLabel } from "../../models/booking.js";

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function monthCalendar(studioId, month, selectedDay, list, today) {
  const [year, monthNumber] = month.split("-").map(Number);
  const firstWeekday = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7; // Senin = 0
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const blanks = Array.from({ length: firstWeekday }, () => html`<i></i>`);
  const days = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${year}-${padTwo(monthNumber)}-${padTwo(index + 1)}`;
    const count = list.filter(session => session.date == date).length;
    return html`<button
      class="cd ${date == selectedDay ? "on" : ""} ${count ? "dot" : ""} ${date == today ? "now" : ""}"
      data-action="studio:pickSessionDay"
      data-studio="${studioId}"
      data-date="${date}"
      aria-label="${date}${count ? `, ${count} sesi` : ""}"
      aria-pressed="${String(date == selectedDay)}"
    >
      ${index + 1}
    </button>`;
  });
  const title = new Date(year, monthNumber - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  return html`<div class="cal">
    <div class="calh">
      <button
        class="ib"
        aria-label="Bulan sebelumnya"
        data-action="studio:moveSessionMonth"
        data-studio="${studioId}"
        data-step="-1"
      >
        ${icon("left", 16)}</button
      ><b>${title}</b
      ><button
        class="ib"
        aria-label="Bulan berikutnya"
        data-action="studio:moveSessionMonth"
        data-studio="${studioId}"
        data-step="1"
      >
        ${icon("right", 16)}
      </button>
    </div>
    <div class="calg">${WEEKDAYS.map(day => html`<small>${day}</small>`)}${blanks}${days}</div>
  </div>`;
}

function chipStatus(session) {
  if (session.past) {
    return "lewat";
  }
  if (session.booking && session.booking.status == "Sesi Berjalan") {
    return "Berlangsung";
  }
  return session.status == "UNAVAILABLE" ? "Terisi" : "Tersedia";
}

// sesi foto yang sedang berlangsung tidak dapat dihapus, jadi tidak dapat dipilih
const isRunning = session => Boolean(session.booking && session.booking.status == "Sesi Berjalan");

function selectChip(studioId, session, selected) {
  const on = selected.includes(session.id);
  const running = isRunning(session);
  return html`<button
    class="schip ${session.status == "UNAVAILABLE" ? "full" : ""} ${session.past ? "past" : ""} ${on ? "sel" : ""}"
    data-action="studio:toggleSelectSession"
    data-studio="${studioId}"
    data-id="${session.id}"
    aria-pressed="${String(on)}"
    ${running ? html`disabled title="Sesi yang sedang berlangsung tidak dapat dihapus"` : ""}
  >
    <span class="schk">${on ? icon("check", 12) : ""}</span>${session.start} - ${session.end}<small
      >${chipStatus(session)}</small
    >
  </button>`;
}

function sessionChip(studioId, session, editingId) {
  const open = editingId == session.id;
  const who = session.booking ? html` · #${session.booking.id} ${session.booking.customer}` : "";
  return html`<button
    class="schip ${session.status == "UNAVAILABLE" ? "full" : ""} ${session.past ? "past" : ""} ${open ? "on" : ""}"
    data-action="studio:toggleSession"
    data-studio="${studioId}"
    data-id="${session.id}"
    aria-expanded="${String(open)}"
  >
    ${session.start} - ${session.end}<small>${chipStatus(session)}${who}</small>
  </button>`;
}

// lama sesi untuk data-span form: dari isian, atau 50 menit bila isiannya belum valid
const spanOf = values => sessionSpan(values.start, values.end) || 50;

// Mulai dan Selesai: mengubah Mulai menggeser Selesai dengan lama sesi yang sama; mengubah Selesai mengganti lama sesi
function clockFields(idPrefix, values) {
  return html`<div>
      <label for="${idPrefix}s">Mulai</label
      ><input
        id="${idPrefix}s"
        name="start"
        type="time"
        value="${values.start}"
        data-input="studio:syncSessionTime"
      />
    </div>
    <div>
      <label for="${idPrefix}e">Selesai</label
      ><input id="${idPrefix}e" name="end" type="time" value="${values.end}" data-input="studio:syncSessionTime" />
    </div>`;
}

function timeFields(idPrefix, values) {
  return html`<div>
      <label for="${idPrefix}d">Tanggal</label
      ><input id="${idPrefix}d" name="date" type="date" value="${values.date}" />
    </div>
    ${clockFields(idPrefix, values)}`;
}

function editForm(studioId, session, draft) {
  const booking = session.booking;
  const running = booking && booking.status == "Sesi Berjalan";
  const header = html`<div class="row sp">
      <b>Sesi ${session.date} · ${session.start} - ${session.end}</b
      ><button
        class="ibtn del"
        type="button"
        data-action="studio:deleteSession"
        data-studio="${studioId}"
        data-id="${session.id}"
        title="Hapus sesi"
        aria-label="Hapus sesi ${session.start}"
      >
        ${icon("trash", 18)}
      </button>
    </div>
    <p class="sm m">
      ${booking ? `Booking #${booking.id} · ${booking.customer} · ${statusLabel(booking.status)}` : "Belum ada booking pada sesi ini."}
    </p>`;
  if (session.past || running) {
    return html`<div class="sform">
      ${header}
      <p class="sm m">
        ${session.past ? "Sesi sudah lewat" : "Sesi foto sedang berlangsung"} sehingga tidak dapat diubah.
      </p>
    </div>`;
  }
  const values = draft || session;
  return html`<form
    class="sform"
    novalidate
    data-submit="studio:saveSession"
    data-studio="${studioId}"
    data-id="${session.id}"
    data-span="${spanOf(values)}"
  >
    ${header}
    <div class="srow">${timeFields(`se${session.id}`, values)}</div>
    <div class="row" style="margin-top:12px">
      <button class="btn sm" type="submit">Simpan</button
      ><button class="btn sm ghost" type="button" data-action="studio:closeSessionForm">Tutup</button
      ><button
        class="btn sm ghost"
        type="button"
        data-action="studio:openRangeDelete"
        data-studio="${studioId}"
        data-id="${session.id}"
      >
        Hapus berulang
      </button>
    </div>
  </form>`;
}

function addForm(studioId, day, today, draft) {
  const idPrefix = `sa${studioId}`;
  const values = draft || { date: day < today ? today : day, start: "09:00", end: "09:50", repeat: "1" };
  return html`<form
    class="sform"
    novalidate
    data-submit="studio:addSession"
    data-studio="${studioId}"
    data-span="${spanOf(values)}"
  >
    <b>Tambah sesi</b>
    <div class="srow">
      <div>
        <label for="${idPrefix}d">Tanggal</label
        ><input id="${idPrefix}d" name="date" type="date" min="${today}" value="${values.date}" />
      </div>
      ${clockFields(idPrefix, values)}
      <div>
        <label for="${idPrefix}r">Berulang (hari)</label
        ><input id="${idPrefix}r" name="repeat" type="number" min="1" max="30" value="${values.repeat}" />
      </div>
    </div>
    <p class="sm m" style="margin-top:6px">
      Berulang 1 = hanya tanggal ini; lebih dari 1 = jam yang sama pada hari-hari berikutnya (tanggal yang bertabrakan
      dilewati).
    </p>
    <div class="row" style="margin-top:12px">
      <button class="btn sm" type="submit">Tambah</button
      ><button class="btn sm ghost" type="button" data-action="studio:closeSessionForm">Batal</button>
    </div>
  </form>`;
}

// Hapus berulang: padanan Berulang pada Tambah sesi. Isian awal disiapkan controller (openRangeDelete) di admin.drafts["session-del-<studio>"]
function rangeDeleteForm(studioId, values) {
  const idPrefix = `sd${studioId}`;
  return html`<form
    class="sform"
    novalidate
    data-submit="studio:deleteSessionRange"
    data-studio="${studioId}"
    data-span="${spanOf(values)}"
  >
    <b>Hapus sesi berulang</b>
    <div class="srow">
      ${timeFields(idPrefix, values)}
      <div>
        <label for="${idPrefix}r">Berulang (hari)</label
        ><input id="${idPrefix}r" name="repeat" type="number" min="1" max="30" value="${values.repeat}" />
      </div>
    </div>
    <p class="sm m" style="margin-top:6px">
      Menghapus setiap sesi yang seluruhnya berada di antara jam Mulai dan Selesai, pada tanggal ini dan hari-hari
      berikutnya sebanyak Berulang. Jumlah sesi dan booking yang terdampak ditampilkan dulu sebelum dihapus.
    </p>
    <div class="row" style="margin-top:12px">
      <button class="btn sm danger" type="submit">Hapus</button
      ><button class="btn sm ghost" type="button" data-action="studio:closeSessionForm">Batal</button>
    </div>
  </form>`;
}

// mode Pilih: jumlah terpilih (boleh dari beberapa tanggal), pilih semua sesi hari ini, hapus, batal
function selectBar(studioId, selected, ofDay) {
  const choosable = ofDay.filter(session => !isRunning(session));
  const allOn = choosable.length > 0 && choosable.every(session => selected.includes(session.id));
  return html`<div class="sbar" role="status">
    <span class="sm"><b>${selected.length}</b> sesi dipilih</span>
    <div class="row">
      ${choosable.length
        ? html`<button
            class="btn sm ghost"
            type="button"
            data-action="studio:selectDaySessions"
            data-studio="${studioId}"
          >
            ${allOn ? "Batal pilih hari ini" : "Pilih semua hari ini"}
          </button>`
        : ""}<button
        class="btn sm danger"
        type="button"
        data-action="studio:deleteSelectedSessions"
        data-studio="${studioId}"
        ${selected.length ? "" : "disabled"}
      >
        Hapus
      </button
      ><button class="btn sm ghost" type="button" data-action="studio:stopSelectSessions">Batal</button>
    </div>
  </div>`;
}

// admin = slice admin; studio = baris daftar studio; today = "YYYY-MM-DD"
export function sessionPanel(admin, studio, today) {
  const list = admin.sessions[sessionsKey(admin, studio.id, today)];
  if (!list) {
    return html`<div class="spanel">
      <h4>Detail Sesi</h4>
      <p class="m">Memuat…</p>
    </div>`;
  }
  const day = shownDay(admin, studio.id, today);
  const ofDay = list.filter(session => session.date == day);
  const editing = ofDay.find(session => session.id == admin.editingSession);
  const adding = admin.addingSessionFor == studio.id;
  const selecting = admin.selectingSessionsFor == studio.id;
  const rangeDraft = admin.deletingRangeFor == studio.id ? admin.drafts["session-del-" + studio.id] : null;
  const tools = selecting
    ? ""
    : html`<div class="row stools">
        ${list.some(session => !isRunning(session))
          ? html`<button class="btn sm ghost" type="button" data-action="studio:startSelectSessions" data-studio="${studio.id}">
              Pilih
            </button>`
          : ""}<button
          class="btn sm ghost"
          type="button"
          data-action="studio:openRangeDelete"
          data-studio="${studio.id}"
          aria-expanded="${String(Boolean(rangeDraft))}"
        >
          Hapus berulang
        </button>
      </div>`;
  const chips = selecting
    ? ofDay.map(session => selectChip(studio.id, session, admin.selectedSessions))
    : html`${ofDay.map(session => sessionChip(studio.id, session, admin.editingSession))}<button
          class="schip add"
          data-action="studio:toggleAddSession"
          data-studio="${studio.id}"
          aria-expanded="${String(adding)}"
        >
          ${icon("plus", 16)} TAMBAH
        </button>`;
  return html`<div class="spanel">
    <h4>Detail Sesi</h4>
    <div class="ssgrid">
      <div>${monthCalendar(studio.id, shownMonth(admin, studio.id, today), day, list, today)}</div>
      <div>
        <div class="row sp shead">
          <p class="sm m">${formatDate(day)} · ${ofDay.length} sesi</p>
          ${tools}
        </div>
        ${selecting ? selectBar(studio.id, admin.selectedSessions, ofDay) : ""}
        <div class="schips">${chips}</div>
        ${ofDay.length ? "" : html`<p class="sm m" style="margin-top:10px">Belum ada sesi pada tanggal ini.</p>`}${editing && !selecting ? editForm(studio.id, editing, admin.drafts["session-" + editing.id]) : ""}${adding && !selecting ? addForm(studio.id, day, today, admin.drafts["session-new-" + studio.id]) : ""}${rangeDraft && !selecting ? rangeDeleteForm(studio.id, rangeDraft) : ""}
      </div>
    </div>
  </div>`;
}
