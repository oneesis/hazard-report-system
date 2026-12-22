// Rekap mingguan laporan Hazard & Inspeksi yang masih OPEN/PROGRESS (C5, 2026-12-22).
// Murni (tanpa I/O): dieksekusi Senin pagi oleh cronRekapMingguan di api/index.js.
//   - tiap PIC: daftar laporannya + langkah berikutnya
//   - kepala departemen PIC: Dept Head; bila roster tak punya Dept Head → Section Head departemen itu
//     (PT EBL hanya punya Section Head per 22 Des 2026)
//   - SHE: ringkasan semua departemen (termasuk yang tanpa kepala di roster)

const norm = (v) => String(v || '').trim().toUpperCase();
const RE_DEPT_HEAD = /DEPT\.?\s*HEAD|DEPARTMENT HEAD|DEPARTEMEN HEAD/;
const RE_SECT_HEAD = /SECTION HEAD|SECT?\.?\s*HEAD/;

function langkah(l) {
  if (l.status === 'PROGRESS' && l.plan === 'approved') return 'siap closing (kirim foto perbaikan)';
  if (l.plan === 'pending_review') return 'menunggu persetujuan rencana oleh pelapor';
  if (l.plan === 'rejected') return 'rencana ditolak, perlu direvisi';
  if (l.sendiri) return 'kamu pelapor & PIC, bisa langsung closing';
  return 'perlu rencana tindakan';
}

/** laporan: [{ id, status, nik_pic, nama_pic, dep, pt, batas, lokasi, plan, sendiri }], roster: baris karyawan. */
function rencanakanRekap(laporan, roster, today) {
  const hidup = roster.filter((r) => norm(r.ROLE) !== 'DELETED');
  const byNik = new Map(hidup.map((r) => [String(r.NIK || '').trim(), r]));
  const telat = (l) => /^\d{4}-\d{2}-\d{2}/.test(l.batas || '') && String(l.batas).slice(0, 10) < today;
  const hariTelat = (l) => (telat(l) ? Math.round((Date.parse(today) - Date.parse(String(l.batas).slice(0, 10))) / 864e5) : 0);

  const isi = laporan
    .filter((l) => ['OPEN', 'PROGRESS'].includes(norm(l.status) || 'OPEN'))
    .map((l) => {
      const k = byNik.get(String(l.nik_pic || '').trim());
      return { ...l, status: norm(l.status) || 'OPEN', dep: norm(k?.DEPARTEMEN || l.dep) || '(TANPA DEPARTEMEN)',
        pt: norm(k?.PERUSAHAAN || l.pt) || '-', nama_pic: k?.NAMA || l.nama_pic || '-', telat: hariTelat(l), langkah: langkah(l) };
    })
    .sort((a, b) => b.telat - a.telat);

  const kelompok = (kunci) => {
    const m = new Map();
    for (const l of isi) { const k = kunci(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
    return m;
  };

  const pic = [...kelompok((l) => String(l.nik_pic || l.nama_pic || '').trim())]
    .filter(([k]) => k && k !== '-')
    .map(([, list]) => ({ nik: String(list[0].nik_pic || '').trim(), nama: list[0].nama_pic, list }));

  const departemen = [...kelompok((l) => `${l.pt}|${l.dep}`)].map(([, list]) => {
    const { pt, dep } = list[0];
    const sedep = hidup.filter((r) => norm(r.PERUSAHAAN) === pt && norm(r.DEPARTEMEN) === dep);
    const dh = sedep.filter((r) => RE_DEPT_HEAD.test(norm(r.JABATAN)));
    const kepala = (dh.length ? dh : sedep.filter((r) => RE_SECT_HEAD.test(norm(r.JABATAN))))
      .map((r) => ({ nik: String(r.NIK || '').trim(), nama: r.NAMA, jabatan: r.JABATAN }));
    return { pt, dep, kepala, list };
  }).sort((a, b) => b.list.length - a.list.length);

  return { pic, departemen, total: isi.length, telat: isi.filter((l) => l.telat > 0).length };
}

module.exports = { rencanakanRekap, langkah };
