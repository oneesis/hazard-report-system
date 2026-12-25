// node lib/rekap-mingguan.test.js
const assert = require('assert');
const { rencanakanRekap } = require('./rekap-mingguan');

const roster = [
  { NIK: '1', NAMA: 'ANDI', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'HCA', JABATAN: 'STAFF' },
  { NIK: '2', NAMA: 'BUDI', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'HCA', JABATAN: 'HCA SECTION HEAD' },
  { NIK: '3', NAMA: 'CICI', PERUSAHAAN: 'PT CK', DEPARTEMEN: 'TSE', JABATAN: 'DEPT. HEAD TSE' },
  { NIK: '4', NAMA: 'DEDI', PERUSAHAAN: 'PT CK', DEPARTEMEN: 'TSE', JABATAN: 'SEC. HEAD LTP' },
  { NIK: '5', NAMA: 'EKO', PERUSAHAAN: 'PT CK', DEPARTEMEN: 'TSE', JABATAN: 'MEKANIK' },
  { NIK: '9', NAMA: 'LAMA', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'HCA', JABATAN: 'HCA SECTION HEAD', ROLE: 'DELETED' },
];
const lap = [
  { id: 'H1', status: 'OPEN', nik_pic: '1', batas: '2026-12-01', plan: '' },
  { id: 'H2', status: 'PROGRESS', nik_pic: '1', batas: '2026-12-30', plan: 'approved' },
  { id: 'H3', status: 'CLOSED', nik_pic: '1', batas: '2026-12-01' },
  { id: 'H4', status: 'FOLLOWUP', nik_pic: '1', batas: '2026-12-01' },
  { id: 'I1', status: '', nik_pic: '5', batas: '2026-12-20', plan: '', sendiri: true },
  { id: 'H5', status: 'OPEN', nik_pic: '', nama_pic: 'KONTRAKTOR X', dep: 'plant', pt: 'pt oFN', batas: '' },
];
const r = rencanakanRekap(lap, roster, '2026-12-22');

assert.strictEqual(r.total, 4); // CLOSED & FOLLOWUP tidak ikut; status kosong = OPEN
assert.strictEqual(r.telat, 2);
const andi = r.pic.find((p) => p.nik === '1');
assert.deepStrictEqual(andi.list.map((l) => l.id), ['H1', 'H2']); // paling telat dulu
assert.strictEqual(andi.list[0].telat, 21);
assert.match(andi.list[1].langkah, /siap closing/);
assert.match(r.pic.find((p) => p.nik === '5').list[0].langkah, /langsung closing/);
const dep = (pt, d) => r.departemen.find((x) => x.pt === pt && x.dep === d);
assert.deepStrictEqual(dep('PT EBL', 'HCA').kepala.map((k) => k.nama), ['BUDI']); // tanpa Dept Head → Section Head; DELETED dilewati
assert.deepStrictEqual(dep('PT CK', 'TSE').kepala.map((k) => k.nama), ['CICI']); // Dept Head didahulukan
assert.deepStrictEqual(dep('PT OFN', 'PLANT').kepala, []); // PIC di luar roster: pakai data laporan
assert.strictEqual(r.pic.find((p) => p.nama === 'KONTRAKTOR X').list.length, 1);
// Tanpa Dept/Section Head → PJO perusahaan; beberapa departemen ke orang yang sama → satu email gabungan.
const r2 = rencanakanRekap([
  { id: 'O1', status: 'OPEN', nik_pic: 'o1', batas: '2026-12-01' },
  { id: 'O2', status: 'OPEN', nik_pic: 'o2', batas: '2026-11-01' },
], [
  { NIK: 'o1', NAMA: 'A', PERUSAHAAN: 'PT OFN', DEPARTEMEN: 'HCGA', JABATAN: 'ADMIN' },
  { NIK: 'o2', NAMA: 'B', PERUSAHAAN: 'PT OFN', DEPARTEMEN: 'TECHNICAL', JABATAN: 'MEKANIK' },
  { NIK: 'pj', NAMA: 'ADHI', PERUSAHAAN: 'PT OFN', DEPARTEMEN: 'OPERASIONAL', JABATAN: 'PENANGGUNG JAWAB OPERASIONAL' },
], '2026-12-22');
assert.strictEqual(r2.departemen.length, 1);
assert.deepStrictEqual(r2.departemen[0].kepala.map((k) => k.nama), ['ADHI']);
assert.deepStrictEqual(r2.departemen[0].list.map((l) => l.id), ['O2', 'O1']); // gabungan tetap paling terlambat dulu
const r3 = rencanakanRekap([{ id: 'K1', status: 'OPEN', nik_pic: 'h1' }], [
  { NIK: 'h1', NAMA: 'STAF', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'HOO', JABATAN: 'ADMIN' },
  { NIK: 'kt', NAMA: 'BAMBANG', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'HOO', JABATAN: 'KEPALA TEKNIK TAMBANG' },
], '2026-12-22');
assert.deepStrictEqual(r3.departemen[0].kepala.map((k) => k.nama), ['BAMBANG']); // HOO tanpa Section Head → KTT
// PT SCI tanpa kepala/PJO → Ibnu Mulkhan (sementara); begitu ada PJO, dia yang menerima.
const sci = [{ NIK: 's1', NAMA: 'Mamat', PERUSAHAAN: 'PT SCI', DEPARTEMEN: 'QC', JABATAN: 'Inspector' },
  { NIK: 's2', NAMA: 'Ibnu Mulkhan Ar Rachmani', PERUSAHAAN: 'PT SCI', DEPARTEMEN: 'QSHE', JABATAN: 'QSHE Officer' }];
const kepalaSci = (rs) => rencanakanRekap([{ id: 'S1', status: 'OPEN', nik_pic: 's1' }], rs, '2026-12-25').departemen[0].kepala.map((k) => k.nama);
assert.deepStrictEqual(kepalaSci(sci), ['Ibnu Mulkhan Ar Rachmani']);
assert.deepStrictEqual(kepalaSci([...sci, { NIK: 's3', NAMA: 'BARU', PERUSAHAAN: 'PT SCI', DEPARTEMEN: 'QC', JABATAN: 'PJO' }]), ['BARU']);
// RML "Produksi" & "Production" dipisah: masing-masing ke Section Head-nya sendiri.
const r4 = rencanakanRekap([{ id: 'P1', status: 'OPEN', nik_pic: 'a' }, { id: 'P2', status: 'OPEN', nik_pic: 'b' }], [
  { NIK: 'a', NAMA: 'A', PERUSAHAAN: 'PT RML', DEPARTEMEN: 'PRODUKSI', JABATAN: 'PRODUCTION SECTION HEAD' },
  { NIK: 'b', NAMA: 'B', PERUSAHAAN: 'PT RML', DEPARTEMEN: 'Production', JABATAN: 'OB SECTION HEAD' },
], '2026-12-25');
assert.deepStrictEqual(r4.departemen.map((d) => [d.dep, d.list.length, d.kepala.map((k) => k.nama).join()]), [['PRODUKSI', 1, 'A'], ['PRODUCTION', 1, 'B']]);
console.log('rekap-mingguan OK');

// Email HTML: tautan per laporan, teks di-escape, batas 100 baris.
const { htmlEmailKepala, htmlEmailPic, htmlTabelLaporan } = require('./rekap-mingguan');
const hca = dep('PT EBL', 'HCA');
hca.list[0].desc = '<script>x</script> Oli tumpah';
const h = htmlEmailKepala({ ...hca, nama: 'BUDI' }, 'https://app');
assert.match(h, /href="https:\/\/app\/laporan-detail\.html\?id=H1"/);
assert.ok(!h.includes('<script>') && h.includes('&lt;script&gt;'));
assert.match(h, /Ringkasan per PIC/);
assert.ok(!htmlEmailPic({ nama: 'ANDI', list: hca.list }, 'https://app').includes('>PIC<')); // email PIC tanpa kolom PIC
const banyak = Array.from({ length: 105 }, (_, i) => ({ id: 'H' + i, telat: 0, batas: '', langkah: 'perlu rencana tindakan', nama_pic: 'X' }));
assert.match(htmlTabelLaporan(banyak, 'https://app'), /dan 5 laporan lainnya/);
console.log('rekap-mingguan HTML OK');

// PIC menumpuk (≥20 terlambat) disorot di email kepala & SHE
const { picMenumpuk } = require('./rekap-mingguan');
const tumpuk = Array.from({ length: 22 }, (_, i) => ({ id: 'X' + i, nama_pic: 'TIDI', telat: i < 20 ? 5 : 0, langkah: '' }))
  .concat([{ id: 'Y', nama_pic: 'ANDI', telat: 3, langkah: '' }]);
assert.deepStrictEqual(picMenumpuk(tumpuk), [{ nama: 'TIDI', total: 22, telat: 20 }]);
assert.match(htmlEmailKepala({ nama: 'K', dep: 'HCA', pt: 'PT EBL', list: tumpuk }, 'https://x'), /Perlu perhatian:<\/b> TIDI \(20 terlambat dari 22\)/);
assert.doesNotMatch(htmlEmailKepala({ nama: 'K', dep: 'HCA', pt: 'PT EBL', list: tumpuk.slice(2) }, 'https://x'), /Perlu perhatian/);

// Temuan yang DIBUAT tim dikelompokkan ke departemen pelapor (bukan PIC); departemen tanpa laporan terbuka tetap dapat email.
const rt = rencanakanRekap([{ id: 'H1', status: 'OPEN', nik_pic: '5' }], roster, '2026-12-25', [
  { id: 'H8', status: 'CLOSED', nik: '1', tgl: '2026-12-20', desc: '<b>x</b>' }, { id: 'INSP-9', status: '', nik: '1', tgl: '2026-12-22' }]);
const th = rt.departemen.find((d) => d.dep === 'HCA');
assert.deepStrictEqual([th.list.length, th.temuan.map((t) => t.id), th.kepala[0].nama], [0, ['H8', 'INSP-9'], 'BUDI']);
assert.strictEqual(rt.departemen.find((d) => d.dep === 'TSE').temuan.length, 0);
assert.strictEqual(rt.total, 1); // temuan tidak menambah hitungan laporan terbuka
const ht = htmlEmailKepala({ ...th, nama: 'BUDI' }, 'https://app');
assert.ok(ht.includes('timmu (7 hari terakhir): 2') && ht.includes('Belum selesai') && !ht.includes('<b>x</b>'));
assert.match(htmlEmailKepala({ ...th, nama: 'B', temuan: [{ id: 'H7', status: 'FOLLOWUP', nama: 'A' }] }, 'https://app'), /Closing menunggu persetujuan/);
// Email kepala: 40 laporan paling terlambat, total tetap lengkap, di bawah batas potong Gmail.
const hb = htmlEmailKepala({ nama: 'B', dep: 'HCA', pt: 'PT EBL', list: banyak }, 'https://app');
assert.ok(hb.includes('40 paling terlambat') && hb.includes('dan 65 laporan lainnya') && hb.includes('>105<') && !hb.includes('id=H40"'));
assert.ok(Buffer.byteLength(hb) < 100e3);
const hp = htmlEmailPic({ nama: 'X', list: banyak }, 'https://app'); // email PIC: batas yang sama
assert.ok(hp.includes('40 paling terlambat') && hp.includes('dan 65 laporan lainnya') && hp.includes('>105<') && !hp.includes('id=H40"'));
assert.ok(!/<th [^>]*color:#fff/.test(hb)); // judul kolom terbaca walau warna latar dibuang
console.log('temuan tim OK');
