// Tes seed:session (lingkungan demo): booking customer demo yang sudah dibayar di slot jam ini (atau jam berikutnya), belum check-in;
// admin check-in sendiri di Admin → Booking, lalu tablet menampilkan Mulai Sesi dan foto masuk ke Galeri customer demo lewat alur biasa.
// --checkin: booking langsung sudah check-in.
// Jam server dan seed digeser (TEST_CLOCK_OFFSET_MS) agar aturan jam dapat diuji kapan saja.
// Jalankan: node --disable-warning=ExperimentalWarning test-seed-session.js
const { spawn, spawnSync } = require('child_process'), assert = require('assert'), os = require('os'), path = require('path'), fs = require('fs');
const PORT = 3973, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'snapia-seedsess-')), B = `http://localhost:${PORT}/api`, TZ = 420;
const D = new Date(Date.now() + 864e5 + TZ * 60000).toISOString().slice(0, 10); // besok (WIB)
const at = hm => Date.parse(`${D}T${hm}:00Z`) - TZ * 60000 - Date.now(); // offset jam agar "sekarang" = besok pukul hm WIB
const ENVF = path.join(TMP, 'demo.env'), DBF = path.join(TMP, 't.db');
const envText = extra => ['DB_FILE=' + DBF, 'DEMO_ADMIN_USER=admindemo', 'DEMO_ADMIN_PASS=Admin12345x', 'DEMO_CUSTOMER_NAME=Pelanggan Demo', 'DEMO_CUSTOMER_EMAIL=demo@selfiebox.test',
  'DEMO_CUSTOMER_PHONE=081200000000', 'DEMO_CUSTOMER_PASS=rahasia1', 'DEMO_DATA=', ...extra].join('\n');
fs.writeFileSync(ENVF, envText(['DEMO_SESSION_STUDIO=1', 'DEMO_SESSION_PACKAGE=2']));
const childEnv = offset => { const env = { ...process.env, TEST_CLOCK_OFFSET_MS: String(offset), UPLOAD_DIR: path.join(TMP, 'up') }; delete env.DB_FILE; return env; }; // DB_FILE dari berkas env tes
const node = (file, offset, ...flags) => spawnSync('node', ['--disable-warning=ExperimentalWarning', file, ...flags, ENVF], { cwd: __dirname, encoding: 'utf8', env: childEnv(offset) });
const srv = spawn('node', ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: __dirname, env: { ...process.env, PORT, DB_FILE: DBF, UPLOAD_DIR: path.join(TMP, 'up'), MEDIA_DIR: path.join(TMP, 'media'), ADMIN_PASS: 'Admin#99999', AUTH_RATE_LIMIT: '100', TEST_CLOCK_OFFSET_MS: String(at('10:20')) } });
srv.stderr.on('data', d => process.stderr.write(d));
const call = async (m, p, body, tok) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && m !== 'GET' ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
(async () => {
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/master'); break; } catch { await wait(100); } }
  let n = 0; const ok = (c, m) => { assert(c, m); console.log('✔', m); n++; };

  // ----- belum ada customer demo -----
  { const r = node('seed-session.js', at('10:20')); ok(r.status === 1 && /npm run seed:demo/.test(r.stderr), 'tanpa customer demo: berhenti dan menyuruh menjalankan seed:demo dulu'); }
  ok(node('seed-demo.js', at('10:20')).status === 0, 'fixture: seed:demo membuat admin dan customer demo');
  const AD = (await call('POST', '/admin/login', { username: 'admindemo', password: 'Admin12345x' })).j.token, C = (await call('POST', '/auth/login', { email: 'demo@selfiebox.test', password: 'rahasia1' })).j.token;
  ok(AD && C, 'fixture: admin dan customer demo masuk');

  // ----- 10.20: slot jam ini (sisa 30 menit) -----
  const r1 = node('seed-session.js', at('10:20'));
  ok(r1.status === 0 && /Studio Mawar/.test(r1.stdout) && /10:00-10:50/.test(r1.stdout) && /belum check-in/.test(r1.stdout) && /Admin → Booking/.test(r1.stdout) && /Mulai Sesi sekarang/.test(r1.stdout), 'seed:session 10.20: slot 10.00-10.50 di studio DEMO_SESSION_STUDIO, belum check-in, langkah check-in dicetak');
  const list = (await call('GET', '/admin/bookings', null, AD)).j, b = list.find(x => x.slot === `${D} 10:00`);
  ok(b && b.status === 'Terbayar' && b.pay_status === 'paid' && !b.checked_in_at && b.studio === 'Studio Mawar' && b.email === 'demo@selfiebox.test', 'booking customer demo: Terbayar, pembayaran paid, belum check-in');
  { const d = (await call('GET', `/admin/bookings/${b.id}`, null, AD)).j; ok(d.package_id === 2 && d.amount > 0 && d.studio_session_id, 'paket DEMO_SESSION_PACKAGE, total terisi, tertaut ke sesi studio'); }
  { const mine = (await call('GET', '/bookings', null, C)).j; ok(mine.some(x => x.id === b.id && !x.checked_in_at), 'booking tampil di Booking Saya customer demo (belum check-in)'); }
  { const r = node('seed-session.js', at('10:22')); ok(r.status === 0 && /sudah ada/.test(r.stdout) && (await call('GET', '/admin/bookings', null, AD)).j.filter(x => x.slot === `${D} 10:00`).length === 1, 'dijalankan lagi: booking yang sama dipakai, tidak dobel'); }

  // ----- alur nyata: check-in admin, tablet, Galeri customer -----
  { const live = (await call('GET', '/admin/studios/1/live', null, AD)).j; ok(live.state === 'idle' && live.next.booking_id === b.id && !live.next.checked_in, 'tablet sebelum check-in: Menunggu check-in, booking demo sebagai berikutnya'); }
  { const d = (await call('GET', `/admin/bookings/${b.id}`, null, AD)).j; ok(!d.checkin_block, 'Detail booking: tombol Check-in aktif'); }
  ok((await call('POST', `/admin/bookings/${b.id}/checkin`, {}, AD)).s === 200, 'admin check-in di Admin → Booking → Detail');
  { const r = node('seed-session.js', at('10:23')); ok(r.status === 0 && /sudah ada/.test(r.stdout) && /sudah check-in/.test(r.stdout), 'dijalankan lagi setelah check-in: check-in tidak dibatalkan'); }
  { const live = (await call('GET', '/admin/studios/1/live', null, AD)).j; ok(live.state === 'ready' && live.booking.booking_id === b.id && live.booking.can_start && live.booking.customer === 'Pelanggan', 'tablet: Halo, Pelanggan! + Mulai Sesi aktif'); }
  const se = (await call('POST', `/admin/bookings/${b.id}/start`, {}, AD)).j; ok(se.status === 'Aktif', 'Mulai Sesi di tablet');
  ok((await call('POST', `/admin/photo-sessions/${se.id}/photos`, { img: JPG }, AD)).s === 200, 'foto diambil di tablet');
  ok((await call('POST', `/admin/photo-sessions/${se.id}/end`, { password: 'Admin12345x' }, AD)).j.status === 'Selesai', 'Akhiri Sesi dengan password admin demo');
  { const g = (await call('GET', '/sessions', null, C)).j; ok(g.some(s => s.id === se.id && s.photos.length === 1), 'foto masuk ke Galeri customer demo'); }
  { const r = node('seed-session.js', at('10:25')); ok(r.status === 1 && /sudah dipakai/.test(r.stderr), 'slot yang sesinya sudah selesai: berhenti dengan pesan (ganti studio atau tunggu jam berikutnya)'); }

  // ----- 10.40: sisa < 15 menit → jam berikutnya -----
  const r2 = node('seed-session.js', at('10:40'));
  ok(r2.status === 0 && /11:00-11:50/.test(r2.stdout) && /mulai pukul 11:00/.test(r2.stdout), 'seed:session 10.40: slot 11.00-11.50, Mulai Sesi mulai pukul 11.00');
  { const b2 = (await call('GET', '/admin/bookings', null, AD)).j.find(x => x.slot === `${D} 11:00`); ok(b2 && !b2.checked_in_at && b2.status === 'Terbayar', 'booking jam berikutnya terbayar, belum check-in'); }
  { const r = node('seed-session.js', at('10:41'), '--checkin'), b2 = (await call('GET', '/admin/bookings', null, AD)).j.find(x => x.slot === `${D} 11:00`);
    ok(r.status === 0 && /sudah ada/.test(r.stdout) && b2.checked_in_at && !/Admin → Booking/.test(r.stdout), '--checkin pada booking yang ada: langsung check-in, tanpa langkah check-in'); }
  fs.writeFileSync(ENVF, envText(['DEMO_SESSION_STUDIO=3', 'DEMO_SESSION_PACKAGE=1']));
  { const r = node('seed-session.js', at('10:45'), '--checkin'), b3 = (await call('GET', '/admin/bookings', null, AD)).j.find(x => x.slot === `${D} 11:00` && x.studio === 'Studio Anggrek');
    ok(r.status === 0 && /dibuat/.test(r.stdout) && b3 && b3.checked_in_at, '--checkin booking baru: sudah check-in'); }
  fs.writeFileSync(ENVF, envText(['DEMO_SESSION_STUDIO=1', 'DEMO_SESSION_PACKAGE=2']));

  // ----- slot dipakai customer lain, di luar jam sesi, studio/paket tidak valid -----
  const other = (await call('POST', '/auth/register', { name: 'Ana', email: 'ana@x.id', phone: '0811111111', password: 'secret1' })).j.token;
  { const bk = (await call('POST', '/bookings', { package_id: 1, studio_id: 1, date: `${D} 12:00` }, other)).j; await call('POST', `/bookings/${bk.id}/pay`, { method: 'QRIS' }, other);
    const r = node('seed-session.js', at('12:05')); ok(r.status === 1 && /sudah dipakai booking lain/.test(r.stderr) && /DEMO_SESSION_STUDIO/.test(r.stderr), 'slot dipakai customer lain: berhenti, sarankan ganti DEMO_SESSION_STUDIO'); }
  for (const hm of ['07:30', '07:55', '20:40', '21:10']) { const r = node('seed-session.js', at(hm)); ok(r.status === 1 && /08\.00-20\.50/.test(r.stderr), `pukul ${hm}: di luar jam sesi, berhenti dengan pesan`); }
  fs.writeFileSync(ENVF, envText(['DEMO_SESSION_STUDIO=99', 'DEMO_SESSION_PACKAGE=2']));
  { const r = node('seed-session.js', at('13:10')); ok(r.status === 1 && /DEMO_SESSION_STUDIO/.test(r.stderr), 'studio tidak ada: berhenti dengan pesan'); }
  { const r = node('seed-session.js', at('13:10'), '--checkn'); ok(r.status === 1 && /--checkin/.test(r.stderr), 'flag tidak dikenal: berhenti dengan pesan'); }
  fs.writeFileSync(ENVF, envText(['DEMO_SESSION_STUDIO=2', 'DEMO_SESSION_PACKAGE=99']));
  { const r = node('seed-session.js', at('13:10')); ok(r.status === 1 && /DEMO_SESSION_PACKAGE/.test(r.stderr), 'paket tidak ada: berhenti dengan pesan'); }
  fs.writeFileSync(ENVF, envText([]));
  { const r = node('seed-session.js', at('13:10')); ok(r.status === 0 && /13:00-13:50/.test(r.stdout), 'tanpa DEMO_SESSION_*: studio pertama dan paket aktif pertama'); }
  { const bk = (await call('POST', '/bookings', { package_id: 1, studio_id: 1, date: `${D} 14:00` }, other)).j; await call('POST', `/bookings/${bk.id}/pay`, { method: 'QRIS' }, other);
    const r = node('seed-session.js', at('14:05')); ok(r.status === 0 && /Studio Melati, .* 14:00-14:50/.test(r.stdout), 'tanpa DEMO_SESSION_STUDIO, slot studio pertama dipakai customer lain: studio berikutnya yang kosong');
    const again = node('seed-session.js', at('14:06')); ok(again.status === 0 && /sudah ada/.test(again.stdout) && /Studio Melati/.test(again.stdout), 'dijalankan lagi: booking demo di studio itu dipakai lagi'); }

  // ----- seed:demo dengan DEMO_DATA=1 diakhiri sesi yang bisa di-check-in -----
  fs.writeFileSync(ENVF, envText(['DEMO_DATA=1']));
  { const r = node('seed-demo.js', at('15:20')), AD2 = (await call('POST', '/admin/login', { username: 'admindemo', password: 'Admin12345x' })).j.token; // seed:demo memperbarui password admin → masuk lagi
    const b4 = (await call('GET', '/admin/bookings', null, AD2)).j.find(x => x.slot === `${D} 15:00` && x.email === 'demo@selfiebox.test');
    ok(r.status === 0 && /Sesi demo dibuat: .* 15:00-15:50/.test(r.stdout) && /Admin → Booking/.test(r.stdout), 'seed:demo DEMO_DATA=1 pukul 15.20: sesi demo 15.00-15.50 dibuat, langkah check-in dicetak');
    ok(b4 && b4.status === 'Terbayar' && !b4.checked_in_at, 'booking sesi demo: Terbayar, belum check-in');
    const d = (await call('GET', `/admin/bookings/${b4.id}`, null, AD2)).j; ok(!d.checkin_block, 'Detail booking: tombol Check-in aktif setelah seed:demo'); }
  // properti demo per studio (imk/dev/studio-properti-plan keputusan 8): upsert menurut (nama, studio), dijalankan ulang tidak menggandakan
  const demoProps = async () => { const t = (await call('POST', '/admin/login', { username: 'admindemo', password: 'Admin12345x' })).j.token; return (await call('GET', '/admin/properties', null, t)).j.filter(p => ['Kalung Mutiara', 'Rompi Denim'].includes(p.name)).map(p => `${p.name}@${p.studio_id}:${p.category}:${p.qty}`).sort().join(' '); };
  const WANT = 'Kalung Mutiara@1:Kalung:2 Kalung Mutiara@2:Kalung:4 Rompi Denim@2:Rompi:0 Rompi Denim@3:Rompi:3';
  ok(await demoProps() === WANT, 'seed:demo DEMO_DATA=1: Kalung Mutiara di studio 1 dan 2 (2, 4), Rompi Denim di studio 3 dan 2 (3, 0)');
  { const t = (await call('POST', '/admin/login', { username: 'admindemo', password: 'Admin12345x' })).j.token, k = (await call('GET', '/admin/properties', null, t)).j.find(p => p.name === 'Kalung Mutiara' && p.studio_id === 1);
    ok((await call('PATCH', `/admin/properties/${k.id}`, { qty: 9 }, t)).s === 200, 'fixture: jumlah Kalung Mutiara di studio 1 diubah admin'); }
  { const r = node('seed-demo.js', at('21:10')); ok(r.status === 0 && /Sesi demo dilewati/.test(r.stderr) && /08\.00-20\.50/.test(r.stderr) && /seed:session/.test(r.stderr), 'seed:demo di luar jam sesi: tetap berhasil, sesi demo dilewati dengan peringatan'); }
  ok(await demoProps() === WANT, 'seed:demo dijalankan ulang: properti demo tidak berganda, jumlahnya kembali ke nilai demo');
  fs.writeFileSync(ENVF, envText([]));
  { const r = node('seed-demo.js', at('15:25')); ok(r.status === 0 && !/Sesi demo/.test(r.stdout + r.stderr), 'seed:demo tanpa DEMO_DATA: tidak membuat sesi demo'); }

  console.log(`\n${n} tes lulus`); srv.kill(); process.exit(0);
})().catch(e => { console.error('✘ GAGAL:', e.message); srv.kill(); process.exit(1); });
