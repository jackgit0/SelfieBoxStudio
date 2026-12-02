// Tes Mode Demo Session Assistant: foto dari kamera tablet tanpa booking (ikon mata saat tidak ada booking yang check-in) langsung disimpan
// di akun admin yang masuk di tablet (Galeri Demo). Timer dan kuota demo diatur di tablet (frontend), server hanya menyimpan foto.
// Foto demo tidak menyentuh booking, sesi, transaksi, pendapatan, slot, atau foto customer.
// Jalankan: node --disable-warning=ExperimentalWarning test-demo.js
const { spawn } = require('child_process'), assert = require('assert'), os = require('os'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const PORT = 3972, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'snapia-demo-')), B = `http://localhost:${PORT}/api`, TZ = 420, DBF = path.join(TMP, 't.db'), UPD = path.join(TMP, 'up');
const D = new Date(Date.now() + 864e5 + TZ * 60000).toISOString().slice(0, 10);
const srv = spawn('node', ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: __dirname, env: { ...process.env, PORT, DB_FILE: DBF, UPLOAD_DIR: UPD, MEDIA_DIR: path.join(TMP, 'media'), ADMIN_PASS: 'Admin#12345', AUTH_RATE_LIMIT: '100' } });
srv.stderr.on('data', d => process.stderr.write(d));
const call = async (m, p, body, tok) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && m !== 'GET' ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
const sql = (s, ...a) => { const { DatabaseSync } = require('node:sqlite'), X = new DatabaseSync(DBF); try { return X.prepare(s).run(...a); } finally { X.close(); } };
const demoFiles = () => fs.readdirSync(UPD).filter(f => f.startsWith('demo-'));
(async () => {
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/master'); break; } catch { await wait(100); } }
  let n = 0; const ok = (c, m) => { assert(c, m); console.log('✔', m); n++; };
  const A = (await call('POST', '/auth/register', { name: 'Ana Putri', email: 'ana@x.id', phone: '0811111111', password: 'secret1' })).j.token;
  const AD = (await call('POST', '/admin/login', { username: 'adminstudio', password: 'Admin#12345' })).j.token;
  const salt = crypto.randomBytes(16).toString('hex'); sql('INSERT INTO admin(username,password,must_change,created_at) VALUES(?,?,0,?)', 'tablet2', salt + ':' + crypto.scryptSync('Admin#67890', salt, 32).toString('hex'), Date.now());
  const AD2 = (await call('POST', '/admin/login', { username: 'tablet2', password: 'Admin#67890' })).j.token; ok(A && AD && AD2, 'fixture: customer dan dua admin masuk');
  const bk = (await call('POST', '/bookings', { package_id: 2, studio_id: 2, date: `${D} 10:00` }, A)).j; await call('POST', `/bookings/${bk.id}/pay`, { method: 'QRIS' }, A);
  const snap = async () => JSON.stringify({ b: (await call('GET', '/admin/bookings', null, AD)).j, t: (await call('GET', '/admin/transactions', null, AD)).j, r: (await call('GET', '/admin/revenue', null, AD)).j, c: (await call('GET', '/admin/customers', null, AD)).j, a: (await call('GET', `/availability?studio_id=2&date=${D}`)).j, s: (await call('GET', '/admin/studios', null, AD)).j, l: (await call('GET', '/admin/studios/2/live', null, AD)).j.state });
  const before = await snap();

  // ----- hak akses -----
  for (const [m, p] of [['POST', '/admin/studios/2/demo-photos'], ['GET', '/admin/demo-photos'], ['GET', '/admin/demo-photos/1/image'], ['DELETE', '/admin/demo-photos/1']]) {
    ok((await call(m, p, { img: JPG }, A)).s === 403, `customer ditolak: ${m} /api${p}`); ok((await call(m, p, { img: JPG })).s === 401, `tanpa login ditolak: ${m} /api${p}`); }

  // ----- simpan foto tanpa booking -----
  const p1 = await call('POST', '/admin/studios/2/demo-photos', { img: JPG }, AD);
  ok(p1.s === 200 && p1.j.id && p1.j.t && p1.j.studio_id === 2, 'foto demo disimpan tanpa booking atau sesi: { id, t, studio_id }');
  ok(demoFiles().length === 1, 'berkas foto demo berawalan demo- di folder uploads');
  ok((await call('POST', '/admin/studios/2/demo-photos', { img: 'x' }, AD)).j.error === 'Format foto harus JPEG data-URL', 'format foto tidak valid ditolak');
  ok((await call('POST', '/admin/studios/99/demo-photos', { img: JPG }, AD)).s === 404, 'studio yang tidak ada: 404');
  const p2 = (await call('POST', '/admin/studios/1/demo-photos', { img: JPG }, AD)).j, p3 = (await call('POST', '/admin/studios/2/demo-photos', { img: JPG }, AD2)).j;
  ok(p2.id && p3.id, 'fixture: foto kedua (studio 1) dan foto admin lain');

  // ----- Galeri Demo -----
  const g = (await call('GET', '/admin/demo-photos', null, AD)).j;
  ok(Array.isArray(g) && g.length === 2 && g[0].id === p2.id && g[1].id === p1.j.id && g[0].studio_name === 'Studio Mawar' && g[1].studio_name === 'Studio Melati' && g[0].taken_at, 'Galeri Demo: foto milik admin ini saja, terbaru dulu, dengan nama studio dan waktu');
  { const g2 = (await call('GET', '/admin/demo-photos', null, AD2)).j; ok(g2.length === 1 && g2[0].id === p3.id, 'admin lain hanya melihat fotonya sendiri'); }
  { const r = await fetch(`${B}/admin/demo-photos/${p1.j.id}/image?t=${AD}`); ok(r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && !r.headers.get('content-disposition'), 'gambar foto demo (token di query)'); }
  { const r = await fetch(`${B}/admin/demo-photos/${p1.j.id}/image?t=${AD}&download=1`); ok(r.status === 200 && /attachment/.test(r.headers.get('content-disposition')), 'unduh foto demo (Content-Disposition)'); }
  ok((await fetch(`${B}/admin/demo-photos/${p1.j.id}/image?t=${AD2}`)).status === 404, 'admin lain tidak dapat membuka foto demo admin pertama');
  ok((await call('DELETE', `/admin/demo-photos/${p1.j.id}`, null, AD2)).s === 404, 'admin lain tidak dapat menghapus foto demo admin pertama');
  ok((await call('DELETE', `/admin/demo-photos/${p1.j.id}`, null, AD)).s === 200 && (await call('GET', '/admin/demo-photos', null, AD)).j.length === 1, 'hapus foto demo');
  ok(demoFiles().length === 2, 'berkas foto yang dihapus ikut terhapus');
  ok((await call('DELETE', `/admin/demo-photos/${p1.j.id}`, null, AD)).s === 404, 'foto yang sudah dihapus: 404');

  // ----- tidak menyentuh data lain -----
  ok(before === await snap(), 'Booking, Transaksi, pendapatan, Pengguna (jumlah foto), slot kosong, daftar studio, dan status tablet sama seperti sebelum demo');
  ok((await call('GET', '/sessions', null, A)).j.every(s => s.photos.length === 0), 'customer tidak mendapat foto demo');
  ok((await call('GET', `/admin/photos/${p2.id}/image`, null, AD)).s === 404, 'rute foto customer tidak membuka foto demo');

  // ----- studio dihapus -----
  ok((await call('DELETE', '/admin/studios/1?confirm=1', null, AD)).s === 200, 'studio 1 dihapus');
  ok((await call('GET', '/admin/demo-photos', null, AD)).j.some(x => x.id === p2.id && x.studio_name === 'Studio Mawar'), 'foto demo dari studio yang dihapus tetap ada di Galeri Demo');
  ok((await call('POST', '/admin/studios/1/demo-photos', { img: JPG }, AD)).s === 404, 'studio yang dihapus tidak menerima foto demo baru');

  console.log(`\n${n} tes lulus`); srv.kill(); process.exit(0);
})().catch(e => { console.error('✘ GAGAL:', e.message); srv.kill(); process.exit(1); });
