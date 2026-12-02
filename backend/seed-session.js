// Lingkungan demo Session Assistant: buat booking customer demo yang sudah dibayar di slot jam ini (atau jam berikutnya bila
// sisa slot < 15 menit), belum check-in. Admin check-in sendiri (Admin → Booking → Detail → Check-in), lalu tablet studio
// menampilkan "Halo, <nama>!" + Mulai Sesi. Foto yang diambil masuk ke Galeri customer demo lewat alur biasa.
// Pakai:  npm run seed:session             booking terbayar, belum check-in
//         npm run seed:session -- --checkin  booking langsung sudah check-in (tablet langsung siap)
//         (atau: node seed-session.js [--checkin] [berkas-env]); jalankan npm run seed:demo sekali sebelumnya.
// Studio dan paket: DEMO_SESSION_STUDIO dan DEMO_SESSION_PACKAGE (id) di backend/.env.demo; kosong = studio pertama yang slotnya kosong, paket aktif pertama.
// seed:demo dengan DEMO_DATA=1 menjalankan berkas ini (tanpa --checkin) di akhir, jadi setelah seed:demo sudah ada sesi yang bisa di-check-in.
// Aman dijalankan berulang: booking demo di slot yang sama dipakai lagi, tidak dibuat dobel.
const fs = require('fs'), path = require('path'), { parseEnv } = require('util');
const args = process.argv.slice(2), flags = args.filter(a => a.startsWith('--')), envArg = args.find(a => !a.startsWith('--'));
const bad = flags.filter(f => f !== '--checkin');
if (bad.length) { console.error(`Gagal: opsi tidak dikenal: ${bad.join(' ')}. Opsi yang ada: --checkin`); process.exit(1); }
const checkin = flags.includes('--checkin');

// Variabel shell menang, lalu .env.demo, lalu .env (agar DB_FILE sama dengan server); sama dengan seed-demo.js
const load = (f, required) => {
  if (!fs.existsSync(f)) { if (!required) return; console.error(`Berkas ${path.basename(f)} tidak ada. Salin dulu: cp .env.demo.example .env.demo`); process.exit(1); }
  for (const [k, v] of Object.entries(parseEnv(fs.readFileSync(f, 'utf8')))) if (!(k in process.env)) process.env[k] = v;
};
load(path.resolve(__dirname, envArg || '.env.demo'), true);
load(path.join(__dirname, '.env'), false);
if (process.env.DB_FILE && !path.isAbsolute(process.env.DB_FILE)) process.env.DB_FILE = path.join(__dirname, process.env.DB_FILE);

const e = k => (process.env[k] || '').trim(), fail = msg => { console.error('Gagal: ' + msg); process.exit(1); };
const db = require('./db'), one = (s, ...a) => db.prepare(s).get(...a), run = (s, ...a) => db.prepare(s).run(...a);
const M = 60e3, TZ = +(process.env.TZ_OFFSET_MIN || 420), HRS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], MIN_LEFT = 15 * M; // HRS sama dengan server.js
const t = Date.now() + (+process.env.TEST_CLOCK_OFFSET_MS || 0); // geser jam hanya untuk tes (test-seed-session.js), sama dengan server.js
const slotMs = slot => { const [d, h] = slot.split(' '); return Date.parse(`${d}T${h.padStart(5, '0')}:00Z`) - TZ * M; }; // sama dengan server.js
const hm = ms => new Date(ms + TZ * M).toISOString().slice(11, 16);

// ---- customer demo, studio, paket ----
const email = e('DEMO_CUSTOMER_EMAIL').toLowerCase(), cust = email && one('SELECT id,name FROM user WHERE email=?', email);
if (!cust) fail('Customer demo belum ada. Isi DEMO_CUSTOMER_* di backend/.env.demo lalu jalankan dulu: npm run seed:demo');
const sid = e('DEMO_SESSION_STUDIO'), pid = e('DEMO_SESSION_PACKAGE');
const studios = sid ? [one('SELECT * FROM studio WHERE id=? AND deleted_at IS NULL', +sid)].filter(Boolean) : db.prepare('SELECT * FROM studio WHERE deleted_at IS NULL ORDER BY id').all();
if (!studios.length) fail(sid ? `Studio ${sid} tidak ada atau sudah dihapus. Ganti DEMO_SESSION_STUDIO di backend/.env.demo` : 'Belum ada studio');
const pk = pid ? one('SELECT * FROM package WHERE id=? AND COALESCE(active,1)!=0', +pid) : one('SELECT * FROM package WHERE COALESCE(active,1)!=0 ORDER BY id');
if (!pk) fail(pid ? `Paket ${pid} tidak ada atau tidak aktif. Ganti DEMO_SESSION_PACKAGE di backend/.env.demo` : 'Belum ada paket aktif');

// ---- slot: jam ini bila sisa >= 15 menit, selain itu jam berikutnya; di luar jam sesi (08.00-20.50) berhenti ----
const wib = new Date(t + TZ * M), date = wib.toISOString().slice(0, 10), h = wib.getUTCHours(), end = x => slotMs(`${date} ${x}:00`) + 50 * M;
const hour = HRS.includes(h) && end(h) - t >= MIN_LEFT ? h : HRS.includes(h) && HRS.includes(h + 1) ? h + 1 : null;
if (hour === null) fail(`Sekarang pukul ${hm(t)} WIB, di luar jam sesi (08.00-20.50, slot terakhir butuh sisa minimal 15 menit). Jalankan lagi pada jam sesi.`);
const slot = `${date} ${hour}:00`, at = slotMs(slot);
// studio: DEMO_SESSION_STUDIO; kosong = studio yang sudah memegang booking demo aktif di slot ini, lalu studio pertama yang slotnya kosong, lalu studio pertama
const holder = x => one(`SELECT b.user_id,b.status FROM session s JOIN booking b ON b.id=s.booking_id WHERE s.studio_id=? AND s.slot=? AND s.status!='Dibatalkan'`, x.id, slot);
const mine = x => { const c = holder(x); return c && c.user_id === cust.id && ['Menunggu Pembayaran', 'Terbayar', 'Sesi Berjalan'].includes(c.status); };
const st = studios.find(mine) || studios.find(x => !holder(x)) || studios[0];
const label = `${hm(at)}-${hm(at + 50 * M)}`, alt = 'Ganti DEMO_SESSION_STUDIO di backend/.env.demo, atau jalankan lagi pada jam berikutnya.';

db.exec('BEGIN');
try {
  const cur = one(`SELECT b.id,b.user_id,b.status FROM session x JOIN booking b ON b.id=x.booking_id WHERE x.studio_id=? AND x.slot=? AND x.status!='Dibatalkan'`, st.id, slot);
  let bid, reused = false;
  if (cur && cur.user_id !== cust.id) throw new Error(`Slot ${label} di ${st.name} sudah dipakai booking lain. ${alt}`);
  if (cur && !['Menunggu Pembayaran', 'Terbayar', 'Sesi Berjalan'].includes(cur.status)) throw new Error(`Slot ${label} di ${st.name} sudah dipakai sesi demo yang sudah selesai. ${alt}`);
  if (cur) { // booking demo yang sama: pastikan dibayar; check-in hanya ditambahkan (--checkin), tidak pernah dibatalkan
    bid = cur.id; reused = true;
    if (cur.status === 'Menunggu Pembayaran') { run(`UPDATE payment SET status='paid',method='QRIS',paid_at=? WHERE booking_id=?`, t, bid); run(`UPDATE booking SET status='Terbayar' WHERE id=?`, bid); }
    if (checkin) run('UPDATE booking SET checked_in_at=COALESCE(checked_in_at,?) WHERE id=?', t, bid);
  } else { // booking baru seperti POST /api/bookings + /pay (+ check-in admin bila --checkin); harga seperti quote() di server.js
    const fee = st.price || 0, pct = +(one("SELECT value FROM setting WHERE key='main_discount_pct'") || {}).value || 0, mainDisc = Math.round(pk.price * pct / 100), total = pk.price - mainDisc + fee;
    bid = run(`INSERT INTO booking(user_id,package_id,status,amount,created_at,subtotal,main_disc,studio_fee,checked_in_at) VALUES(?,?,'Terbayar',?,?,?,?,?,?)`,
      cust.id, pk.id, total, t, pk.price + fee, mainDisc, fee, checkin ? t : null).lastInsertRowid;
    run(`INSERT INTO session(booking_id,studio_id,slot,status) VALUES(?,?,?,'Terjadwal')`, bid, st.id, slot);
    run(`INSERT INTO payment(booking_id,amount,status,method,expire_at,paid_at) VALUES(?,?,'paid','QRIS',?,?)`, bid, total, t + 15 * M, t);
  }
  // tautkan ke sesi studio pada jam itu (dibuat bila belum ada dan tidak bertabrakan dengan sesi lain), lalu status sesi = UNAVAILABLE
  if (!one('SELECT studio_session_id FROM booking WHERE id=?', bid).studio_session_id) {
    let ss = one('SELECT id FROM studio_session WHERE studio_id=? AND start_time=? AND deleted_at IS NULL', st.id, at);
    if (ss && one(`SELECT 1 FROM booking WHERE studio_session_id=? AND status IN ('Menunggu Pembayaran','Terbayar','Sesi Berjalan') AND id!=?`, ss.id, bid)) ss = null;
    else if (!ss && !one('SELECT 1 FROM studio_session WHERE studio_id=? AND deleted_at IS NULL AND start_time<? AND end_time>?', st.id, at + 50 * M, at))
      ss = { id: run(`INSERT INTO studio_session(studio_id,start_time,end_time,status) VALUES(?,?,?,'UNAVAILABLE')`, st.id, at, at + 50 * M).lastInsertRowid };
    if (ss) { run('UPDATE booking SET studio_session_id=? WHERE id=?', ss.id, bid); run(`UPDATE studio_session SET status='UNAVAILABLE' WHERE id=?`, ss.id); }
  }
  db.exec('COMMIT');
  const b = one('SELECT status,checked_in_at FROM booking WHERE id=?', bid), start = at <= t ? 'Mulai Sesi sekarang' : `Mulai Sesi mulai pukul ${hm(at)}`;
  console.log(`Sesi demo ${reused ? 'sudah ada' : 'dibuat'}: ${st.name}, ${date} ${label}, paket ${pk.name}, customer ${email} (booking #${bid}, terbayar, ${b.checked_in_at ? 'sudah check-in' : 'belum check-in'}).`);
  if (b.status === 'Sesi Berjalan') console.log(`Tablet  : sesi sedang berjalan, buka Admin → Studio → ikon mata ${st.name}.`);
  else {
    if (!b.checked_in_at) console.log(`Check-in: Admin → Booking → Detail booking #${bid} → Check-in (sampai pukul ${hm(at + 50 * M)}).`);
    console.log(`Tablet  : Admin → Studio → ikon mata ${st.name} → ${start} (selesai pukul ${hm(at + 50 * M)}).`);
  }
  console.log(`Galeri  : masuk sebagai ${email}, menu Galeri, untuk memilih, menandai favorit, menghapus, dan mengunduh foto.`);
} catch (err) { db.exec('ROLLBACK'); fail(err.message); }
