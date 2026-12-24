// PIC yang sudah keluar (2026-12-24): SISTER MINER menghapus baris roster karyawan yang resign, jadi
// laporan terbuka dengan nik_pic yang tak ada lagi di roster dialihkan ke atasannya — Section Head
// departemen PIC, lalu Dept Head, lalu PJO/KTT perusahaan. Ganti NRP aman: pindahNikLaporan
// (SISTER MINER) ikut memindahkan nik_pic. Murni (tanpa I/O); dieksekusi cronAlurLaporan.
const { RE_DEPT_HEAD, RE_SECT_HEAD, RE_PJO } = require('./rekap-mingguan');

const norm = (v) => String(v || '').trim().toUpperCase();

/** Atasan untuk departemen `dep` di perusahaan `pt`; null bila roster tak punya satu pun. */
function atasanDari(hidup, pt, dep) {
  const sept = hidup.filter((r) => norm(r.PERUSAHAAN) === norm(pt)).sort((a, b) => String(a.NIK).localeCompare(String(b.NIK)));
  const sedep = sept.filter((r) => norm(r.DEPARTEMEN) === norm(dep));
  const r = sedep.find((x) => RE_SECT_HEAD.test(norm(x.JABATAN))) || sedep.find((x) => RE_DEPT_HEAD.test(norm(x.JABATAN)))
    || sept.find((x) => RE_PJO.test(norm(x.JABATAN)));
  return r ? { nik: String(r.NIK).trim(), nama: r.NAMA || '', jabatan: r.JABATAN || '', departemen: r.DEPARTEMEN || '', perusahaan: r.PERUSAHAAN || '' } : null;
}

/** laporan: [{ tabel, id, nik_pic, nama_pic, dep, pt, dispute }]. Hasil: { alih: [{ ..., ke }], tanpaAtasan: [...] }. */
function rencanakanAlihPic(laporan, roster) {
  const hidup = roster.filter((r) => norm(r.ROLE) !== 'DELETED');
  const ada = new Set(hidup.map((r) => norm(r.NIK)));
  const alih = [], tanpaAtasan = [];
  for (const l of laporan) {
    if (!norm(l.nik_pic) || ada.has(norm(l.nik_pic)) || l.dispute === 'PENDING') continue;
    const ke = atasanDari(hidup, l.pt, l.dep);
    (ke ? alih : tanpaAtasan).push(ke ? { ...l, ke } : l);
  }
  return { alih, tanpaAtasan };
}

module.exports = { atasanDari, rencanakanAlihPic };
