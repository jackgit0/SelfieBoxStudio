// Tes seed:demo dengan DEMO_DATA=1 (imk/dev/demo-seed-plan.md): foto Galeri per sesi selesai, pose & gambar properti/studio, riwayat dashboard.
// Seed dijalankan dua kali pada database, folder unggahan, dan foto contoh sementara (DEMO_ASSETS_DIR, DEMO_IMG_DIR), lalu dicek lewat database dan API.
// Jalankan: node --disable-warning=ExperimentalWarning test-seed-demo.js
const { spawn, spawnSync } = require('child_process'), assert = require('assert'), os = require('os'), path = require('path'), fs = require('fs'), { DatabaseSync } = require('node:sqlite');
const seed = require('./seed.json');
const PORT = 3974, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'snapia-seeddemo-')), B = `http://localhost:${PORT}/api`, TZ = 420, D = 864e5, M = 60e3;
const DBF = path.join(TMP, 't.db'), UP = path.join(TMP, 'up'), ASSETS = path.join(TMP, 'assets'), IMG = path.join(TMP, 'img'), EMPTY = path.join(TMP, 'kosong'), ENVF = path.join(TMP, 'demo.env');
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
const RANGES = { 1: '1-2', 2: '3-4', 3: '5' }, slug = n => 'prop-' + n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.jpg';
// foto contoh: 3 per ukuran studio, isinya berbeda per ukuran agar asal foto di uploads/ bisa dicek
const pool = {}; for (const r of Object.values(RANGES)) { const d = path.join(ASSETS, 'photos', r); fs.mkdirSync(d, { recursive: true }); pool[r] = [1, 2, 3].map(i => { const b = Buffer.concat([JPG, Buffer.from(`pool-${r}-${i}`)]); fs.writeFileSync(path.join(d, `foto-${i}.jpg`), b); return b; }); }
fs.mkdirSync(IMG); fs.mkdirSync(EMPTY);
for (const r of [1, 2, 3]) for (const n of [1, 2, 3, 4]) fs.writeFileSync(path.join(IMG, `pose-${r}-0${n}.jpg`), JPG);
seed.PROP.forEach(p => fs.writeFileSync(path.join(IMG, slug(p.name)), JPG)); fs.writeFileSync(path.join(IMG, 'studio-3.jpg'), JPG);
fs.writeFileSync(ENVF, ['DB_FILE=' + DBF, 'DEMO_ADMIN_USER=admindemo', 'DEMO_ADMIN_PASS=Admin12345x', 'DEMO_CUSTOMER_NAME=Pelanggan Demo', 'DEMO_CUSTOMER_EMAIL=demo@selfiebox.test',
  'DEMO_CUSTOMER_PHONE=081200000000', 'DEMO_CUSTOMER_PASS=rahasia1', 'DEMO_DATA=1'].join('\n'));
const env = (assets = ASSETS) => { const e = { ...process.env, UPLOAD_DIR: UP, DEMO_ASSETS_DIR: assets, DEMO_IMG_DIR: IMG }; delete e.DB_FILE; delete e.DEMO_DATA; delete e.TEST_CLOCK_OFFSET_MS; return e; };
const runSeed = assets => spawnSync('node', ['--disable-warning=ExperimentalWarning', 'seed-demo.js', ENVF], { cwd: __dirname, encoding: 'utf8', env: env(assets) });
const withDb = f => { const d = new DatabaseSync(DBF); try { return f((s, ...a) => d.prepare(s).all(...a), (s, ...a) => d.prepare(s).get(...a), (s, ...a) => d.prepare(s).run(...a)); } finally { d.close(); } };
const wib = ms => new Date(ms + TZ * M).toISOString().slice(0, 10);
let n = 0; const ok = (c, m) => { assert(c, m); console.log('✔', m); n++; };

// pemeriksaan setelah setiap seed: aturan foto server (kuota tablet 2 × jumlah foto paket, kedaluwarsa 30 hari), satu berkas per baris
const checkPhotos = label => withDb((all, get) => {
  const sess = all(`SELECT s.id,s.start_time,s.end_time,s.confirmed,s.slot,b.user_id,u.email,pk.photo_count pc,st.people_range_id pr FROM session s JOIN booking b ON b.id=s.booking_id JOIN user u ON u.id=b.user_id
    JOIN package pk ON pk.id=b.package_id JOIN studio st ON st.id=s.studio_id WHERE s.status='Selesai' ORDER BY s.start_time DESC`), now = Date.now();
  const recent = sess.filter(s => s.start_time >= now - 25 * D), old = sess.filter(s => s.start_time < now - 25 * D);
  ok(recent.length >= 8 && recent.every(s => get('SELECT COUNT(*) c FROM photo WHERE session_id=?', s.id).c === Math.round(1.5 * s.pc)), `${label}: setiap sesi selesai 25 hari terakhir punya 1,5 × jumlah foto paket (${recent.length} sesi)`);
  ok(old.length > 0 && old.every(s => !get('SELECT 1 FROM photo WHERE session_id=?', s.id)), `${label}: sesi lebih lama dari 25 hari tanpa foto (sudah kedaluwarsa)`);
  const photos = all('SELECT p.*,s.start_time,s.end_time,st.people_range_id pr FROM photo p JOIN session s ON s.id=p.session_id JOIN studio st ON st.id=s.studio_id');
  ok(photos.every(p => p.taken_at >= p.start_time && p.taken_at <= p.end_time && p.expire_at === p.taken_at + 30 * D && p.drive === 'lokal'), `${label}: taken_at di jendela sesi, expire_at = taken_at + 30 hari, drive lokal`);
  ok(photos.every(p => new RegExp(`^${p.session_id}-demo-\\d+\\.jpg$`).test(p.img_url)), `${label}: nama berkas <session_id>-demo-<n>.jpg`);
  // Galeri mengelompokkan foto yang diambil < 20 detik setelah foto sebelumnya (models/gallery.js groupSimilar): foto seed diambil beruntun per pose
  const groups = sid => { const t = photos.filter(p => p.session_id === sid).sort((x, y) => x.id - y.id).map(p => p.taken_at); return t.reduce((g, x, i) => g + (i && x - t[i - 1] < 20000 ? 0 : 1), 0); };
  ok(recent.every(s => { const g = groups(s.id), cnt = Math.round(1.5 * s.pc); return g === Math.ceil(cnt / 3) && g > 1; }), `${label}: foto diambil beruntun 3 per pose (kelompok foto mirip di Galeri = jumlah foto / 3)`);
  ok(photos.every(p => { const f = path.join(UP, p.img_url); return fs.existsSync(f) && pool[RANGES[p.pr]].some(b => b.equals(fs.readFileSync(f))); }), `${label}: setiap baris punya berkas sendiri di uploads/, dari foto contoh sesuai ukuran studio`);
  const files = fs.readdirSync(UP); ok(files.length === photos.length && new Set(photos.map(p => p.img_url)).size === files.length, `${label}: tidak ada berkas yatim di uploads/ (${files.length} berkas = ${photos.length} baris)`);
  const mine = recent.filter(s => s.email === 'demo@selfiebox.test'), sel = id => get('SELECT COUNT(*) c FROM photo WHERE session_id=? AND sel=1', id).c, fav = id => get('SELECT COUNT(*) c FROM photo WHERE session_id=? AND fav=1', id).c;
  ok(mine.length >= 2 && sel(mine[0].id) === 0 && fav(mine[0].id) === 0 && !mine[0].confirmed, `${label}: sesi selesai terbaru customer demo: foto ada, belum dipilih, belum dikonfirmasi`);
  ok(mine.slice(1).every(s => sel(s.id) === s.pc && fav(s.id) === 3 && s.confirmed === 1 && !get('SELECT 1 FROM photo WHERE session_id=? AND fav=1 AND sel=0', s.id)), `${label}: sesi lebih lama customer demo: ${mine[1].pc} foto terpilih (kuota paket), 3 favorit, dikonfirmasi`);
  const others = new Set(recent.filter(s => s.email !== 'demo@selfiebox.test').map(s => s.user_id));
  ok(others.size >= 3 && [...others].every(u => get('SELECT COUNT(*) c FROM photo p JOIN session s ON s.id=p.session_id JOIN booking b ON b.id=s.booking_id WHERE b.user_id=?', u).c > 0), `${label}: customer contoh dengan sesi selesai punya foto (${others.size} customer)`);
  ok(recent.every(s => !s.confirmed || (sel(s.id) >= 1 && sel(s.id) <= s.pc)), `${label}: sesi yang dikonfirmasi memilih 1 s.d. kuota paket`);
  return photos.map(p => p.img_url);
});
const checkImages = label => withDb((all, get) => {
  ok(!get("SELECT 1 FROM pose WHERE img_url='/img/pose-placeholder.jpg'"), `${label}: tidak ada pose placeholder lagi`);
  ok([1, 2, 3].every(r => all('SELECT img_url FROM pose WHERE people_range_id=? AND img_url LIKE ?', r, `/img/pose-${r}-%`).map(x => x.img_url).sort().join() === [1, 2, 3, 4].map(k => `/img/pose-${r}-0${k}.jpg`).join()), `${label}: 4 pose per jumlah orang, masing-masing sekali`);
  ok(get("SELECT 1 FROM pose WHERE img_url='/media/pose-admin.jpg' AND people_range_id=2"), `${label}: pose unggahan admin tidak disentuh`);
  const props = all('SELECT name,img FROM property'), want = seed.PROP.filter(p => p.name !== 'Topi Fedora');
  ok(want.every(p => props.filter(x => x.name === p.name).every(x => x.img === '/img/' + slug(p.name))), `${label}: setiap properti seed punya gambar /img/prop-<nama>.jpg (juga salinannya di studio lain)`);
  ok(props.find(x => x.name === 'Topi Fedora').img === '/media/fedora-admin.jpg', `${label}: gambar properti pilihan admin tidak ditimpa`);
});
const srv = () => spawn('node', ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: __dirname, env: { ...env(), PORT, DB_FILE: DBF, MEDIA_DIR: path.join(TMP, 'media'), OUTBOX_DIR: path.join(TMP, 'outbox'), AUTH_RATE_LIMIT: '100' } });
const call = async (m, p, tok) => { const r = await fetch(B + p, { method: m, headers: tok ? { Authorization: 'Bearer ' + tok } : {} }); const buf = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(buf); } catch {} return { s: r.status, j, buf, type: r.headers.get('content-type') }; };
const post = async (p, body) => (await fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();

(async () => {
  // database baru + pilihan admin sebelum seed
  { const r = spawnSync('node', ['--disable-warning=ExperimentalWarning', '-e', "require('./db')"], { cwd: __dirname, env: { ...env(), DB_FILE: DBF } }); ok(r.status === 0, 'fixture: database baru dibuat'); }
  withDb((all, get, run) => { run("UPDATE property SET img='/media/fedora-admin.jpg' WHERE name='Topi Fedora'"); run("INSERT INTO pose(img_url,people_range_id) VALUES('/media/pose-admin.jpg',2)"); });

  const r1 = runSeed(); ok(r1.status === 0, 'seed:demo DEMO_DATA=1 pertama berhasil' + (r1.status ? ': ' + r1.stderr : ''));
  ok(/^Foto    : \d+ foto di \d+ sesi/m.test(r1.stdout) && /^Sesi    : \d+ ditambahkan, \d+ booking ditautkan/m.test(r1.stdout) && /^Gambar  : /m.test(r1.stdout), 'ringkasan mencetak baris Foto, Gambar, dan baris Sesi yang tidak berubah');
  const files1 = checkPhotos('seed 1'); checkImages('seed 1');
  withDb((all, get, run) => {
    ok(get("SELECT img FROM studio WHERE name='Studio Anggrek'").img === '/img/studio-3.jpg' && get("SELECT img FROM studio WHERE name='Studio Mawar'").img === '/img/studio-1.jpg', 'Studio Anggrek mendapat studio-3.jpg, Studio Mawar tetap studio-1.jpg');
    run("UPDATE studio SET img='/media/anggrek-admin.jpg' WHERE name='Studio Anggrek'");
    ok(get("SELECT COUNT(*) c FROM user WHERE email LIKE '%@selfiebox.test' AND email!='demo@selfiebox.test'").c === 7, '7 customer contoh @selfiebox.test');
    // dashboard: pembayaran (paid_at) di setiap 7 hari terakhir; hari ini hanya bila slot 08.00-08.50 sudah lewat
    const now = Date.now(), paid = all("SELECT p.paid_at FROM payment p WHERE p.status IN ('paid','refund_failed') AND p.paid_at IS NOT NULL").map(x => wib(x.paid_at));
    const days = [1, 2, 3, 4, 5, 6].map(i => wib(now - i * D)), todayOpen = Date.parse(`${wib(now)}T08:50:00Z`) - TZ * M <= now;
    ok(days.every(d => paid.includes(d)), 'grafik harian: pembayaran pada setiap hari -1 s.d. -6');
    ok(!todayOpen || paid.includes(wib(now)), `grafik harian: hari ini ${todayOpen ? 'ada pembayaran (slot yang sudah lewat)' : 'dilewati (belum ada slot yang lewat)'}`);
    const hist = all("SELECT s.slot FROM session s JOIN booking b ON b.id=s.booking_id WHERE b.status='Selesai'").map(x => x.slot.slice(0, 10)).filter(d => d <= wib(now - 8 * D) && d >= wib(now - 60 * D));
    ok(hist.length >= 10, `riwayat: ${hist.length} booking selesai pada hari -8 s.d. -60`);
    ok(all("SELECT s.start_time,s.end_time,p.paid_at FROM session s JOIN booking b ON b.id=s.booking_id JOIN payment p ON p.booking_id=b.id WHERE b.status='Selesai'").every(x => x.end_time <= now && x.paid_at <= x.start_time), 'booking selesai: sesi sudah berakhir dan dibayar sebelum sesi');
    ok(!all("SELECT studio_id,slot,COUNT(*) c FROM session WHERE status!='Dibatalkan' GROUP BY studio_id,slot HAVING c>1").length, 'tidak ada dua sesi aktif di slot yang sama');
    ok(all("SELECT b.amount,b.subtotal,b.main_disc,b.studio_fee,pk.price,st.price sp FROM booking b JOIN package pk ON pk.id=b.package_id JOIN session s ON s.booking_id=b.id JOIN studio st ON st.id=s.studio_id").every(x => x.amount === x.price - x.main_disc + x.studio_fee && x.studio_fee === x.sp), 'harga booking = paket - diskon utama + biaya studio');
  });

  const r2 = runSeed(); ok(r2.status === 0, 'seed:demo dijalankan ulang berhasil');
  const files2 = checkPhotos('seed 2'); checkImages('seed 2');
  ok(files1.every(f => !files2.includes(f) && !fs.existsSync(path.join(UP, f))), 'dijalankan ulang: berkas foto seed sebelumnya dihapus');
  withDb((all, get) => { ok(get("SELECT img FROM studio WHERE name='Studio Anggrek'").img === '/media/anggrek-admin.jpg', 'dijalankan ulang: gambar studio pilihan admin tidak ditimpa');
    ok(get("SELECT COUNT(*) c FROM pose").c === 13, 'dijalankan ulang: pose tidak berganda (12 + 1 unggahan admin)'); });

  // API: Galeri customer demo dan gambar foto, pose di master, grafik admin
  const s = srv(); s.stderr.on('data', d => process.stderr.write(d));
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(B + '/master'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const C = (await post('/auth/login', { email: 'demo@selfiebox.test', password: 'rahasia1' })).token, AD = (await post('/admin/login', { username: 'admindemo', password: 'Admin12345x' })).token;
    const sess = (await call('GET', '/sessions', C)).j.filter(x => x.photos.length);
    ok(sess.length >= 2, `API Galeri: customer demo melihat ${sess.length} sesi berfoto`);
    const p = sess[0].photos[0], img = await call('GET', `/photos/${p.id}/image`, C); ok(img.s === 200 && img.type === 'image/jpeg' && img.buf.length > 100, 'API Galeri: gambar foto bisa dibuka (200, image/jpeg)');
    const conf = sess.find(x => x.confirmed), d = conf.photos.find(x => x.sel); ok((await call('GET', `/photos/${d.id}/image?dl=1`, C)).s === 200, 'API Galeri: foto terpilih di sesi terkonfirmasi bisa diunduh');
    const m = (await call('GET', '/master')).j; ok(m.POSES[1].filter(u => /^\/img\/pose-1-0\d\.jpg$/.test(u)).length === 4 && !Object.values(m.POSES).flat().includes('/img/pose-placeholder.jpg'), 'API master: POSES[1] berisi 4 foto pose asli, tanpa placeholder');
    const rev = (await call('GET', '/admin/revenue', AD)).j; ok(rev.daily.slice(0, 6).every(x => x.n >= 1 && x.total > 0), 'API dashboard: batang grafik pada hari -6 s.d. -1');
    const cs = (await call('GET', '/admin/customers', AD)).j; ok(cs.filter(x => x.photos > 0).length >= 4, 'API Customers: kolom foto terisi untuk customer demo dan contoh');
  } finally { s.kill(); }

  // tanpa foto contoh: seed tetap berhasil, sesi tanpa foto dengan peringatan
  { const r = runSeed(EMPTY); ok(r.status === 0 && /^Foto    : 0 foto di 0 sesi/m.test(r.stdout) && /foto contoh/i.test(r.stderr), 'tanpa foto contoh (DEMO_ASSETS_DIR kosong): berhasil, 0 foto, ada peringatan');
    ok(fs.readdirSync(UP).length === 0, 'tanpa foto contoh: berkas foto seed lama tetap dibersihkan'); }

  console.log(`\n${n} tes lulus`); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(0);
})().catch(e => { console.error('✘ GAGAL:', e.message); process.exit(1); });
