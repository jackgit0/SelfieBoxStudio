// SelfieBox Studio API — Node >=22.5, tanpa dependensi eksternal
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
// Muat backend/.env (jika ada) tanpa dependensi; variabel yang sudah diset di shell tidak ditimpa
try { for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !l.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch {}
const db = require('./db'), { sendMail } = require('./mailer');
const PORT = +process.env.PORT || 3000, SECRET = process.env.JWT_SECRET || 'dev-secret-ubah-di-produksi';
// TZ_OFFSET_MIN=420 -> WIB. Akun admin ada di tabel `admin` pada database (bukan di kode).
const TZ = +(process.env.TZ_OFFSET_MIN || 420), BRAND = process.env.BRAND || 'SelfieBox Studio';
const FRONT = path.join(__dirname, '..', 'frontend'), UP = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads'); fs.mkdirSync(UP, { recursive: true });
const HRS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], // sesi 50 menit per jam, 08.00-20.50
  MEDIA = process.env.MEDIA_DIR || path.join(__dirname, 'media'), REFUND_H = +(process.env.REFUND_MIN_HOURS || 2), b64 = b => Buffer.from(b).toString('base64url');
// ---------- util: JWT, password, error ----------
const sign = (p, ttl = 86400) => { const d = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({ ...p, iat: Math.floor(Date.now() / 1000), iatms: Date.now(), exp: Math.floor(Date.now() / 1000) + ttl })); return d + '.' + crypto.createHmac('sha256', SECRET).update(d).digest('base64url'); };
const verify = t => { try { const [h, p, s] = t.split('.'), e = crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url'); if (s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null; const o = JSON.parse(Buffer.from(p, 'base64url')); return o.exp > Date.now() / 1e3 ? o : null; } catch { return null; } };
const hash = pw => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 32).toString('hex'); };
const check = (pw, st) => { const [s, h] = st.split(':'); return crypto.timingSafeEqual(crypto.scryptSync(pw, s, 32), Buffer.from(h, 'hex')); };
class HttpErr extends Error { constructor(c, m, extra) { super(m); this.code = c; this.extra = extra; } } // extra: data tambahan di body error (mis. needs_confirm + impact)
const bad = (m, c = 400, extra) => { throw new HttpErr(c, m, extra); };
const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const CLOCK = +process.env.TEST_CLOCK_OFFSET_MS || 0; // hanya untuk tes (test-kiosk.js): menggeser jam server agar aturan check-in/mulai sesi dapat diuji kapan saja
const now = () => Date.now() + CLOCK, q = (s, ...a) => db.prepare(s).all(...a), one = (s, ...a) => db.prepare(s).get(...a), run = (s, ...a) => db.prepare(s).run(...a);
const sha = x => crypto.createHash('sha256').update(String(x)).digest('hex'), eq = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const getSet = k => (one('SELECT value FROM setting WHERE key=?', k) || {}).value;
const rmFiles = rows => rows.forEach(r => { try { fs.unlinkSync(path.join(UP, r.img_url)); } catch {} });
const RATE = +process.env.AUTH_RATE_LIMIT || 10; // maks. percobaan login/daftar/reset per IP per menit
const hits = new Map(); const limited = ip => { const t = now(), a = (hits.get(ip) || []).filter(x => t - x < 60000); a.push(t); hits.set(ip, a); return a.length > RATE; };
// ---------- domain helpers ----------
function expireStale() { // booking belum dibayar & lewat batas waktu -> batal, slot dibebaskan
  q(`SELECT b.id FROM booking b JOIN payment p ON p.booking_id=b.id WHERE b.status='Menunggu Pembayaran' AND p.expire_at<?`, now()).forEach(r => cancel(r.id));
}
const cancel = id => { run(`UPDATE booking SET status='Dibatalkan' WHERE id=?`, id); run(`UPDATE session SET status='Dibatalkan' WHERE booking_id=?`, id); run(`UPDATE payment SET status='batal' WHERE booking_id=? AND status!='paid'`, id); };
function left(s) { if (s.status !== 'Aktif') return 0; const ref = s.paused_at || now(), r = Math.ceil((s.end_time - ref) / 1000);
  if (r <= 0) { run(`UPDATE session SET status='Selesai' WHERE id=?`, s.id); run(`UPDATE booking SET status='Selesai' WHERE id=?`, s.booking_id); s.status = 'Selesai'; return 0; } return r; }
const sessOut = s => { const l = left(s), b = one('SELECT * FROM booking WHERE id=?', s.booking_id);
  return { id: s.id, booking_id: s.booking_id, user_id: b.user_id, pkg: b.package_id, start_time: s.start_time, left: l, paused: !!s.paused_at, status: s.status, confirmed: !!s.confirmed,
    photos: q('SELECT id,taken_at t,fav,sel,drive FROM photo WHERE session_id=? ORDER BY id', s.id).map(p => ({ ...p, fav: !!p.fav, sel: !!p.sel })) }; };
const bookOut = b => { const s = one('SELECT * FROM session WHERE booking_id=?', b.id), p = one('SELECT * FROM payment WHERE booking_id=?', b.id);
  return { id: b.id, user_id: b.user_id, package_id: b.package_id, studio: s.studio_id, date: s.slot, amount: b.amount, subtotal: b.subtotal ?? b.amount, main_disc: b.main_disc || 0, status: b.status, expire_at: p.expire_at, session_id: s.id, paid: p.status === 'paid', studio_fee: b.studio_fee || 0, cancel_reason: b.cancel_reason, pay_status: p.status, method: p.method, paid_at: p.paid_at, refunded_at: p.refunded_at, checked_in_at: b.checked_in_at || null }; };
// studio bisa dipesan selama belum dihapus (soft delete); slot yang terisi ditolak di tempat lain
const visible = st => !!st && !st.deleted_at, ACTIVE = `b.status IN ('Menunggu Pembayaran','Terbayar')`;
const studioBookings = (sid, cond = '1') => q(`SELECT DISTINCT b.* FROM booking b LEFT JOIN session x ON x.booking_id=b.id LEFT JOIN studio_session ss ON ss.id=b.studio_session_id WHERE (x.studio_id=? OR ss.studio_id=?) AND ${cond} ORDER BY b.id`, sid, sid); // booking milik studio (lewat sesi runtime atau sesi studio)
const ownBooking = (id, u) => one('SELECT * FROM booking WHERE id=? AND user_id=?', id, u.sub) || bad('Booking tidak ditemukan', 404);
const ownSession = (id, u) => one('SELECT s.* FROM session s JOIN booking b ON b.id=s.booking_id WHERE s.id=? AND b.user_id=?', id, u.sub) || bad('Sesi tidak ditemukan', 404);
const slotMs = slot => { const m = /^(\d{4}-\d{2}-\d{2}) (\d{1,2}):00$/.exec(slot); return Date.parse(`${m[1]}T${m[2].padStart(2, '0')}:00:00Z`) - TZ * 60000; };
const slotEnd = slot => slotMs(slot) + 50 * 60e3; // setiap slot 50 menit
const CHECKED_IN = 'Booking sudah check-in di studio dan tidak dapat diubah atau dibatalkan';
function validSlot(slot) { const m = /^(\d{4}-\d{2}-\d{2}) (\d{1,2}):00$/.exec(slot || ''); if (!m || !HRS.includes(+m[2])) bad('Format/jam slot tidak valid'); if (slotMs(slot) < now() - 3000e3) bad('Jadwal sudah lewat'); }
// harga: biaya studio + paket - diskon utama (satu fungsi untuk pratinjau, pembuatan booking, dan ubah paket oleh admin)
function quote(pk, studio) { const fee = studio ? studio.price || 0 : 0, pct = +getSet('main_discount_pct') || 0, mainDisc = Math.round(pk.price * pct / 100);
  return { studio_fee: fee, subtotal: pk.price + fee, mainDisc, total: pk.price - mainDisc + fee, pct }; }
const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), idr = n => 'Rp' + Number(n).toLocaleString('id-ID');
const invNo = b => 'INV-' + new Date(b.created_at).toISOString().slice(0, 10).replace(/-/g, '') + '-' + String(b.id).padStart(4, '0');
function invoice(bid) { const b = one('SELECT * FROM booking WHERE id=?', bid), u = one('SELECT name,email,phone FROM user WHERE id=?', b.user_id), pk = one('SELECT name FROM package WHERE id=?', b.package_id),
    s = one('SELECT * FROM session WHERE booking_id=?', b.id), st = one('SELECT name FROM studio WHERE id=?', s.studio_id), p = one('SELECT * FROM payment WHERE booking_id=?', b.id);
  const sub = b.subtotal ?? b.amount, no = invNo(b), row = (l, v, c = '') => `<tr class="${c}"><td>${l}</td><td style="text-align:right">${v}</td></tr>`;
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${no}</title><style>body{font:15px system-ui,sans-serif;max-width:640px;margin:30px auto;padding:0 16px;color:#222}h1{margin:0;color:#e4572e}table{width:100%;border-collapse:collapse;margin:14px 0}td{padding:7px 4px;border-bottom:1px solid #eee}.t td{font-weight:700;border-top:2px solid #222}.d td{color:#2e9e6a}small{color:#666}@media print{body{margin:0}}</style></head><body>
<h1>${esc(BRAND)}</h1><p><b>INVOICE ${no}</b><br><small>Tanggal bayar: ${new Date(p.paid_at || b.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB · Metode: ${esc(p.method || '-')}</small></p>
<p><b>${esc(u.name)}</b><br><small>${esc(u.email)} · ${esc(u.phone)}</small></p><p>Studio: <b>${esc(st.name)}</b><br>Jadwal: <b>${esc(s.slot)}</b></p>
<table>${(b.studio_fee ? row('Biaya studio', idr(b.studio_fee)) : '') + row('Paket ' + esc(pk.name), idr(sub - (b.studio_fee || 0)))}${b.main_disc ? row('Diskon utama', '-' + idr(b.main_disc), 'd') : ''}${row('TOTAL', idr(b.amount), 't')}</table>
<p><small>Status pembayaran: ${p.status === 'paid' ? 'LUNAS' : esc(p.status)}. Terima kasih telah memilih ${esc(BRAND)}.</small></p></body></html>`; return { html, no, email: u.email, name: u.name }; }
// notifikasi email ke customer saat admin membatalkan/mengubah bookingnya; fire-and-forget seperti invoice (gagal kirim tidak menggagalkan request)
function notifyCustomer(bid, subject, html, u = one('SELECT u.name,u.email FROM user u JOIN booking b ON b.user_id=u.id WHERE b.id=?', bid)) { if (!u) return;
  Promise.resolve().then(() => sendMail({ to: u.email, subject: `${subject} - ${BRAND}`, html: `<p>Halo ${esc(u.name)},</p>${html}<p>Salam,<br>${esc(BRAND)}</p>` })).catch(e => console.error('Gagal kirim notifikasi:', e.message)); }
const refundLine = refund => refund.state === 'refunded' ? `<p>Dana sebesar <b>${idr(refund.amount)}</b> telah dikembalikan 100%.</p>` : refund.state === 'failed' ? `<p>Pengembalian dana sebesar <b>${idr(refund.amount)}</b> gagal diproses. Admin akan menghubungi Anda untuk menindaklanjutinya.</p>` : '<p>Booking ini belum dibayar, jadi tidak ada dana yang perlu dikembalikan.</p>';
const bookWhere = b => one('SELECT x.slot,st.name FROM session x JOIN studio st ON st.id=x.studio_id WHERE x.booking_id=?', b.id) || {};
const notifyCancel = (b, refund, why) => { const x = bookWhere(b);
  notifyCustomer(b.id, `Booking #${b.id} dibatalkan`, `<p>Booking #${b.id} di <b>${esc(x.name)}</b> pada <b>${esc(x.slot)} WIB</b> dibatalkan karena ${esc(why)}.</p>${refundLine(refund)}<p>Mohon maaf atas ketidaknyamanannya. Anda dapat membuat booking baru kapan saja.</p>`); };
const prepDel = (b, refund) => { const x = bookWhere(b), u = one('SELECT name,email FROM user WHERE id=?', b.user_id); // data dibaca sebelum baris booking dihapus, email dikirim sesudahnya
  return () => notifyCustomer(b.id, `Booking #${b.id} dihapus`, `<p>Booking #${b.id} di <b>${esc(x.name)}</b> pada <b>${esc(x.slot)} WIB</b> dihapus oleh admin.</p>${refundLine(refund)}<p>Mohon maaf atas ketidaknyamanannya. Anda dapat membuat booking baru kapan saja.</p>`, u); };
async function sendInvoice(bid) { const v = invoice(bid); return sendMail({ to: v.email, subject: `Invoice ${v.no} - ${BRAND}`, html: `<p>Halo ${esc(v.name)},</p><p>Terima kasih. Invoice <b>${v.no}</b> terlampir pada email ini.</p>`, attachments: [{ name: v.no + '.html', type: 'text/html; charset=UTF-8', content: v.html }] }); }
// ---- akun admin: dibuat sekali saat tabel masih kosong (ADMIN_USER/ADMIN_PASS hanya untuk nilai awal), disimpan sebagai hash scrypt ----
if (!one('SELECT 1 FROM admin')) { const u = (process.env.ADMIN_USER || 'adminstudio').trim(), p = process.env.ADMIN_PASS || 'admin123', weak = !process.env.ADMIN_PASS || p === 'admin123' || p.length < 8;
  run('INSERT INTO admin(username,password,must_change,created_at) VALUES(?,?,?,?)', u, hash(p), weak ? 1 : 0, Date.now());
  console.warn(weak ? `[admin] Akun admin awal dibuat: "${u}" dengan password bawaan. SEGERA ganti lewat menu Akun Admin.` : `[admin] Akun admin awal dibuat: "${u}".`); }
const DUMMY_HASH = hash('dummy-untuk-menyamakan-waktu-respons');
// ---------- routes ----------
const R = [], route = (m, p, auth, fn) => R.push({ m, re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), auth, fn });
route('POST', '/api/auth/register', 0, ({ body, ip }) => { if (limited(ip)) bad('Terlalu banyak percobaan', 429);
  const { name, email, phone, password } = body; if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email || '') || !/^\d{8,15}$/.test(phone || '') || (password || '').length < 6) bad('Data tidak valid');
  if (one('SELECT 1 FROM user WHERE email=? OR phone=?', email.toLowerCase(), phone)) bad('Email/telepon sudah terdaftar', 409);
  const id = run('INSERT INTO user(name,email,password,phone) VALUES(?,?,?,?)', name.trim(), email.toLowerCase(), hash(password), phone).lastInsertRowid; return { token: sign({ sub: +id, role: 'customer' }), user: { id: +id, name: name.trim(), email: email.toLowerCase(), phone } }; });
route('POST', '/api/auth/login', 0, ({ body, ip }) => { if (limited(ip)) bad('Terlalu banyak percobaan', 429);
  const u = one('SELECT * FROM user WHERE email=?', (body.email || '').toLowerCase()); if (!u || !check(body.password || '', u.password)) bad('Email atau password salah', 401);
  return { token: sign({ sub: u.id, role: 'customer' }), user: { id: u.id, name: u.name, email: u.email, phone: u.phone } }; });
// paket "Paling Favorit": paket aktif dengan booking terbayar terbanyak; null bila seri atau belum ada (hanya dibaca, tanpa kolom baru)
const favPkg = () => { const r = q(`SELECT b.package_id id, COUNT(*) c FROM booking b JOIN package p ON p.id=b.package_id WHERE p.active!=0 AND b.status IN ('Terbayar','Sesi Berjalan','Selesai') GROUP BY b.package_id ORDER BY c DESC LIMIT 2`); return r[0] && !(r[1] && r[1].c === r[0].c) ? r[0].id : null; };
route('GET', '/api/master', 0, () => { expireStale(); const all = q('SELECT * FROM studio ORDER BY id').map(withStatus); return { FAV_PKG: favPkg(), PKG: q('SELECT * FROM package WHERE active!=0 ORDER BY price,id'), ALLPKG: q('SELECT * FROM package'), DISC: { pct: +getSet('main_discount_pct') || 0, label: getSet('main_discount_label') || '' }, POLICY: { refund_hours: REFUND_H }, PEOPLE: q('SELECT * FROM people_range'), BUDGET: q('SELECT * FROM budget_range'), STUDIOS: all.filter(s => !s.deleted_at && s.status === 'AVAILABLE'), ALLSTUDIOS: all,
  PROP: q('SELECT p.* FROM property p JOIN studio s ON s.id=p.studio_id AND s.deleted_at IS NULL ORDER BY p.img IS NULL,p.id').map(p => ({ id: p.id, type: p.type, name: p.name, category: p.category, qty: p.qty, img: p.img, studio_id: p.studio_id, [p.type === 'background' ? 'bg' : 'e']: p.extra })),
  POSES: q(`SELECT img_url,people_range_id FROM pose WHERE img_url IS NOT NULL AND img_url!='' ORDER BY people_range_id,id`).reduce((a, p) => ((a[p.people_range_id] = a[p.people_range_id] || []).push(p.img_url), a), {}) }; }); // STUDIOS = studio yang tersedia (status turunan dari slot kosong), ALLSTUDIOS = semua untuk riwayat, POSES = { people_range_id: [url foto pose] }
route('GET', '/api/availability', 0, ({ query }) => { expireStale(); const { studio_id, date } = query, st = one('SELECT * FROM studio WHERE id=?', studio_id); if (!st || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) bad('Parameter tidak valid'); if (!visible(st)) bad('Studio tidak tersedia');
  const used = q(`SELECT slot FROM session WHERE studio_id=? AND slot LIKE ? AND status!='Dibatalkan'`, studio_id, date + ' %').map(r => r.slot);
  return { free: HRS.filter(h => !used.includes(`${date} ${h}:00`) && slotMs(`${date} ${h}:00`) > now()) }; });
route('GET', '/api/bookings', 1, ({ user }) => { expireStale(); return q('SELECT * FROM booking WHERE user_id=? ORDER BY id DESC', user.sub).map(bookOut); });
// publik (tamu melihat total di langkah Paket & Pembayaran); hanya membaca
route('POST', '/api/quote', 0, ({ body }) => { const pk = one('SELECT * FROM package WHERE id=? AND active!=0', body.package_id) || bad('Paket tidak valid'); const st = body.studio_id ? one('SELECT * FROM studio WHERE id=?', body.studio_id) : null; if (body.studio_id && !visible(st)) bad('Studio tidak tersedia'); return quote(pk, st); });
route('POST', '/api/bookings', 1, ({ body, user }) => { const pk = one('SELECT * FROM package WHERE id=? AND active!=0', body.package_id), st = one('SELECT * FROM studio WHERE id=?', body.studio_id);
  if (!pk || !st) bad('Paket/studio tidak valid'); if (!visible(st)) bad('Studio tidak tersedia'); validSlot(body.date); expireStale(); const x = quote(pk, st);
  return tx(() => { let id; try { id = run('INSERT INTO booking(user_id,package_id,status,amount,created_at,subtotal,main_disc,studio_fee) VALUES(?,?,?,?,?,?,?,?)', user.sub, pk.id, 'Menunggu Pembayaran', x.total, now(), x.subtotal, x.mainDisc, x.studio_fee).lastInsertRowid;
    run('INSERT INTO session(booking_id,studio_id,slot,status) VALUES(?,?,?,?)', id, st.id, body.date, 'Terjadwal'); } catch (e) { if (/UNIQUE/.test(e.message)) bad('Jadwal sudah tidak tersedia', 409); throw e; }
    run('INSERT INTO payment(booking_id,amount,status,expire_at) VALUES(?,?,?,?)', id, x.total, 'pending', now() + 15 * 60e3); return bookOut(one('SELECT * FROM booking WHERE id=?', id)); }); });
route('POST', '/api/bookings/:id/pay', 1, ({ params, body, user }) => { expireStale(); const b = ownBooking(params.id, user); if (b.status !== 'Menunggu Pembayaran') bad('Booking tidak dapat dibayar (kedaluwarsa/sudah dibayar)', 409);
  // Integrasi gateway nyata (Midtrans/Xendit) dipasang di sini; saat ini simulasi.
  const out = tx(() => {
    run(`UPDATE payment SET status='paid',method=?,paid_at=? WHERE booking_id=?`, ['QRIS', 'Transfer Bank'].includes(body.method) ? body.method : 'QRIS', now(), b.id); run(`UPDATE booking SET status='Terbayar' WHERE id=?`, b.id);
    return bookOut(one('SELECT * FROM booking WHERE id=?', b.id)); });
  sendInvoice(b.id).catch(e => console.error('Gagal kirim invoice:', e.message)); return out; }); // invoice otomatis ke email customer
route('GET', '/api/bookings/:id/invoice', 1, ({ params, query, user, res }) => { const b = ownBooking(params.id, user), p = one('SELECT status FROM payment WHERE booking_id=?', b.id); if (p.status !== 'paid' || b.status === 'Dibatalkan') bad('Invoice tersedia setelah pembayaran', 409);
  const v = invoice(b.id); res.setHeader('Content-Type', 'text/html; charset=utf-8'); if (query.dl) res.setHeader('Content-Disposition', `attachment; filename="${v.no}.html"`); return { raw: Buffer.from(v.html) }; });
route('POST', '/api/bookings/:id/invoice/email', 1, async ({ params, user }) => { const b = ownBooking(params.id, user), p = one('SELECT status FROM payment WHERE booking_id=?', b.id); if (p.status !== 'paid' || b.status === 'Dibatalkan') bad('Invoice tersedia setelah pembayaran', 409);
  try { const r = await sendInvoice(b.id); return { ok: true, dev: !!r.dev }; } catch (e) { console.error('Gagal kirim invoice:', e.message); bad('Email gagal dikirim, coba lagi atau unduh invoice', 502); } });
route('PATCH', '/api/bookings/:id', 1, ({ params, body, user }) => { expireStale(); const b = ownBooking(params.id, user); if (!['Menunggu Pembayaran', 'Terbayar'].includes(b.status)) bad('Booking tidak dapat diubah', 409); if (b.checked_in_at) bad(CHECKED_IN, 409);
  const st = one('SELECT * FROM studio WHERE id=?', body.studio_id); if (!st) bad('Studio tidak valid'); if (!visible(st)) bad('Studio tidak tersedia'); validSlot(body.date);
  try { run('UPDATE session SET studio_id=?,slot=? WHERE booking_id=?', body.studio_id, body.date, b.id); } catch (e) { if (/UNIQUE/.test(e.message)) bad('Jadwal baru tidak tersedia', 409); throw e; } return bookOut(b); });
route('DELETE', '/api/bookings/:id', 1, ({ params, user }) => { const b = ownBooking(params.id, user); if (!['Menunggu Pembayaran', 'Terbayar'].includes(b.status)) bad('Booking tidak dapat dihapus', 409); if (b.checked_in_at) bad(CHECKED_IN, 409); cancel(b.id); return { ok: true }; });
// pembatalan + refund (simulasi): refund berhasil bila sesi masih >= REFUND_MIN_HOURS jam lagi, selain itu refund gagal
// force (admin) selalu me-refund; REFUND_SIMULATE_FAIL=1 hanya untuk tes: refund paksa dibuat gagal
const REASONS = ['Tidak ada waktu', 'Penggunaan dana lain', 'Pemesanan ganda', 'Pembatalan lainnya'];
function cancelWithRefund(b, reason, detail, force) { const p = one('SELECT * FROM payment WHERE booking_id=?', b.id), s = one('SELECT * FROM session WHERE booking_id=?', b.id); let state = 'none';
  tx(() => { cancel(b.id); run('UPDATE booking SET cancel_reason=?,cancel_detail=?,cancelled_at=? WHERE id=?', reason, detail, now(), b.id);
    if (p.status === 'paid') { const ok = force ? process.env.REFUND_SIMULATE_FAIL !== '1' : slotMs(s.slot) - now() >= REFUND_H * 3600e3; state = ok ? 'refunded' : 'failed'; run('UPDATE payment SET status=?,refunded_at=? WHERE id=?', ok ? 'refunded' : 'refund_failed', ok ? now() : null, p.id); } });
  return { ok: true, refund: { state, amount: state === 'none' ? 0 : p.amount, at: state === 'refunded' ? now() : null, min_hours: REFUND_H }, booking: bookOut(one('SELECT * FROM booking WHERE id=?', b.id)) }; }
route('POST', '/api/bookings/:id/cancel', 1, ({ params, body, user }) => { expireStale(); const b = ownBooking(params.id, user); if (!['Menunggu Pembayaran', 'Terbayar'].includes(b.status)) bad('Booking tidak dapat dibatalkan', 409); if (b.checked_in_at) bad(CHECKED_IN, 409);
  const reason = String(body.reason || ''), detail = String(body.detail || '').trim().slice(0, 300); if (!REASONS.includes(reason)) bad('Pilih alasan pembatalan'); if (reason === 'Pembatalan lainnya' && !detail) bad('Tuliskan alasan pembatalan Anda'); return cancelWithRefund(b, reason, detail, false); });
route('GET', '/api/me', 1, ({ user }) => one('SELECT id,name,email,phone FROM user WHERE id=?', user.sub));
// ubah nama + telepon pelanggan: dipakai profil pelanggan (PATCH /api/me) dan panel Detail Pengguna admin (PATCH /api/admin/customers/:id), aturannya sama
const saveProfile = (id, body) => { const name = String(body.name || '').trim(), phone = String(body.phone || '').trim(); if (!name || !/^\d{8,15}$/.test(phone)) bad('Nama wajib diisi dan telepon 8-15 digit');
  try { run('UPDATE user SET name=?,phone=? WHERE id=?', name, phone, id); } catch (e) { if (/UNIQUE/.test(e.message)) bad('Nomor telepon sudah dipakai', 409); throw e; } return one('SELECT id,name,email,phone FROM user WHERE id=?', id); };
route('PATCH', '/api/me', 1, ({ body, user }) => saveProfile(user.sub, body));
route('GET', '/api/sessions', 1, ({ user }) => q('SELECT s.* FROM session s JOIN booking b ON b.id=s.booking_id WHERE b.user_id=? AND s.status IN (\'Aktif\',\'Selesai\') ORDER BY s.id', user.sub).map(sessOut));
route('GET', '/api/sessions/:id', 1, ({ params, user }) => sessOut(ownSession(params.id, user)));
// foto diambil di tablet studio (rute admin /api/admin/photo-sessions/:id/photos); customer hanya melihat dan memilih di Galeri
const addPhoto = (s, img) => { const o = sessOut(s); if (o.status !== 'Aktif') bad('Sesi tidak aktif — pengambilan foto ditolak', 409);
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(img || ''); if (!m) bad('Format foto harus JPEG data-URL'); const buf = Buffer.from(m[1], 'base64'); if (buf.length > 4e6) bad('Foto terlalu besar', 413);
  const pk = one('SELECT p.photo_count FROM package p JOIN booking b ON b.package_id=p.id WHERE b.id=?', s.booking_id); if (o.photos.length >= pk.photo_count * 2) bad('Kuota pengambilan foto habis', 409);
  const f = `${s.id}-${now()}-${crypto.randomBytes(4).toString('hex')}.jpg`; fs.writeFileSync(path.join(UP, f), buf);
  const id = run('INSERT INTO photo(session_id,img_url,expire_at,taken_at) VALUES(?,?,?,?)', s.id, f, now() + 30 * 864e5, now()).lastInsertRowid; return { id: +id, t: now(), fav: false, sel: false, drive: 'lokal' }; };
const ownPhoto = (id, u) => one('SELECT p.*,s.confirmed,s.booking_id FROM photo p JOIN session s ON s.id=p.session_id JOIN booking b ON b.id=s.booking_id WHERE p.id=? AND b.user_id=?', id, u.sub) || bad('Foto tidak ditemukan', 404);
route('PATCH', '/api/photos/:id', 1, ({ params, body, user }) => { const p = ownPhoto(params.id, user);
  if ('fav' in body) run('UPDATE photo SET fav=? WHERE id=?', body.fav ? 1 : 0, p.id); if (['lokal', 'drive', 'gagal'].includes(body.drive)) run('UPDATE photo SET drive=? WHERE id=?', body.drive, p.id);
  if ('sel' in body) { run('UPDATE photo SET sel=? WHERE id=?', body.sel ? 1 : 0, p.id); run('UPDATE session SET confirmed=0 WHERE id=?', p.session_id); } return { ok: true }; });
route('DELETE', '/api/photos/:id', 1, ({ params, user }) => { const p = ownPhoto(params.id, user); run('DELETE FROM photo WHERE id=?', p.id); rmFiles([p]);
  if (p.sel) run('UPDATE session SET confirmed=0 WHERE id=?', p.session_id); return { ok: true }; });
// hapus massal: foto favorit selalu dilewati (dijaga di server)
route('POST', '/api/photos/bulk-delete', 1, ({ body, user }) => { const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number))].filter(Number.isInteger); if (!ids.length || ids.length > 500) bad('Pilih foto yang akan dihapus'); let del = 0, skip = 0; const touched = new Set();
  for (const id of ids) { const p = one('SELECT p.id,p.img_url,p.fav,p.sel,p.session_id FROM photo p JOIN session s ON s.id=p.session_id JOIN booking b ON b.id=s.booking_id WHERE p.id=? AND b.user_id=?', id, user.sub); if (!p) continue; if (p.fav) { skip++; continue; } run('DELETE FROM photo WHERE id=?', id); rmFiles([p]); del++; if (p.sel) touched.add(p.session_id); }
  touched.forEach(sid => run('UPDATE session SET confirmed=0 WHERE id=?', sid)); return { deleted: del, skipped_favorites: skip }; });
route('POST', '/api/sessions/:id/confirm', 1, ({ params, user }) => { const s = ownSession(params.id, user), n = one('SELECT COUNT(*) c FROM photo WHERE session_id=? AND sel=1', s.id).c, pk = one('SELECT p.photo_count FROM package p JOIN booking b ON b.package_id=p.id WHERE b.id=?', s.booking_id);
  if (!n) bad('Pilih minimal satu foto'); if (n > pk.photo_count) bad('Pilihan melebihi kuota paket', 422); run('UPDATE session SET confirmed=1 WHERE id=?', s.id); return { ok: true }; });
route('GET', '/api/photos/:id/image', 1, ({ params, query, user, res }) => { const p = ownPhoto(params.id, user); if (p.expire_at < now()) bad('Foto kedaluwarsa', 410);
  if (query.dl) { if (!p.sel || !p.confirmed) bad('Unduhan hanya untuk foto terpilih yang sudah dikonfirmasi', 403); res.setHeader('Content-Disposition', `attachment; filename="snapia-${p.id}.jpg"`); }
  res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('Cache-Control', 'private, max-age=3600'); return { raw: fs.readFileSync(path.join(UP, p.img_url)) }; });
// ---- lupa sandi (tautan dikirim lewat email; token acak sekali pakai, berlaku 30 menit, hanya hash yang disimpan) ----
route('POST', '/api/auth/forgot', 0, async ({ body, ip, req }) => { if (limited('fg' + ip)) bad('Terlalu banyak percobaan', 429);
  const u = one('SELECT * FROM user WHERE email=?', String(body.email || '').trim().toLowerCase());
  if (u) { const tok = crypto.randomBytes(32).toString('hex'); run('UPDATE password_reset SET used=1 WHERE user_id=? AND used=0', u.id); run('INSERT INTO password_reset(user_id,token_hash,expires_at) VALUES(?,?,?)', u.id, sha(tok), now() + 30 * 60e3);
    const link = `${process.env.BASE_URL || 'http://' + req.headers.host}/#reset=${tok}`;
    try { await sendMail({ to: u.email, subject: 'Atur ulang kata sandi ' + BRAND, html: `<p>Halo ${esc(u.name)},</p><p>Klik tautan berikut untuk membuat kata sandi baru (berlaku 30 menit):</p><p><a href="${link}">${link}</a></p><p>Abaikan email ini jika Anda tidak memintanya.</p>` }); } catch (e) { console.error('Gagal kirim email reset:', e.message); } }
  return { ok: true, message: 'Jika email terdaftar, tautan pengaturan ulang sandi telah dikirim.' }; }); // respons sama baik email ada/tidak (anti enumerasi)
route('POST', '/api/auth/reset', 0, ({ body, ip }) => { if (limited('rs' + ip)) bad('Terlalu banyak percobaan', 429); if (String(body.password || '').length < 6) bad('Password minimal 6 karakter');
  const r = one('SELECT * FROM password_reset WHERE token_hash=?', sha(body.token || '')); if (!r || r.used || r.expires_at < now()) bad('Tautan tidak valid atau sudah kedaluwarsa');
  run('UPDATE user SET password=?,pw_changed_at=? WHERE id=?', hash(body.password), now(), r.user_id); run('UPDATE password_reset SET used=1 WHERE user_id=?', r.user_id); return { ok: true }; }); // sesi lama otomatis tidak berlaku
// ---- formulir Contact Us (landing page): dikirim ke email admin (CONTACT_EMAIL / MAIL_FROM / SMTP_USER) ----
route('POST', '/api/contact', 0, async ({ body, ip }) => { if (limited('ct' + ip) || (hits.get('ct' + ip) || []).length > 5) bad('Terlalu banyak pesan, coba lagi sebentar lagi', 429);
  const name = String(body.name || '').trim(), email = String(body.email || '').trim(), text = String(body.message || '').trim();
  if (!name || name.length > 80 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 120 || text.length < 5 || text.length > 1000) bad('Lengkapi nama, email yang valid, dan pesan (5-1000 karakter)');
  const to = process.env.CONTACT_EMAIL || process.env.MAIL_FROM || process.env.SMTP_USER || 'admin@localhost';
  try { await sendMail({ to, replyTo: email, subject: `Pesan baru dari ${name.replace(/[\r\n]/g, ' ')} - ${BRAND}`, html: `<p><b>${esc(name)}</b> &lt;${esc(email)}&gt; mengirim pesan melalui website:</p><blockquote style="white-space:pre-wrap">${esc(text)}</blockquote>` }); }
  catch (e) { console.error('Gagal kirim pesan kontak:', e.message); bad('Pesan gagal dikirim, coba lagi atau hubungi kami lewat WhatsApp', 502); }
  return { ok: true, message: 'Terima kasih! Pesan Anda sudah kami terima dan akan segera dibalas.' }; });
// ---- admin ----
route('POST', '/api/admin/login', 0, ({ body, ip }) => { if (limited('ad' + ip)) bad('Terlalu banyak percobaan', 429);
  const a = one('SELECT * FROM admin WHERE username=?', String(body.username || '').trim());
  if (a && a.locked_until && a.locked_until > now()) bad(`Akun admin terkunci sementara. Coba lagi dalam ${Math.ceil((a.locked_until - now()) / 60000)} menit.`, 429);
  const good = check(String(body.password || ''), a ? a.password : DUMMY_HASH) && !!a; // tetap hitung hash saat username salah (anti pembeda waktu)
  if (!good) { if (a) { const f = (a.failed || 0) + 1; if (f >= 5) run('UPDATE admin SET failed=0,locked_until=? WHERE id=?', now() + 15 * 60e3, a.id); else run('UPDATE admin SET failed=? WHERE id=?', f, a.id); } bad('Username atau password admin salah', 401); }
  run('UPDATE admin SET failed=0,locked_until=NULL WHERE id=?', a.id); return { token: sign({ sub: a.id, role: 'admin' }, 8 * 3600), admin: { username: a.username, must_change: !!a.must_change } }; }); // 5x salah -> terkunci 15 menit
route('GET', '/api/admin/me', 2, ({ user }) => { const a = one('SELECT username,must_change FROM admin WHERE id=?', user.sub); return { username: a.username, must_change: !!a.must_change }; });
route('PATCH', '/api/admin/account', 2, ({ body, user, ip }) => { if (limited('ac' + ip)) bad('Terlalu banyak percobaan', 429); const a = one('SELECT * FROM admin WHERE id=?', user.sub);
  if (!check(String(body.current_password || ''), a.password)) bad('Password saat ini salah', 403);
  const nu = body.username !== undefined && String(body.username).trim() !== '' ? String(body.username).trim() : a.username; if (!/^[A-Za-z0-9_.-]{3,30}$/.test(nu)) bad('Username 3-30 karakter (huruf, angka, _ . -)');
  let pw = a.password, must = a.must_change, ch = a.pw_changed_at; const np = body.new_password;
  if (np !== undefined && np !== '') { const t = String(np); if (t.length < 8 || !/[A-Za-z]/.test(t) || !/\d/.test(t)) bad('Password baru minimal 8 karakter dan mengandung huruf serta angka'); if (['admin123', 'password1', '12345678', 'adminstudio1'].includes(t.toLowerCase())) bad('Password terlalu mudah ditebak'); pw = hash(t); must = 0; ch = now(); }
  try { run('UPDATE admin SET username=?,password=?,must_change=?,pw_changed_at=? WHERE id=?', nu, pw, must, ch, a.id); } catch (e) { if (/UNIQUE/.test(e.message)) bad('Username sudah dipakai', 409); throw e; }
  return { ok: true, username: nu, token: sign({ sub: a.id, role: 'admin' }, 8 * 3600) }; }); // ganti password mencabut semua sesi admin lama
// status studio tidak disimpan: AVAILABLE bila ada minimal satu slot per jam (HRS) yang kosong dan belum lewat, dari sekarang sampai akhir hari ini + 13 hari
const STATUS_DAYS = 14, slotKey = sl => sl.replace(/ 0(\d):00$/, ' $1:00'); // "2026-11-25 08:00" dan "2026-11-25 8:00" = slot yang sama
const freeSlots = (sid, t = now()) => { const d0 = dayStart(t), days = Array.from({ length: STATUS_DAYS }, (_, i) => ymd(d0 + i * 864e5));
  const used = new Set(q(`SELECT slot FROM session WHERE studio_id=? AND substr(slot,1,10) BETWEEN ? AND ? AND status!='Dibatalkan'`, sid, days[0], days[STATUS_DAYS - 1]).map(r => slotKey(r.slot)));
  let n = 0; for (const d of days) for (const h of HRS) { const sl = `${d} ${h}:00`; if (!used.has(sl) && slotMs(sl) > t) n++; } return n; };
const withStatus = st => { const free = st.deleted_at ? 0 : freeSlots(st.id); return { ...st, status: free > 0 ? 'AVAILABLE' : 'UNAVAILABLE', free_slots: free }; };
const dayStart = t => Math.floor((t + TZ * 60000) / 864e5) * 864e5 - TZ * 60000, ymd = t => new Date(t + TZ * 60000).toISOString().slice(0, 10);
// pendapatan = pembayaran lunas; yang sudah di-refund tidak dihitung, refund gagal (uang tidak kembali) tetap dihitung
const revenue = (from, to = 9e15) => one(`SELECT COALESCE(SUM(p.amount),0) total,COUNT(*) n FROM payment p JOIN booking b ON b.id=p.booking_id WHERE p.status IN ('paid','refund_failed') AND COALESCE(p.paid_at,b.created_at)>=? AND COALESCE(p.paid_at,b.created_at)<?`, from, to);
const periodStart = p => { const t = dayStart(now()); return { day: t, week: t - 6 * 864e5, month: t - 29 * 864e5, all: 0 }[p]; };
route('GET', '/api/admin/revenue', 2, () => { const t = dayStart(now()), first = one('SELECT MIN(created_at) m FROM booking').m;
  return { today: revenue(t), week: revenue(t - 6 * 864e5), month: revenue(t - 29 * 864e5), all: revenue(0), first_booking: first, first_date: first ? ymd(first) : null,
    daily: [6, 5, 4, 3, 2, 1, 0].map(i => ({ date: ymd(t - i * 864e5), ...revenue(t - i * 864e5, t - (i - 1) * 864e5) })) }; });
route('GET', '/api/admin/customers', 2, () => q(`SELECT u.id,u.name,u.email,u.phone,(SELECT COUNT(*) FROM booking b WHERE b.user_id=u.id) bookings,
  (SELECT COALESCE(SUM(p.amount),0) FROM payment p JOIN booking b ON b.id=p.booking_id WHERE b.user_id=u.id AND p.status IN ('paid','refund_failed')) spent,
  (SELECT COUNT(*) FROM photo ph JOIN session s ON s.id=ph.session_id JOIN booking b ON b.id=s.booking_id WHERE b.user_id=u.id) photos FROM user u ORDER BY u.id DESC`));
const custOr404 = id => one('SELECT id,name,email,phone FROM user WHERE id=?', id) || bad('Customer tidak ditemukan', 404);
route('PATCH', '/api/admin/customers/:id', 2, ({ params, body }) => saveProfile(custOr404(params.id).id, body));
route('GET', '/api/admin/customers/:id/bookings', 2, ({ params }) => { const u = custOr404(params.id);
  return { customer: u, bookings: q(`SELECT b.id,b.status,b.amount,b.subtotal,b.main_disc,b.created_at,pk.name package,st.name studio,s.slot,p.status pay_status,p.method,p.paid_at
    FROM booking b JOIN package pk ON pk.id=b.package_id JOIN session s ON s.booking_id=b.id JOIN studio st ON st.id=s.studio_id LEFT JOIN payment p ON p.booking_id=b.id WHERE b.user_id=? ORDER BY b.id DESC`, u.id) }; });
route('GET', '/api/admin/customers/:id/photos', 2, ({ params }) => { const u = custOr404(params.id);
  return { customer: u, photos: q('SELECT ph.id,ph.taken_at,ph.fav,ph.sel,ph.session_id FROM photo ph JOIN session s ON s.id=ph.session_id JOIN booking b ON b.id=s.booking_id WHERE b.user_id=? ORDER BY ph.id DESC LIMIT 500', u.id) }; });
route('GET', '/api/admin/photos/:id/image', 2, ({ params, res }) => { const p = one('SELECT img_url FROM photo WHERE id=?', params.id) || bad('Foto tidak ditemukan', 404);
  res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('Cache-Control', 'private, max-age=600'); return { raw: fs.readFileSync(path.join(UP, p.img_url)) }; });
route('DELETE', '/api/admin/customers/:id', 2, ({ params }) => { const u = custOr404(params.id), sub = '(SELECT s.id FROM session s JOIN booking b ON b.id=s.booking_id WHERE b.user_id=?)';
  const files = q(`SELECT img_url FROM photo WHERE session_id IN ${sub}`, u.id);
  tx(() => { run(`DELETE FROM photo WHERE session_id IN ${sub}`, u.id); run(`DELETE FROM staff_log WHERE session_id IN ${sub}`, u.id); run('DELETE FROM session WHERE booking_id IN (SELECT id FROM booking WHERE user_id=?)', u.id);
    run('DELETE FROM payment WHERE booking_id IN (SELECT id FROM booking WHERE user_id=?)', u.id); run('DELETE FROM booking WHERE user_id=?', u.id);
    run('DELETE FROM password_reset WHERE user_id=?', u.id); run('DELETE FROM user WHERE id=?', u.id); });
  rmFiles(files); return { ok: true, photos_deleted: files.length }; });
// rekapitulasi operasional: omset kotor (pendapatan booking + pemasukan lain) dikurangi biaya = omset bersih
const opsBody = b => { const label = String(b.label || '').trim(), amount = +b.amount; if (!label || !['biaya', 'pemasukan'].includes(b.kind) || !Number.isInteger(amount) || amount < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) bad('Data rekap tidak valid (tanggal, nama, jenis, nominal)'); return { label, amount, kind: b.kind, date: b.date, note: String(b.note || '').slice(0, 200) }; };
route('GET', '/api/admin/ops', 2, ({ query }) => { const per = ['day', 'week', 'month', 'all'].includes(query.period) ? query.period : 'month', from = periodStart(per), fd = from ? ymd(from) : '0000-00-00';
  const items = q('SELECT * FROM ops_item WHERE date>=? ORDER BY date DESC,id DESC', fd), sum = k => items.filter(i => i.kind === k).reduce((a, i) => a + i.amount, 0), rev = revenue(from).total, other = sum('pemasukan'), cost = sum('biaya');
  return { period: per, from: fd, items, booking_revenue: rev, other_income: other, gross: rev + other, costs: cost, net: rev + other - cost }; });
route('POST', '/api/admin/ops', 2, ({ body }) => { const o = opsBody(body); return { id: +run('INSERT INTO ops_item(date,label,kind,amount,note) VALUES(?,?,?,?,?)', o.date, o.label, o.kind, o.amount, o.note).lastInsertRowid }; });
route('PATCH', '/api/admin/ops/:id', 2, ({ params, body }) => { one('SELECT 1 FROM ops_item WHERE id=?', params.id) || bad('Item tidak ditemukan', 404); const o = opsBody(body); run('UPDATE ops_item SET date=?,label=?,kind=?,amount=?,note=? WHERE id=?', o.date, o.label, o.kind, o.amount, o.note, params.id); return { ok: true }; });
route('DELETE', '/api/admin/ops/:id', 2, ({ params }) => { run('DELETE FROM ops_item WHERE id=?', params.id); return { ok: true }; });
// paket
const pkgBody = b => { const name = String(b.name || '').trim(), price = +b.price, pc = +b.photo_count, dur = +b.dur; if (!name || !Number.isInteger(price) || price < 0 || !Number.isInteger(pc) || pc < 1 || !Number.isInteger(dur) || dur < 1) bad('Data paket tidak valid (nama, harga, jumlah foto, durasi)'); return { name, price, pc, dur, ss: String(b.strip_size || '').trim(), sm: String(b.strip_material || '').trim() }; };
const uniq = (fn) => { try { return fn(); } catch (e) { if (/UNIQUE/.test(e.message)) bad('Nama sudah dipakai', 409); throw e; } };
route('GET', '/api/admin/packages', 2, () => q('SELECT * FROM package ORDER BY active DESC,price,id'));
route('POST', '/api/admin/packages', 2, ({ body }) => { const p = pkgBody(body); return uniq(() => ({ id: +run('INSERT INTO package(name,price,photo_count,strip_size,strip_material,dur,active) VALUES(?,?,?,?,?,?,1)', p.name, p.price, p.pc, p.ss, p.sm, p.dur).lastInsertRowid })); });
route('PATCH', '/api/admin/packages/:id', 2, ({ params, body }) => { const cur = one('SELECT * FROM package WHERE id=?', params.id) || bad('Paket tidak ditemukan', 404); const p = pkgBody({ ...cur, ...body });
  const act = 'active' in body ? (body.active ? 1 : 0) : cur.active; if (!act && cur.active && one('SELECT COUNT(*) c FROM package WHERE active!=0').c <= 1) bad('Minimal satu paket harus aktif', 409);
  uniq(() => run('UPDATE package SET name=?,price=?,photo_count=?,strip_size=?,strip_material=?,dur=?,active=? WHERE id=?', p.name, p.price, p.pc, p.ss, p.sm, p.dur, act, cur.id)); return { ok: true }; }); // harga baru hanya berlaku untuk booking berikutnya
route('DELETE', '/api/admin/packages/:id', 2, ({ params }) => { const cur = one('SELECT * FROM package WHERE id=?', params.id) || bad('Paket tidak ditemukan', 404);
  if (cur.active && one('SELECT COUNT(*) c FROM package WHERE active!=0').c <= 1) bad('Minimal satu paket harus aktif', 409);
  if (one('SELECT 1 FROM booking WHERE package_id=?', cur.id)) { run('UPDATE package SET active=0 WHERE id=?', cur.id); return { ok: true, deactivated: true }; } run('DELETE FROM package WHERE id=?', cur.id); return { ok: true, deactivated: false }; });
// diskon utama (persen untuk semua paket)
route('GET', '/api/admin/discount', 2, () => ({ pct: +getSet('main_discount_pct') || 0, label: getSet('main_discount_label') || '' }));
route('PUT', '/api/admin/discount', 2, ({ body }) => { const pct = +body.pct; if (!Number.isInteger(pct) || pct < 0 || pct > 100) bad('Diskon utama harus 0-100%'); run('UPDATE setting SET value=? WHERE key=?', String(pct), 'main_discount_pct'); run('UPDATE setting SET value=? WHERE key=?', String(body.label || '').slice(0, 60), 'main_discount_label'); return { ok: true }; });
// ---- admin: studio, properti, pose, booking, transaksi, media ----
const int = (v, min = 0) => { const n = +v; if (!Number.isInteger(n) || n < min) bad('Angka tidak valid'); return n; };
const mediaUrl = v => { v = String(v || '').trim(); if (v && !/^(\/(img|media)\/[\w.\-]+|https?:\/\/[^\s'"()<>\\]+)$/.test(v)) bad('URL gambar tidak valid'); return v || null; };
route('POST', '/api/admin/media', 2, ({ body }) => { const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.data || ''); if (!m) bad('Gambar harus JPEG/PNG/WebP'); const buf = Buffer.from(m[2], 'base64'); if (buf.length > 3e6) bad('Gambar maksimal 3 MB', 413);
  fs.mkdirSync(MEDIA, { recursive: true }); const f = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`; fs.writeFileSync(path.join(MEDIA, f), buf); return { url: '/media/' + f }; });
const studioBody = b => { const name = String(b.name || '').trim(); if (!name) bad('Nama studio wajib diisi'); // status tidak diterima: diturunkan dari slot kosong (withStatus)
  return { name, description: String(b.description || '').slice(0, 500), price: int(b.price || 0), pr: int(b.people_range_id, 1), br: int(b.budget_range_id, 1), img: mediaUrl(b.img) }; };
const nameFree = (name, id = 0) => { if (one('SELECT 1 FROM studio WHERE lower(trim(name))=lower(?) AND deleted_at IS NULL AND id!=?', name, id)) bad('Nama studio sudah dipakai', 409); }; // unik di antara studio yang belum dihapus
const liveStudio = id => one('SELECT * FROM studio WHERE id=? AND deleted_at IS NULL', id) || bad('Studio tidak ditemukan', 404);
// dampak penghapusan studio: sesinya ikut terhapus, booking aktif dibatalkan, yang terbayar di-refund
const sessCount = sid => one('SELECT COUNT(*) c FROM studio_session WHERE studio_id=? AND deleted_at IS NULL', sid).c;
const studioImpact = sid => { const act = studioBookings(sid, ACTIVE), paid = act.filter(b => b.status === 'Terbayar'); return { act, impact: { sessions: sessCount(sid), active_bookings: act.length, paid_bookings: paid.length, refund_total: paid.reduce((a, b) => a + b.amount, 0) } }; };
route('GET', '/api/admin/studios', 2, () => { expireStale(); return q('SELECT * FROM studio WHERE deleted_at IS NULL ORDER BY id').map(withStatus).map(s => { const { impact } = studioImpact(s.id); return { ...s, active_bookings: impact.active_bookings, bookings: studioBookings(s.id, `b.status!='Dibatalkan'`).length, sessions: impact.sessions, impact }; }); }); // bookings = riwayat tidak batal });
route('POST', '/api/admin/studios', 2, ({ body }) => { const s = studioBody(body); if (!one('SELECT 1 FROM people_range WHERE id=?', s.pr) || !one('SELECT 1 FROM budget_range WHERE id=?', s.br)) bad('Rentang tidak valid'); nameFree(s.name);
  return { id: +run('INSERT INTO studio(name,description,price,people_range_id,budget_range_id,img) VALUES(?,?,?,?,?,?)', s.name, s.description, s.price, s.pr, s.br, s.img || '/img/studio-2.jpg').lastInsertRowid }; });
route('PATCH', '/api/admin/studios/:id', 2, ({ params, body }) => { const cur = liveStudio(params.id), s = studioBody({ ...cur, ...body }); if (s.name.toLowerCase() !== String(cur.name || '').trim().toLowerCase()) nameFree(s.name, cur.id); // nama tidak berubah: tidak dicek ulang
  run('UPDATE studio SET name=?,description=?,price=?,people_range_id=?,budget_range_id=?,img=? WHERE id=?', s.name, s.description, s.price, s.pr, s.br, s.img || cur.img, cur.id); return { ok: true }; });
// hapus studio = soft delete: tanpa ?confirm=1 dan ada booking aktif -> 409 + dampak; setelah konfirmasi booking aktif dibatalkan + refund 100% + email ke customer
route('DELETE', '/api/admin/studios/:id', 2, ({ params, query }) => { expireStale(); const st = liveStudio(params.id);
  if (one('SELECT COUNT(*) c FROM studio WHERE deleted_at IS NULL').c <= 1) bad('Minimal satu studio harus ada', 409);
  q(`SELECT x.* FROM session x JOIN booking b ON b.id=x.booking_id LEFT JOIN studio_session ss ON ss.id=b.studio_session_id WHERE (x.studio_id=? OR ss.studio_id=?) AND x.status='Aktif'`, st.id, st.id).forEach(left); // sesi yang waktunya habis -> Selesai (biasanya baru terjadi saat customer membuka halaman sesi)
  if (studioBookings(st.id, `b.status='Sesi Berjalan'`).length) bad('Masih ada sesi yang sedang berlangsung', 409);
  const { act, impact } = studioImpact(st.id); if (act.length && query.confirm !== '1') bad('Konfirmasi diperlukan', 409, { needs_confirm: true, impact });
  let refunded = 0, failed = 0; for (const b of act) { const r = cancelWithRefund(b, 'Studio dihapus admin', '', true).refund; if (r.state === 'refunded') refunded++; else if (r.state === 'failed') failed++; notifyCancel(b, r, "studio tersebut dihapus oleh admin"); } // cancelWithRefund punya transaksi sendiri
  tx(() => { const t = now(); run('UPDATE studio SET deleted_at=? WHERE id=?', t, st.id); run(`UPDATE studio_session SET deleted_at=?,status='UNAVAILABLE' WHERE studio_id=? AND deleted_at IS NULL`, t, st.id); }); return { ok: true, cancelled: act.length, refunded, refund_failed: failed }; });
// ---- sesi studio (dibuat admin) ----
// waktu dikirim sebagai tanggal + HH:MM WIB, disimpan epoch ms; sesi tidak boleh tumpang tindih [mulai, selesai) dengan sesi lain di studio yang sama
const wibMs = (d, t) => Date.parse(`${d}T${t}:00Z`) - TZ * 60000, hm = t => new Date(t + TZ * 60000).toISOString().slice(11, 16), OVERLAP = 'Sesi bertabrakan dengan sesi lain pada studio ini';
const sessBookings = id => q(`SELECT b.* FROM booking b WHERE b.studio_session_id=? AND ${ACTIVE} ORDER BY b.id`, id);
const syncSessStatus = id => { const st = one(`SELECT 1 FROM booking b WHERE b.studio_session_id=? AND (${ACTIVE} OR b.status='Sesi Berjalan')`, id) ? 'UNAVAILABLE' : 'AVAILABLE'; run('UPDATE studio_session SET status=? WHERE id=? AND status!=? AND deleted_at IS NULL', st, id, st); }; // UNAVAILABLE selama terisi booking aktif atau yang sedang berlangsung
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(Date.parse(d + 'T00:00:00Z')).toISOString().slice(0, 10) === d; // tolak tanggal yang tidak ada (mis. 30 Februari)
const timeoutSess = id => q(`SELECT x.* FROM session x JOIN booking b ON b.id=x.booking_id WHERE b.studio_session_id=? AND x.status='Aktif'`, id).forEach(left); // sesi foto yang waktunya habis -> Selesai
const runningSess = id => { timeoutSess(id);
  if (one(`SELECT 1 FROM booking WHERE studio_session_id=? AND status='Sesi Berjalan'`, id)) bad('Masih ada sesi yang sedang berlangsung', 409); };
const sessImpact = id => { const act = sessBookings(id), paid = act.filter(b => b.status === 'Terbayar'), cs = act.map(b => one('SELECT name FROM user WHERE id=?', b.user_id).name);
  return { act, impact: { active_bookings: act.length, paid_bookings: paid.length, refund_total: paid.reduce((a, b) => a + b.amount, 0), customers: [...new Set(cs)] } }; };
const sessOutAdmin = r => { const b = one(`SELECT b.id,b.status,u.name customer FROM booking b JOIN user u ON u.id=b.user_id WHERE b.studio_session_id=? AND b.status!='Dibatalkan' ORDER BY ${ACTIVE} DESC,b.id DESC`, r.id);
  return { id: r.id, studio_id: r.studio_id, start_time: r.start_time, end_time: r.end_time, date: ymd(r.start_time), start: hm(r.start_time), end: hm(r.end_time), status: r.status, past: r.start_time <= now(), booking: b || null, impact: sessImpact(r.id).impact }; };
const sessBody = b => { const d = String(b.date || ''), s = String(b.start || ''), e = String(b.end || ''), T = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!isDate(d) || !T.test(s) || !T.test(e)) bad('Tanggal (YYYY-MM-DD) atau jam (HH:MM) sesi tidak valid');
  const st = wibMs(d, s), en = wibMs(d, e); if (st <= now()) bad('Waktu mulai sudah lewat'); if (st >= en) bad('Waktu mulai harus lebih awal dari waktu selesai'); return { st, en }; };
const clash = (sid, st, en, self = 0) => !!one('SELECT 1 FROM studio_session WHERE studio_id=? AND deleted_at IS NULL AND start_time<? AND end_time>? AND id!=?', sid, en, st, self);
const liveSess = id => one('SELECT * FROM studio_session WHERE id=? AND deleted_at IS NULL', id) || bad('Sesi tidak ditemukan', 404);
route('GET', '/api/admin/studios/:id/sessions', 2, ({ params, query }) => { expireStale(); const st = liveStudio(params.id); let from = -9e15, to = 9e15;
  if (query.date) { if (!isDate(query.date)) bad('Tanggal tidak valid'); from = wibMs(query.date, '00:00'); to = from + 864e5; }
  else if (query.month) { const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(query.month); if (!m) bad('Bulan tidak valid'); from = Date.UTC(+m[1], +m[2] - 1, 1) - TZ * 60000; to = Date.UTC(+m[1], +m[2], 1) - TZ * 60000; }
  const rows = q('SELECT * FROM studio_session WHERE studio_id=? AND deleted_at IS NULL AND start_time>=? AND start_time<? ORDER BY start_time,id', st.id, from, to);
  rows.forEach(r => { timeoutSess(r.id); syncSessStatus(r.id); }); return rows.map(r => sessOutAdmin(one('SELECT * FROM studio_session WHERE id=?', r.id))); }); // termasuk sesi terisi & yang sudah lewat (SR-08-02)
// tambah sesi; repeat 1-30 = tanggal berturut-turut dengan jam sama (tombol "Berulang"), hari yang bertabrakan dilewati
route('POST', '/api/admin/studios/:id/sessions', 2, ({ params, body }) => { const st = liveStudio(params.id), v = sessBody(body), n = body.repeat === undefined || body.repeat === null || body.repeat === '' ? 1 : +body.repeat;
  if (!Number.isInteger(n) || n < 1 || n > 30) bad('Jumlah hari berulang harus 1-30');
  return tx(() => { const created = [], skipped = [];
    for (let i = 0; i < n; i++) { const a = v.st + i * 864e5, z = v.en + i * 864e5; if (clash(st.id, a, z)) { skipped.push(ymd(a)); continue; } created.push(+run(`INSERT INTO studio_session(studio_id,start_time,end_time,status) VALUES(?,?,?,'AVAILABLE')`, st.id, a, z).lastInsertRowid); }
    if (!created.length) bad(n > 1 ? 'Semua tanggal bertabrakan dengan sesi lain pada studio ini' : OVERLAP, 409);
    return { created: created.map(id => sessOutAdmin(one('SELECT * FROM studio_session WHERE id=?', id))), skipped }; }); });
// ubah sesi: sesi yang sudah lewat ditolak; ada booking aktif -> 409 + dampak, setelah ?confirm=1 disimpan + email jadwal baru ke customer
// (slot tetap booking di tabel session tidak dipindah: customer belum membooking sesi studio)
route('PATCH', '/api/admin/sessions/:id', 2, ({ params, body, query }) => { expireStale(); const ss = liveSess(params.id); if (ss.start_time <= now()) bad('Sesi yang sudah lewat tidak dapat diubah'); runningSess(ss.id);
  const v = sessBody({ date: ymd(ss.start_time), start: hm(ss.start_time), end: hm(ss.end_time), ...body }); if (clash(ss.studio_id, v.st, v.en, ss.id)) bad(OVERLAP, 409);
  if (v.st === ss.start_time && v.en === ss.end_time) return { ...sessOutAdmin(ss), notified: 0 };
  const { act, impact } = sessImpact(ss.id); if (act.length && query.confirm !== '1') bad('Konfirmasi diperlukan', 409, { needs_confirm: true, impact });
  run('UPDATE studio_session SET start_time=?,end_time=? WHERE id=?', v.st, v.en, ss.id); syncSessStatus(ss.id); const stn = one('SELECT name FROM studio WHERE id=?', ss.studio_id).name, w = (a, z) => `${ymd(a)} ${hm(a)}-${hm(z)} WIB`;
  for (const b of act) notifyCustomer(b.id, `Jadwal booking #${b.id} diubah`, `<p>Admin mengubah jadwal sesi booking #${b.id} di <b>${esc(stn)}</b> menjadi <b>${w(v.st, v.en)}</b> (sebelumnya ${w(ss.start_time, ss.end_time)}).</p><p>Hubungi kami bila jadwal baru tidak sesuai.</p>`);
  return { ...sessOutAdmin(one('SELECT * FROM studio_session WHERE id=?', ss.id)), notified: act.length }; }); // notified = jumlah booking yang diberi tahu lewat email
// hapus sesi = soft delete: booking yang sedang berlangsung memblokir; booking aktif -> 409 + dampak, setelah ?confirm=1 dibatalkan + refund 100% + email
route('DELETE', '/api/admin/sessions/:id', 2, ({ params, query }) => { expireStale(); const ss = liveSess(params.id); runningSess(ss.id);
  const { act, impact } = sessImpact(ss.id); if (act.length && query.confirm !== '1') bad('Konfirmasi diperlukan', 409, { needs_confirm: true, impact });
  let refunded = 0, failed = 0; for (const b of act) { const r = cancelWithRefund(b, 'Sesi dihapus admin', '', true).refund; if (r.state === 'refunded') refunded++; else if (r.state === 'failed') failed++; notifyCancel(b, r, 'sesi tersebut dihapus oleh admin'); }
  tx(() => run(`UPDATE studio_session SET deleted_at=?,status='UNAVAILABLE' WHERE id=?`, now(), ss.id)); return { ok: true, cancelled: act.length, refunded, refund_failed: failed }; });
// hapus banyak sesi satu studio: { ids: [...] } (pilih beberapa sesi) atau { date, start, end, repeat } (hapus berulang: sesi yang seluruhnya berada di
// rentang jam itu pada tanggal itu dan repeat-1 hari berikutnya, padanan tombol "Berulang" saat menambah). Selalu 409 needs_confirm + dampak dulu
// (jumlah sesi, tanggal, booking aktif), baru dihapus dengan ?confirm=1; sesi yang sedang berlangsung dilewati; booking aktif dibatalkan + refund 100% + email
const bulkSess = (sid, b) => { if (Array.isArray(b.ids)) { const ids = [...new Set(b.ids.map(Number))]; if (!ids.length || ids.length > 500 || !ids.every(i => Number.isInteger(i) && i > 0)) bad('Daftar sesi tidak valid');
    return q(`SELECT * FROM studio_session WHERE studio_id=? AND deleted_at IS NULL AND id IN (${ids.map(() => '?').join()}) ORDER BY start_time,id`, sid, ...ids); }
  const d = String(b.date || ''), s = String(b.start || ''), e = String(b.end || ''), T = /^([01]\d|2[0-3]):[0-5]\d$/, n = b.repeat === undefined || b.repeat === null || b.repeat === '' ? 1 : +b.repeat;
  if (!isDate(d) || !T.test(s) || !T.test(e)) bad('Tanggal (YYYY-MM-DD) atau jam (HH:MM) sesi tidak valid'); if (s >= e) bad('Waktu mulai harus lebih awal dari waktu selesai');
  if (!Number.isInteger(n) || n < 1 || n > 30) bad('Jumlah hari berulang harus 1-30'); const st = wibMs(d, s), en = wibMs(d, e), out = [];
  for (let i = 0; i < n; i++) out.push(...q('SELECT * FROM studio_session WHERE studio_id=? AND deleted_at IS NULL AND start_time>=? AND end_time<=? ORDER BY start_time,id', sid, st + i * 864e5, en + i * 864e5)); return out; };
route('POST', '/api/admin/studios/:id/sessions/delete', 2, ({ params, body, query }) => { expireStale(); const st = liveStudio(params.id), found = bulkSess(st.id, body || {});
  if (!found.length) bad(Array.isArray((body || {}).ids) ? 'Sesi tidak ditemukan' : 'Tidak ada sesi pada rentang tanggal dan jam itu', 404);
  found.forEach(r => timeoutSess(r.id)); const running = found.filter(r => one(`SELECT 1 FROM booking WHERE studio_session_id=? AND status='Sesi Berjalan'`, r.id)), list = found.filter(r => !running.includes(r));
  if (!list.length) bad(found.length > 1 ? 'Semua sesi itu sedang berlangsung' : 'Masih ada sesi yang sedang berlangsung', 409);
  const per = list.map(r => sessImpact(r.id)), act = per.flatMap(p => p.act), paid = act.filter(b => b.status === 'Terbayar');
  const impact = { sessions: list.length, dates: [...new Set(list.map(r => ymd(r.start_time)))], running: running.length, active_bookings: act.length, paid_bookings: paid.length, refund_total: paid.reduce((a, b) => a + b.amount, 0), customers: [...new Set(per.flatMap(p => p.impact.customers))] };
  if (query.confirm !== '1') bad('Konfirmasi diperlukan', 409, { needs_confirm: true, impact });
  let refunded = 0, failed = 0; for (const b of act) { const r = cancelWithRefund(b, 'Sesi dihapus admin', '', true).refund; if (r.state === 'refunded') refunded++; else if (r.state === 'failed') failed++; notifyCancel(b, r, 'sesi tersebut dihapus oleh admin'); }
  tx(() => { const t = now(); for (const r of list) run(`UPDATE studio_session SET deleted_at=?,status='UNAVAILABLE' WHERE id=?`, t, r.id); });
  return { ok: true, deleted: list.length, skipped_running: running.length, cancelled: act.length, refunded, refund_failed: failed }; });
const CATS = ['Background', 'Topi', 'Rompi', 'Kalung', 'Kacamata', 'Lainnya'];
// properti milik satu studio yang belum dihapus; nama unik per studio (tanpa beda huruf besar/spasi), nama sama di studio lain boleh
const propBody = (b, id = 0) => { const name = String(b.name || '').trim(); if (!name || !CATS.includes(b.category)) bad('Nama dan kategori wajib diisi');
  const st = Number.isInteger(+b.studio_id) && one('SELECT id FROM studio WHERE id=? AND deleted_at IS NULL', +b.studio_id); if (!st) bad('Studio wajib dipilih');
  if (one('SELECT 1 FROM property WHERE studio_id=? AND lower(trim(name))=lower(?) AND id!=?', st.id, name, id)) bad('Properti dengan nama ini sudah ada di studio ini', 409);
  return { name, category: b.category, type: b.category === 'Background' ? 'background' : 'accessory', qty: int(b.qty ?? 1), img: mediaUrl(b.img), studio_id: st.id }; };
route('GET', '/api/admin/properties', 2, () => q('SELECT p.id,p.name,p.type,p.category,p.qty,p.img,p.studio_id,s.name studio_name FROM property p JOIN studio s ON s.id=p.studio_id AND s.deleted_at IS NULL ORDER BY p.img IS NULL,p.id')); // properti studio yang dihapus disembunyikan
route('POST', '/api/admin/properties', 2, ({ body }) => { const p = propBody(body); return { id: +run('INSERT INTO property(name,type,qty,category,img,studio_id) VALUES(?,?,?,?,?,?)', p.name, p.type, p.qty, p.category, p.img, p.studio_id).lastInsertRowid }; });
route('PATCH', '/api/admin/properties/:id', 2, ({ params, body }) => { const cur = one('SELECT * FROM property WHERE id=?', params.id) || bad('Properti tidak ditemukan', 404); const p = propBody({ ...cur, ...body }, cur.id);
  run('UPDATE property SET name=?,type=?,qty=?,category=?,img=?,studio_id=? WHERE id=?', p.name, p.type, p.qty, p.category, 'img' in body ? p.img : cur.img, p.studio_id, cur.id); return { ok: true }; });
route('DELETE', '/api/admin/properties/:id', 2, ({ params }) => { run('DELETE FROM property WHERE id=?', params.id); return { ok: true }; });
// pose = foto contoh + jumlah orang (tanpa nama); foto wajib saat menambah, saat mengubah foto lama dipakai bila tidak dikirim
const poseBody = (b, cur = null) => { const pr = b.people_range_id ?? cur?.people_range_id; if (!one('SELECT 1 FROM people_range WHERE id=?', pr)) bad('Jumlah orang wajib dipilih');
  const img = mediaUrl(b.img ?? b.img_url) || cur?.img_url; if (!img) bad('Foto pose wajib diunggah'); return { img, pr: int(pr, 1) }; };
route('GET', '/api/admin/poses', 2, () => q('SELECT id,img_url,people_range_id FROM pose ORDER BY people_range_id,id'));
route('POST', '/api/admin/poses', 2, ({ body }) => { const p = poseBody(body); return { id: +run('INSERT INTO pose(img_url,people_range_id) VALUES(?,?)', p.img, p.pr).lastInsertRowid }; });
route('PATCH', '/api/admin/poses/:id', 2, ({ params, body }) => { const cur = one('SELECT * FROM pose WHERE id=?', params.id) || bad('Pose tidak ditemukan', 404); const p = poseBody(body, cur); run('UPDATE pose SET img_url=?,people_range_id=? WHERE id=?', p.img, p.pr, cur.id); return { ok: true }; });
route('DELETE', '/api/admin/poses/:id', 2, ({ params }) => { run('DELETE FROM pose WHERE id=?', params.id); return { ok: true }; });
route('GET', '/api/admin/bookings', 2, ({ query }) => { expireStale(); const st = query.status || '', term = '%' + String(query.q || '').toLowerCase() + '%';
  return q(`SELECT b.id,b.status,b.amount,b.created_at,b.cancel_reason,b.checked_in_at,u.name customer,u.email,pk.name package,st.name studio,s.slot,p.status pay_status,p.method FROM booking b JOIN user u ON u.id=b.user_id JOIN package pk ON pk.id=b.package_id JOIN session s ON s.booking_id=b.id
    JOIN studio st ON st.id=s.studio_id LEFT JOIN payment p ON p.booking_id=b.id WHERE (?='' OR b.status=?) AND (lower(u.name) LIKE ? OR lower(u.email) LIKE ? OR lower(st.name) LIKE ?) ORDER BY b.id DESC LIMIT 500`, st, st, term, term, term); });
route('POST', '/api/admin/bookings/:id/cancel', 2, ({ params, body }) => { const b = one('SELECT * FROM booking WHERE id=?', params.id) || bad('Booking tidak ditemukan', 404); if (!['Menunggu Pembayaran', 'Terbayar'].includes(b.status)) bad('Booking tidak dapat dibatalkan', 409);
  return cancelWithRefund(b, 'Dibatalkan admin', String(body.detail || '').slice(0, 300), true); }); // admin selalu me-refund
// ---- booking oleh admin: detail (SR-14-04), hapus (US-16), ubah paket & status (US-15) ----
// label di email mengikuti rancangan revisi (sama dengan statusLabel di frontend/js/models/booking.js); nilai yang disimpan tidak berubah
const statusLabel = s => ({ Terbayar: 'Akan Datang', 'Sesi Berjalan': 'Berlangsung' })[s] || s;
const BSTATUS = ['Menunggu Pembayaran', 'Terbayar', 'Sesi Berjalan', 'Selesai', 'Dibatalkan'], NEXT = { 'Menunggu Pembayaran': ['Dibatalkan'], 'Terbayar': ['Sesi Berjalan', 'Selesai', 'Dibatalkan'], 'Sesi Berjalan': ['Selesai'] }; // transisi status oleh admin: hanya maju, tidak memutar balik sesi foto
const bookOr404 = id => { const s = one(`SELECT * FROM session WHERE booking_id=? AND status='Aktif'`, id); if (s) left(s); const b = one('SELECT * FROM booking WHERE id=?', id) || bad('Booking tidak ditemukan', 404); if (s && b.studio_session_id) syncSessStatus(b.studio_session_id); return b; }; // sesi foto yang waktunya habis -> Selesai dulu
const delImpact = b => { const p = one('SELECT status,amount FROM payment WHERE booking_id=?', b.id); return { status: b.status, paid: p.status === 'paid', refund_amount: p.status === 'paid' ? p.amount : 0 }; };
const delBlock = b => ['Sesi Berjalan', 'Selesai'].includes(b.status) ? 'Booking yang sedang/sudah berlangsung tidak dapat dihapus' : one(`SELECT 1 FROM payment WHERE booking_id=? AND status='refund_failed'`, b.id) ? (REASONS.includes(b.cancel_reason) ? 'Refund gagal karena pembatalan mendadak (dana tercatat sebagai pendapatan), booking tidak dapat dihapus' : 'Refund gagal belum ditindaklanjuti, booking tidak dapat dihapus') : null;
const bookDetail = b => { const o = bookOut(b), u = one('SELECT name,email,phone FROM user WHERE id=?', b.user_id), p = one('SELECT * FROM payment WHERE booking_id=?', b.id), ss = b.studio_session_id ? one('SELECT * FROM studio_session WHERE id=?', b.studio_session_id) : null;
  return { ...o, customer: u, studio_name: one('SELECT name FROM studio WHERE id=?', o.studio).name, package_name: one('SELECT name FROM package WHERE id=?', b.package_id).name, slot: o.date, created_at: b.created_at, cancel_detail: b.cancel_detail, studio_session_id: b.studio_session_id,
    studio_session: ss ? { id: ss.id, date: ymd(ss.start_time), start: hm(ss.start_time), end: hm(ss.end_time), deleted: !!ss.deleted_at } : null, payment: { status: p.status, method: p.method, amount: p.amount, paid_at: p.paid_at, refunded_at: p.refunded_at, expire_at: p.expire_at },
    invoice: invNo(b), items_price: o.subtotal - o.studio_fee, // harga paket dari nilai tersimpan saat booking (harga paket bisa berubah sesudahnya)
    packages: b.status === 'Menunggu Pembayaran' ? q('SELECT id,name,price FROM package WHERE active!=0 ORDER BY price,id') : [], allowed: NEXT[b.status] || [], delete_block: delBlock(b), impact: delImpact(b), checked_in_at: b.checked_in_at || null, checkin_block: checkinBlock(b) }; };
route('GET', '/api/admin/bookings/:id', 2, ({ params }) => { expireStale(); return bookDetail(bookOr404(params.id)); });
// hapus booking: selalu minta konfirmasi (status + dana refund); terbayar -> refund 100% dulu, bila gagal booking dipertahankan (Dibatalkan + refund gagal) untuk ditindaklanjuti manual
const purgeBooking = b => { // status yang boleh dihapus tidak pernah punya foto; baris foto ikut dibersihkan hanya untuk berjaga
  const s = one('SELECT id FROM session WHERE booking_id=?', b.id), files = s ? q('SELECT img_url FROM photo WHERE session_id=?', s.id) : [];
  tx(() => { if (s) { run('DELETE FROM photo WHERE session_id=?', s.id); run('DELETE FROM staff_log WHERE session_id=?', s.id); } run('DELETE FROM session WHERE booking_id=?', b.id); run('DELETE FROM payment WHERE booking_id=?', b.id); run('DELETE FROM booking WHERE id=?', b.id); if (b.studio_session_id) syncSessStatus(b.studio_session_id); }); rmFiles(files); };
route('DELETE', '/api/admin/bookings/:id', 2, ({ params, query }) => { expireStale(); const b = bookOr404(params.id), blk = delBlock(b); if (blk) bad(blk, 409);
  if (query.confirm !== '1') bad('Konfirmasi diperlukan', 409, { needs_confirm: true, impact: delImpact(b) });
  const active = ['Menunggu Pembayaran', 'Terbayar'].includes(b.status); let r = { state: 'none', amount: 0 };
  if (b.status === 'Terbayar') { r = cancelWithRefund(b, 'Dihapus admin', '', true).refund; // transaksi sendiri, di luar tx
    if (r.state !== 'refunded') { if (b.studio_session_id) syncSessStatus(b.studio_session_id); notifyCancel(b, r, 'booking tersebut dihapus oleh admin');
      return { ok: false, kept: true, refund: 'failed', refund_amount: r.amount, message: 'Refund gagal: booking dipertahankan sebagai Dibatalkan untuk ditindaklanjuti manual' }; } }
  const send = active ? prepDel(b, r) : null; purgeBooking(b); if (send) send(); return { ok: true, deleted: true, refund: r.state, refund_amount: r.amount }; });
// ubah booking oleh admin: paket (hanya belum dibayar, dihitung ulang dengan quote) lalu status (hanya maju, NEXT); satu email ringkasan ke customer
route('PATCH', '/api/admin/bookings/:id', 2, ({ params, body }) => { expireStale(); const b = bookOr404(params.id), hasP = body.package_id !== undefined && body.package_id !== null && body.package_id !== '', hasS = !!body.status;
  if (!hasP && !hasS) bad('Tidak ada perubahan'); if (hasS && !BSTATUS.includes(body.status)) bad('Status booking tidak valid');
  const pk = hasP && +body.package_id !== b.package_id ? one('SELECT * FROM package WHERE id=?', body.package_id) : null, to = hasS && body.status !== b.status ? body.status : null;
  if (b.status === 'Dibatalkan') bad('Booking yang dibatalkan tidak dapat diubah', 409);
  if (hasP && +body.package_id !== b.package_id) { if (b.status !== 'Menunggu Pembayaran') bad('Paket hanya dapat diubah sebelum booking dibayar', 409); if (!pk || !pk.active) bad('Paket tidak valid'); }
  if (to && !(NEXT[b.status] || []).includes(to)) bad(`Status ${b.status} tidak dapat diubah menjadi ${to}`, 409);
  const lines = [];
  if (pk) { const s = one('SELECT * FROM session WHERE booking_id=?', b.id), x = quote(pk, one('SELECT * FROM studio WHERE id=?', s.studio_id));
    tx(() => { run('UPDATE booking SET package_id=?,amount=?,subtotal=?,main_disc=?,studio_fee=? WHERE id=?', pk.id, x.total, x.subtotal, x.mainDisc, x.studio_fee, b.id); run('UPDATE payment SET amount=? WHERE booking_id=?', x.total, b.id); });
    lines.push(`Paket diubah dari <b>${esc(one('SELECT name FROM package WHERE id=?', b.package_id).name)}</b> menjadi <b>${esc(pk.name)}</b>; total baru <b>${idr(x.total)}</b>.`); }
  let refund = null; const t = now();
  if (to === 'Dibatalkan') refund = cancelWithRefund(one('SELECT * FROM booking WHERE id=?', b.id), 'Dibatalkan admin', '', true).refund; // transaksi sendiri
  else if (to === 'Sesi Berjalan') startSession(b, t); // seperti Mulai Sesi di tablet studio, tanpa syarat check-in dan jam
  else if (to === 'Selesai') tx(() => { run(`UPDATE session SET status='Selesai',paused_at=NULL WHERE booking_id=?`, b.id); run(`UPDATE booking SET status='Selesai' WHERE id=?`, b.id); }); // seperti Akhiri Sesi di tablet studio
  if (to && b.studio_session_id) syncSessStatus(b.studio_session_id);
  const nb = one('SELECT * FROM booking WHERE id=?', b.id);
  if (refund) notifyCancel(nb, refund, 'dibatalkan oleh admin'); // pembatalan memakai email pembatalan (berisi refund)
  else if (to) lines.push(`Status booking diubah dari <b>${esc(statusLabel(b.status))}</b> menjadi <b>${esc(statusLabel(to))}</b>.`);
  if (!refund && lines.length) { const w = bookWhere(nb); notifyCustomer(b.id, `Booking #${b.id} diperbarui`, `<p>Admin memperbarui booking #${b.id} di <b>${esc(w.name)}</b> pada <b>${esc(w.slot)} WIB</b>:</p><ul>${lines.map(l => `<li>${l}</li>`).join('')}</ul><p>Hubungi kami bila ada yang tidak sesuai.</p>`); }
  return { ...bookDetail(nb), notified: !!(refund || lines.length), refund }; });
// ---- check-in (meja depan) dan sesi foto di tablet studio (Admin → Studio → ikon mata) ----
// check-in: booking Terbayar, pada hari sesi (WIB), sampai slot berakhir; Mulai Sesi di tablet: sudah check-in, paling awal 60 menit sebelum jam slot (startFrom)
// timer = min(mulai + durasi paket, akhir slot), jadi customer berikutnya tidak pernah tertunda
const checkinBlock = b => { if (b.checked_in_at) return 'Booking sudah check-in'; if (b.status !== 'Terbayar') return 'Hanya booking terbayar yang dapat check-in';
  const s = one('SELECT slot FROM session WHERE booking_id=?', b.id), t = now(); if (ymd(slotMs(s.slot)) !== ymd(t)) return 'Check-in hanya dapat dilakukan pada hari sesi';
  if (slotEnd(s.slot) <= t) return 'Waktu sesi sudah lewat'; return null; };
const startSession = (b, t = now()) => { const s = one('SELECT * FROM session WHERE booking_id=?', b.id), dur = one('SELECT dur FROM package WHERE id=?', b.package_id).dur * 60e3, z = slotEnd(s.slot);
  tx(() => { run(`UPDATE session SET status='Aktif',start_time=?,end_time=?,paused_at=NULL WHERE booking_id=?`, t, z > t ? Math.min(t + dur, z) : t + dur, b.id); run(`UPDATE booking SET status='Sesi Berjalan' WHERE id=?`, b.id); });
  if (b.studio_session_id) syncSessStatus(b.studio_session_id); };
const firstName = n => String(n || '').trim().split(/\s+/)[0]; // tablet ada di ruang studio: hanya nama depan
const liveOut = s => { const o = sessOut(s), b = one('SELECT b.package_id,u.name FROM booking b JOIN user u ON u.id=b.user_id WHERE b.id=?', s.booking_id), pk = one('SELECT id,name,photo_count,dur FROM package WHERE id=?', b.package_id);
  return { ...o, studio_id: s.studio_id, studio_name: one('SELECT name FROM studio WHERE id=?', s.studio_id).name, slot: s.slot, slot_end: slotEnd(s.slot), customer: firstName(b.name), package: pk }; };
// Mulai Sesi boleh sampai START_EARLY (60 menit) sebelum jam slot, tetapi tidak sebelum slot booking terbayar lain yang lebih awal di studio yang sama berakhir
const START_EARLY = 60 * 60e3, startFrom = s => { const from = slotMs(s.slot) - START_EARLY;
  return q(`SELECT x.slot FROM session x JOIN booking b ON b.id=x.booking_id WHERE x.studio_id=? AND x.booking_id<>? AND b.status='Terbayar'`, s.studio_id, s.booking_id)
    .map(r => r.slot).filter(sl => slotMs(sl) < slotMs(s.slot) && slotEnd(sl) > from).reduce((m, sl) => Math.max(m, slotEnd(sl)), from); };
const liveCard = (r, t) => { if (!r) return null; const from = startFrom({ slot: r.slot, studio_id: r.studio_id, booking_id: r.id });
  return { booking_id: r.id, customer: firstName(r.customer), package: r.package, slot: r.slot, time: hm(slotMs(r.slot)), end: hm(slotEnd(r.slot)), checked_in: !!r.checked_in_at, start_from: hm(from), can_start: !!r.checked_in_at && from <= t }; };
route('POST', '/api/admin/bookings/:id/checkin', 2, ({ params }) => { expireStale(); const b = bookOr404(params.id), blk = checkinBlock(b); if (blk) bad(blk, 409);
  run('UPDATE booking SET checked_in_at=? WHERE id=?', now(), b.id); return bookDetail(one('SELECT * FROM booking WHERE id=?', b.id)); });
// layar tablet: sesi yang sedang berjalan di studio ini, selain itu booking terawal yang sudah check-in dan slotnya belum berakhir, plus booking berikutnya hari ini
route('GET', '/api/admin/studios/:id/live', 2, ({ params }) => { expireStale(); const st = liveStudio(params.id), t = now(), studio = { id: st.id, name: st.name };
  q(`SELECT * FROM session WHERE studio_id=? AND status='Aktif'`, st.id).forEach(left);
  const cur = one(`SELECT * FROM session WHERE studio_id=? AND status='Aktif' ORDER BY start_time DESC`, st.id); if (cur) return { studio, state: 'running', session: liveOut(cur), now: t };
  const rows = q(`SELECT b.id,b.checked_in_at,x.slot,x.studio_id,u.name customer,pk.name package FROM booking b JOIN session x ON x.booking_id=b.id JOIN user u ON u.id=b.user_id JOIN package pk ON pk.id=b.package_id WHERE x.studio_id=? AND b.status='Terbayar'`, st.id)
    .filter(r => slotEnd(r.slot) > t && ymd(slotMs(r.slot)) === ymd(t)).sort((a, z) => slotMs(a.slot) - slotMs(z.slot));
  const ready = rows.find(r => r.checked_in_at); return { studio, state: ready ? 'ready' : 'idle', booking: liveCard(ready, t), next: liveCard(rows[0], t), now: t }; });
route('POST', '/api/admin/bookings/:id/start', 2, ({ params }) => { expireStale(); const b = bookOr404(params.id); if (b.status !== 'Terbayar') bad('Booking tidak dapat dimulai', 409); if (!b.checked_in_at) bad('Booking belum check-in', 409);
  const s = one('SELECT * FROM session WHERE booking_id=?', b.id), t = now(); { const from = startFrom(s); if (from > t) bad(`Sesi baru dapat dimulai pukul ${hm(from)}`, 409); } if (slotEnd(s.slot) <= t) bad('Waktu sesi sudah lewat', 409);
  q(`SELECT * FROM session WHERE studio_id=? AND status='Aktif'`, s.studio_id).forEach(left); if (one(`SELECT 1 FROM session WHERE studio_id=? AND status='Aktif'`, s.studio_id)) bad('Masih ada sesi yang sedang berlangsung di studio ini', 409);
  startSession(b, t); return liveOut(one('SELECT * FROM session WHERE booking_id=?', b.id)); });
const photoSess = id => one('SELECT * FROM session WHERE id=?', id) || bad('Sesi tidak ditemukan', 404);
route('GET', '/api/admin/photo-sessions/:id', 2, ({ params }) => liveOut(photoSess(params.id)));
route('POST', '/api/admin/photo-sessions/:id/photos', 2, ({ params, body }) => addPhoto(photoSess(params.id), body.img));
route('DELETE', '/api/admin/photos/:id', 2, ({ params }) => { const p = one('SELECT p.*,s.status sstatus FROM photo p JOIN session s ON s.id=p.session_id WHERE p.id=?', params.id) || bad('Foto tidak ditemukan', 404);
  if (p.sstatus !== 'Aktif') bad('Foto hanya dapat dihapus dari tablet selama sesi berjalan', 409); run('DELETE FROM photo WHERE id=?', p.id); rmFiles([p]); if (p.sel) run('UPDATE session SET confirmed=0 WHERE id=?', p.session_id); return { ok: true }; });
// password admin: Keluar dari layar tablet dan Akhiri Sesi (tablet berada di ruang studio bersama customer)
const adminPw = (user, ip, pw) => { if (limited('vp' + ip)) bad('Terlalu banyak percobaan', 429); const a = one('SELECT password FROM admin WHERE id=?', user.sub); if (!a || !check(String(pw || ''), a.password)) bad('Password admin salah', 403); };
route('POST', '/api/admin/verify-password', 2, ({ body, user, ip }) => { adminPw(user, ip, body.password); return { ok: true }; });
route('POST', '/api/admin/photo-sessions/:id/end', 2, ({ params, body, user, ip }) => { adminPw(user, ip, body.password); const s = photoSess(params.id); if (sessOut(s).status !== 'Aktif') bad('Sesi sudah berakhir', 409);
  const b = one('SELECT * FROM booking WHERE id=?', s.booking_id); tx(() => { run(`UPDATE session SET status='Selesai',paused_at=NULL WHERE id=?`, s.id); run(`UPDATE booking SET status='Selesai' WHERE id=?`, b.id); });
  if (b.studio_session_id) syncSessStatus(b.studio_session_id); return liveOut(photoSess(s.id)); });
route('GET', '/api/admin/transactions', 2, () => { const rows = q(`SELECT p.id,p.booking_id,p.amount,p.status,p.method,p.paid_at,p.refunded_at,b.created_at,u.name customer,u.email FROM payment p JOIN booking b ON b.id=p.booking_id JOIN user u ON u.id=b.user_id WHERE p.status!='pending' AND p.status!='batal' ORDER BY COALESCE(p.paid_at,b.created_at) DESC LIMIT 500`).map(r => ({ ...r, invoice: invNo({ id: r.booking_id, created_at: r.created_at }) }));
  const sum = st => rows.filter(r => st.includes(r.status)).reduce((a, r) => a + r.amount, 0); return { rows, paid: sum(['paid', 'refund_failed']), refunded: sum(['refunded']) }; });
// ---------- HTTP server ----------
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const readBody = req => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', d => { n += d.length; if (n > 8e6) { no(new HttpErr(413, 'Payload terlalu besar')); req.destroy(); } else c.push(d); }); req.on('end', () => { try { ok(c.length ? JSON.parse(Buffer.concat(c)) : {}); } catch { no(new HttpErr(400, 'JSON tidak valid')); } }); });
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), send = (c, o) => { if (o && o.raw) { res.writeHead(c); return res.end(o.raw); } res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*'); res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (!u.pathname.startsWith('/api/')) { // file statis frontend (+ /media = gambar unggahan admin)
    const isM = u.pathname.startsWith('/media/'), root = isM ? MEDIA : FRONT, f = path.join(root, isM ? path.normalize(u.pathname.slice(7)) : u.pathname === '/' ? 'index.html' : path.normalize(u.pathname)); const found = f.startsWith(root) && fs.existsSync(f);
    // fallback SPA: rute frontend (/bookings/12, /admin/studios) = GET tanpa ekstensi di luar /media/ yang bukan berkas → index.html; folder dan berkas yang tidak ada tetap 404
    if (!found && !isM && req.method === 'GET' && f.startsWith(root) && !path.posix.basename(u.pathname).includes('.')) { res.writeHead(200, { 'Content-Type': 'text/html' }); return fs.createReadStream(path.join(FRONT, 'index.html')).pipe(res); }
    if (!found || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); return fs.createReadStream(f).pipe(res); }
  try { const r = R.find(r => r.m === req.method && r.re.test(u.pathname)); if (!r) throw new HttpErr(404, 'Endpoint tidak ada');
    const ctx = { req, res, ip: req.socket.remoteAddress, params: r.re.exec(u.pathname).groups || {}, query: Object.fromEntries(u.searchParams), body: ['GET', 'DELETE'].includes(req.method) ? {} : await readBody(req) };
    if (r.auth) { const t = (req.headers.authorization || '').replace('Bearer ', '') || ctx.query.t; ctx.user = verify(t || ''); if (!ctx.user) throw new HttpErr(401, 'Belum login');
      if (r.auth === 2) { if (ctx.user.role !== 'admin') throw new HttpErr(403, 'Hanya admin'); const a = one('SELECT pw_changed_at,must_change FROM admin WHERE id=?', ctx.user.sub); if (!a || (a.pw_changed_at && (ctx.user.iatms ?? ctx.user.iat * 1000) < a.pw_changed_at)) throw new HttpErr(401, 'Sesi admin tidak berlaku');
        if (a.must_change && !['/api/admin/me', '/api/admin/account'].includes(u.pathname)) throw new HttpErr(403, 'Ganti password bawaan terlebih dahulu (menu Akun Admin)'); } // password bawaan memblokir seluruh fitur admin
      else { const u = ctx.user.role === 'customer' && one('SELECT pw_changed_at FROM user WHERE id=?', ctx.user.sub); if (!u || (u.pw_changed_at && (ctx.user.iatms ?? ctx.user.iat * 1000) < u.pw_changed_at)) throw new HttpErr(401, 'Belum login'); } }
    send(200, await r.fn(ctx)); } catch (e) { if (!(e instanceof HttpErr)) console.error(e); send(e.code || 500, e instanceof HttpErr ? { error: e.message, ...e.extra } : { error: 'Kesalahan server' }); }
}).listen(PORT, () => console.log(`Snapia berjalan di http://localhost:${PORT}`));
