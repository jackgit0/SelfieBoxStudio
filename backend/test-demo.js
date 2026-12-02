// Tes Mode Demo Session Assistant: foto dari kamera tablet tanpa booking (ikon mata saat tidak ada booking yang check-in) langsung disimpan
// di akun admin yang masuk di tablet (Galeri Demo). Timer dan kuota demo diatur di tablet (frontend), server hanya menyimpan foto.
// Foto demo tidak menyentuh booking, sesi, transaksi, pendapatan, slot, atau foto customer.
// Jalankan: node --disable-warning=ExperimentalWarning test-demo.js
const { spawn } = require('child_process'), assert = require('assert'), os = require('os'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const PORT = 3972, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'snapia-demo-')), B = `http://localhost:${PORT}/api`, TZ = 420, DBF = path.join(TMP, 't.db'), UPD = path.join(TMP, 'up');
const D = new Date(Date.now() + 864e5 + TZ * 60000).toISOString().slice(0, 10);
const srv = spawn('node', ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: __dirname, env: { ...process.env, PORT, DB_FILE: DBF, UPLOAD_DIR: UPD, MEDIA_DIR: path.join(TMP, 'media'), ADMIN_PASS: 'Admin#12345', AUTH_RATE_LIMIT: '100', DEMO_PICK_QUOTA: '10' } });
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
  for (const [m, p] of [['POST', '/admin/studios/2/demo-photos'], ['GET', '/admin/demo-photos'], ['GET', '/admin/demo-photos/1/image'], ['PATCH', '/admin/demo-photos/1'], ['DELETE', '/admin/demo-photos/1'], ['POST', '/admin/demo-photos/bulk-delete'], ['POST', '/admin/demo-runs/demo-1/confirm']]) {
    ok((await call(m, p, { img: JPG, ids: [1], fav: true }, A)).s === 403, `customer ditolak: ${m} /api${p}`); ok((await call(m, p, { img: JPG })).s === 401, `tanpa login ditolak: ${m} /api${p}`); }

  // ----- simpan foto tanpa booking, per demo (run) -----
  const shoot = (studio, run, tok = AD) => call('POST', `/admin/studios/${studio}/demo-photos`, { img: JPG, run }, tok);
  const p1 = await shoot(2, 'demo-100');
  ok(p1.s === 200 && p1.j.id && p1.j.t && p1.j.studio_id === 2, 'foto demo disimpan tanpa booking atau sesi: { id, t, studio_id }');
  ok(demoFiles().length === 1, 'berkas foto demo berawalan demo- di folder uploads');
  ok((await call('POST', '/admin/studios/2/demo-photos', { img: 'x' }, AD)).j.error === 'Format foto harus JPEG data-URL', 'format foto tidak valid ditolak');
  ok((await shoot(2, 'bad run!')).j.error === 'Kode demo tidak valid', 'kode demo (run) tidak valid ditolak');
  ok((await shoot(99, 'demo-100')).s === 404, 'studio yang tidak ada: 404');
  const p2 = (await shoot(2, 'demo-100')).j, p3 = (await shoot(2, 'demo-100')).j, q1 = (await shoot(1, 'demo-200')).j, x1 = (await shoot(2, 'demo-100', AD2)).j;
  const nr = await call('POST', '/admin/studios/2/demo-photos', { img: JPG }, AD); ok(nr.s === 200, 'tanpa kode demo: foto tetap tersimpan (run sendiri)');
  ok(p2.id && p3.id && q1.id && x1.id, 'fixture: tiga foto di demo-100, satu di demo-200 (studio 1), satu milik admin lain dengan kode yang sama');

  // ----- Galeri Demo: satu entri per demo, terbaru dulu -----
  const gal = async (tok = AD) => (await call('GET', '/admin/demo-photos', null, tok)).j;
  { const g = await gal(); const r100 = g.runs.find(r => r.run === 'demo-100'), r200 = g.runs.find(r => r.run === 'demo-200');
    ok(g.quota === 10 && g.runs.length === 3 && g.runs[0].run !== 'demo-100' && g.runs[1].run === 'demo-200' && g.runs[2].run === 'demo-100', 'Galeri Demo: { quota (DEMO_PICK_QUOTA), runs } terbaru dulu');
    ok(r100.studio_name === 'Studio Melati' && r100.start === p1.j.t && r100.confirmed === false && r100.photos.map(x => x.id).join() === [p1.j.id, p2.id, p3.id].join() && r100.photos.every(x => x.fav === false && x.sel === false && x.t), 'run: studio, waktu mulai, belum dikonfirmasi, foto urut diambil { id, t, fav, sel }');
    ok(r200.studio_name === 'Studio Mawar' && r200.photos.length === 1, 'demo di studio lain = entri lain'); }
  { const g2 = await gal(AD2); ok(g2.runs.length === 1 && g2.runs[0].photos.length === 1 && g2.runs[0].photos[0].id === x1.id, 'admin lain hanya melihat fotonya sendiri (kode demo sama tidak tercampur)'); }

  // ----- pilih untuk dicetak, favorit, konfirmasi -----
  const patch = (id, b, tok = AD) => call('PATCH', `/admin/demo-photos/${id}`, b, tok);
  const confirm = (run, tok = AD) => call('POST', `/admin/demo-runs/${run}/confirm`, {}, tok);
  ok((await confirm('demo-100')).j.error === 'Pilih minimal satu foto', 'konfirmasi tanpa pilihan ditolak');
  ok((await patch(p1.j.id, { sel: true })).s === 200 && (await patch(p2.id, { fav: true })).s === 200, 'pilih foto untuk dicetak dan tandai favorit');
  ok((await patch(p1.j.id, { sel: true }, AD2)).s === 404, 'admin lain tidak dapat mengubah foto demo');
  ok((await confirm('demo-100')).j.ok && (await gal()).runs.find(r => r.run === 'demo-100').confirmed === true, 'konfirmasi pilihan: run dikonfirmasi');
  { const r = (await gal()).runs.find(r => r.run === 'demo-100'); ok(r.photos[0].sel === true && r.photos[1].fav === true, 'pilihan dan favorit tersimpan'); }
  await patch(p3.id, { sel: true }); ok((await gal()).runs.find(r => r.run === 'demo-100').confirmed === false, 'mengubah pilihan membatalkan konfirmasi');
  await patch(p2.id, { fav: false }); await patch(p2.id, { fav: true }); await confirm('demo-100'); ok((await gal()).runs.find(r => r.run === 'demo-100').confirmed === true, 'favorit tidak membatalkan konfirmasi');
  ok((await confirm('demo-404')).s === 404 && (await confirm('demo-100', AD2)).j.error === 'Pilih minimal satu foto', 'konfirmasi run yang tidak ada: 404; run admin lain terpisah');
  { const many = []; for (let i = 0; i < 10; i++) many.push((await shoot(2, 'demo-300')).j.id); for (const id of many) await patch(id, { sel: true }); await patch((await shoot(2, 'demo-300')).j.id, { sel: true });
    ok((await confirm('demo-300')).s === 422, 'pilihan melebihi kuota demo (10) ditolak'); }
  { const r = await fetch(`${B}/admin/demo-photos/${p1.j.id}/image?t=${AD}`); ok(r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && !r.headers.get('content-disposition'), 'gambar foto demo (token di query)'); }
  { const r = await fetch(`${B}/admin/demo-photos/${p1.j.id}/image?t=${AD}&download=1`); ok(r.status === 200 && /attachment/.test(r.headers.get('content-disposition')), 'unduh foto demo (Content-Disposition)'); }
  ok((await fetch(`${B}/admin/demo-photos/${p1.j.id}/image?t=${AD2}`)).status === 404, 'admin lain tidak dapat membuka foto demo admin pertama');

  // ----- hapus -----
  ok((await call('DELETE', `/admin/demo-photos/${p1.j.id}`, null, AD2)).s === 404, 'admin lain tidak dapat menghapus foto demo admin pertama');
  const files0 = demoFiles().length;
  ok((await call('DELETE', `/admin/demo-photos/${p1.j.id}`, null, AD)).s === 200 && (await gal()).runs.find(r => r.run === 'demo-100').photos.length === 2, 'hapus satu foto demo');
  ok(demoFiles().length === files0 - 1, 'berkas foto yang dihapus ikut terhapus');
  ok((await call('DELETE', `/admin/demo-photos/${p1.j.id}`, null, AD)).s === 404, 'foto yang sudah dihapus: 404');
  { const r = await call('POST', '/admin/demo-photos/bulk-delete', { ids: [p2.id, p3.id, x1.id, 99999] }, AD); ok(r.j.deleted === 1 && r.j.skipped_favorites === 1, 'hapus massal: favorit dilewati, foto admin lain dan yang tidak ada diabaikan'); }
  ok((await call('POST', '/admin/demo-photos/bulk-delete', { ids: [] }, AD)).s === 400, 'hapus massal tanpa foto ditolak');
  ok((await gal(AD2)).runs[0].photos.length === 1, 'foto admin lain tidak terhapus');

  // ----- tidak menyentuh data lain -----
  ok(before === await snap(), 'Booking, Transaksi, pendapatan, Pengguna (jumlah foto), slot kosong, daftar studio, dan status tablet sama seperti sebelum demo');
  ok((await call('GET', '/sessions', null, A)).j.every(s => s.photos.length === 0), 'customer tidak mendapat foto demo');
  ok((await call('GET', `/admin/photos/${q1.id}/image`, null, AD)).s === 404, 'rute foto customer tidak membuka foto demo');

  // ----- studio dihapus -----
  ok((await call('DELETE', '/admin/studios/1?confirm=1', null, AD)).s === 200, 'studio 1 dihapus');
  ok((await gal()).runs.some(r => r.run === 'demo-200' && r.studio_name === 'Studio Mawar'), 'demo dari studio yang dihapus tetap ada di Galeri Demo');
  ok((await shoot(1, 'demo-201')).s === 404, 'studio yang dihapus tidak menerima foto demo baru');

  console.log(`\n${n} tes lulus`); srv.kill(); process.exit(0);
})().catch(e => { console.error('✘ GAGAL:', e.message); srv.kill(); process.exit(1); });
