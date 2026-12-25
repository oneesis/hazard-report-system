// Rekap mingguan laporan Hazard & Inspeksi yang masih OPEN/PROGRESS (C5, 2026-12-22).
// Murni (tanpa I/O): dieksekusi Senin pagi oleh cronRekapMingguan di api/index.js.
//   - tiap PIC: daftar laporannya + langkah berikutnya
//   - kepala departemen PIC: Dept Head; bila roster tak punya Dept Head → Section Head departemen itu
//     (PT EBL hanya punya Section Head per 22 Des 2026); tanpa keduanya → PJO perusahaan. Departemen dengan
//     penerima yang sama digabung jadi satu email. Isinya juga temuan yang DIBUAT tim seminggu terakhir
//     (dikelompokkan ke departemen pelapor, 25 Des 2026).
//   - SHE: ringkasan semua departemen (termasuk yang tanpa kepala di roster)

const norm = (v) => String(v || '').trim().toUpperCase();
const RE_DEPT_HEAD = /DEPT\.?\s*HEAD|DEPARTMENT HEAD|DEPARTEMEN HEAD/;
const RE_SECT_HEAD = /SECTION HEAD|SECT?\.?\s*HEAD/;
// Tanpa Dept/Section Head → pimpinan perusahaan: PJO (kontraktor, mis. PT OFN) atau KTT (PT EBL HOO), 22 Des 2026.
const RE_PJO = /\bPJO\b|PENANGGUNG JAWAB OPERAS|KEPALA TEKNIK TAMBANG|\bKTT\b/;
// Perusahaan yang rosternya tak punya kepala/PJO sama sekali → orang ini (sementara, keputusan user 25 Des 2026).
// Dicocokkan lewat nama karena SID-nya bisa berganti ke NRP. Begitu ada Section Head/PJO, otomatis tak dipakai.
const PENERIMA_SEMENTARA = { 'PT SCI': /^IBNU MULKHAN\b/ };
// Satu departemen yang tertulis dua nama di roster (25 Des 2026) → rekapnya disatukan.
// PT RML Produksi & Production SENGAJA tetap dipisah (keputusan user): Section Head-nya berbeda.
const DEP_SAMA = { 'PT OFN|OPERASIONAL': 'OPERATION' };
const namaDep = (pt, dep) => DEP_SAMA[`${norm(pt)}|${norm(dep)}`] || norm(dep);

function langkah(l) {
  if (l.status === 'PROGRESS' && l.plan === 'approved') return 'siap closing (kirim foto perbaikan)';
  if (l.plan === 'pending_review') return 'menunggu persetujuan rencana oleh pelapor';
  if (l.plan === 'rejected') return 'rencana ditolak, perlu direvisi';
  if (l.sendiri) return 'kamu pelapor & PIC, bisa langsung closing';
  return 'perlu rencana tindakan';
}

/** laporan: [{ id, status, nik_pic, nama_pic, dep, pt, batas, lokasi, plan, sendiri }], roster: baris karyawan.
 *  temuan: laporan yang DIBUAT 7 hari terakhir, semua status: [{ id, status, nik, nama, dep, pt, tgl, lokasi, desc, jenis, nama_pic }]
 *  → dikelompokkan ke departemen PELAPOR. */
function rencanakanRekap(laporan, roster, today, temuan = []) {
  const hidup = roster.filter((r) => norm(r.ROLE) !== 'DELETED');
  const byNik = new Map(hidup.map((r) => [String(r.NIK || '').trim(), r]));
  const telat = (l) => /^\d{4}-\d{2}-\d{2}/.test(l.batas || '') && String(l.batas).slice(0, 10) < today;
  const hariTelat = (l) => (telat(l) ? Math.round((Date.parse(today) - Date.parse(String(l.batas).slice(0, 10))) / 864e5) : 0);

  const isi = laporan
    .filter((l) => ['OPEN', 'PROGRESS'].includes(norm(l.status) || 'OPEN'))
    .map((l) => {
      const k = byNik.get(String(l.nik_pic || '').trim());
      const pt = norm(k?.PERUSAHAAN || l.pt) || '-';
      return { ...l, status: norm(l.status) || 'OPEN', dep: namaDep(pt, k?.DEPARTEMEN || l.dep) || '(TANPA DEPARTEMEN)', pt, nama_pic: k?.NAMA || l.nama_pic || '-', telat: hariTelat(l), langkah: langkah(l) };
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

  const grup = new Map([...kelompok((l) => `${l.pt}|${l.dep}`)].map(([k, list]) => [k, { pt: list[0].pt, dep: list[0].dep, list, temuan: [] }]));
  for (const t of temuan) {
    const k = byNik.get(String(t.nik || '').trim());
    const pt = norm(k?.PERUSAHAAN || t.pt) || '-', dep = namaDep(pt, k?.DEPARTEMEN || t.dep) || '(TANPA DEPARTEMEN)';
    if (!grup.has(`${pt}|${dep}`)) grup.set(`${pt}|${dep}`, { pt, dep, list: [], temuan: [] });
    grup.get(`${pt}|${dep}`).temuan.push({ ...t, status: norm(t.status) || 'OPEN', nama: k?.NAMA || t.nama || '-' });
  }
  const perDep = [...grup.values()].map(({ pt, dep, list, temuan }) => {
    const sept = hidup.filter((r) => norm(r.PERUSAHAAN) === pt);
    const sedep = sept.filter((r) => namaDep(pt, r.DEPARTEMEN) === dep);
    const kepala = [
      sedep.filter((r) => RE_DEPT_HEAD.test(norm(r.JABATAN))),
      sedep.filter((r) => RE_SECT_HEAD.test(norm(r.JABATAN))),
      sept.filter((r) => RE_PJO.test(norm(r.JABATAN))),
      sept.filter((r) => PENERIMA_SEMENTARA[pt]?.test(norm(r.NAMA))),
    ].find((c) => c.length) || [];
    return { pt, dep, list, temuan, kepala: kepala.map((r) => ({ nik: String(r.NIK || '').trim(), nama: r.NAMA, jabatan: r.JABATAN })) };
  });
  // Satu penerima untuk beberapa departemen (mis. PJO) → satu email gabungan.
  const gabung = new Map();
  for (const d of perDep) {
    const k = d.kepala.length ? `${d.pt}|${d.kepala.map((x) => x.nik).sort().join(',')}` : `${d.pt}|${d.dep}`;
    const g = gabung.get(k);
    if (g) { g.dep += `, ${d.dep}`; g.list = [...g.list, ...d.list].sort((a, b) => b.telat - a.telat); g.temuan = [...g.temuan, ...d.temuan]; } else gabung.set(k, { ...d });
  }
  const departemen = [...gabung.values()].sort((a, b) => b.list.length - a.list.length || b.temuan.length - a.temuan.length);

  return { pic, departemen, total: isi.length, telat: isi.filter((l) => l.telat > 0).length };
}

// ── Email HTML (2026-12-22): tabel dengan tautan per laporan. Gaya inline — Gmail/Outlook membuang <style>.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Tulisan gelap di latar muda: tetap terbaca bila aplikasi email membuang warna latar (25 Des 2026).
const TH = 'style="background:#e8eef7;color:#00205B;border-bottom:2px solid #00205B;text-align:left;padding:8px 10px;font-size:12px;font-weight:700"';
const td = (x = '') => `style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;vertical-align:top;${x}"`;
const tabel = (kepala, baris) => `<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;margin:6px 0 18px">
  <tr>${kepala.map((k) => `<th ${TH}>${k}</th>`).join('')}</tr>${baris.join('')}</table>`;
const judul = (t) => `<h3 style="margin:18px 0 4px;font-size:15px;color:#00205B">${t}</h3>`;
const warnaLangkah = (s) => (/siap closing|langsung closing/.test(s) ? '#15803d' : /menunggu/.test(s) ? '#64748b' : '#b45309');
const ringkasTeks = (s, n = 90) => {
  const t = String(s || '').replace(/^\s*\d+\.\s*/, '').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(t)) return ''; // kosong / hanya "." atau "-"
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const NAMA_INSPEKSI = { INS_CB: 'Inspeksi Conveyor Belt', INS_JA: 'Inspeksi Jalan Angkut', INS_MD: 'Inspeksi Mess dan Dapur', INS_KG: 'Inspeksi Kantor & Gudang',
  INS_SP: 'Inspeksi Settling Pond', INS_T: 'Inspeksi Tambang', INS_TB: 'Inspeksi Tangki BBM', INS_WS: 'Inspeksi Workshop' };

/** Tabel laporan: ID + temuan bisa diklik ke halaman detail; paling terlambat di atas (urutan list). */
function htmlTabelLaporan(list, app, { maks = 100, kolomPic = true } = {}) {
  const baris = list.slice(0, maks).map((l, i) => {
    const url = `${app}/laporan-detail.html?id=${encodeURIComponent(l.id)}`;
    const jenis = String(l.id).startsWith('INSP') ? 'Inspeksi' : 'Hazard';
    const batas = l.telat > 0
      ? `<b style="color:#b91c1c">Terlambat ${l.telat} hari</b><br><span style="color:#64748b;font-size:12px">${esc(String(l.batas).slice(0, 10))}</span>`
      : esc(String(l.batas || '-').slice(0, 10));
    return `<tr${i % 2 ? ' style="background:#f8fafc"' : ''}>
      <td ${td('color:#64748b')}>${i + 1}</td>
      <td ${td()}><a href="${url}" style="color:#00205B;font-weight:700;text-decoration:none">${esc(l.id)}</a>
        <span style="color:#64748b;font-size:12px"> · ${jenis}</span><br>
        <a href="${url}" style="color:#1e293b;text-decoration:none">${esc(ringkasTeks(l.desc) || (jenis === 'Inspeksi' ? NAMA_INSPEKSI[l.jenis] || 'Temuan inspeksi' : 'Tanpa deskripsi'))}</a>
        ${l.lokasi ? `<br><span style="color:#64748b;font-size:12px">${esc(l.lokasi)}</span>` : ''}</td>
      ${kolomPic ? `<td ${td()}>${esc(l.nama_pic)}</td>` : ''}
      <td ${td(`color:${warnaLangkah(l.langkah)};font-weight:600`)}>${esc(l.langkah)}</td>
      <td ${td('white-space:nowrap')}>${batas}</td></tr>`;
  });
  const sisa = list.length - Math.min(list.length, maks);
  return tabel(['No', 'Laporan', ...(kolomPic ? ['PIC'] : []), 'Langkah berikutnya', 'Batas waktu'], baris)
    + (sisa > 0 ? `<p style="margin:-10px 0 18px;font-size:12px;color:#64748b">... dan ${sisa} laporan lainnya (lihat di ONE-SAP).</p>` : '');
}

/** Ringkasan per PIC: total, terlambat, siap closing, perlu rencana — PIC dengan laporan terbanyak di atas. */
function htmlTabelPerPic(list) {
  const m = new Map();
  for (const l of list) {
    const x = m.get(l.nama_pic) || { total: 0, telat: 0, siap: 0, rencana: 0 };
    x.total++; if (l.telat > 0) x.telat++;
    if (/closing/.test(l.langkah)) x.siap++; else if (/rencana tindakan|direvisi/.test(l.langkah)) x.rencana++;
    m.set(l.nama_pic, x);
  }
  const angka = (v, warna) => `<td ${td(`text-align:center;${v && warna ? `color:${warna};font-weight:700` : ''}`)}>${v}</td>`;
  return tabel(['PIC', 'Total', 'Terlambat', 'Siap closing', 'Perlu rencana'],
    [...m].sort((a, b) => b[1].total - a[1].total).map(([nama, x], i) => `<tr${i % 2 ? ' style="background:#f8fafc"' : ''}>
      <td ${td('font-weight:600')}>${esc(nama)}</td>${angka(x.total)}${angka(x.telat, '#b91c1c')}${angka(x.siap, '#15803d')}${angka(x.rencana, '#b45309')}</tr>`));
}

// PIC dengan tumpukan laporan terlambat sebanyak ini atau lebih disorot ke kepala departemen & SHE (2026-12-24).
const BATAS_MENUMPUK = 20;
/** [{ nama, total, telat }] PIC dengan ≥ BATAS_MENUMPUK laporan terlambat, terbanyak di atas. */
function picMenumpuk(list) {
  const m = new Map();
  for (const l of list) { const x = m.get(l.nama_pic) || { nama: l.nama_pic, total: 0, telat: 0 }; x.total++; if (l.telat > 0) x.telat++; m.set(l.nama_pic, x); }
  return [...m.values()].filter((x) => x.telat >= BATAS_MENUMPUK).sort((a, b) => b.telat - a.telat);
}
const kotakMenumpuk = (arr, saran) => !arr.length ? '' : `<div style="margin:10px 0 4px;padding:12px 14px;border:1px solid #fecaca;background:#fef2f2;border-radius:8px;font-size:13px;color:#7f1d1d">
    <b>Perlu perhatian:</b> ${arr.map((x) => `${esc(x.nama)} (${x.telat} terlambat dari ${x.total})`).join(', ')}.
    ${saran}</div>`;

const kotakAngka = (list) => {
  const telat = list.filter((l) => l.telat > 0).length;
  const sel = (n, label, warna) => `<td style="padding:10px 14px;border:1px solid #e2e8f0;border-radius:8px;text-align:center">
    <div style="font-size:22px;font-weight:800;color:${warna}">${n}</div><div style="font-size:12px;color:#64748b">${label}</div></td>`;
  return `<table role="presentation" cellspacing="6" cellpadding="0" style="margin:8px -6px 4px"><tr>
    ${sel(list.length, 'Open/Progress', '#00205B')}${sel(telat, 'Terlambat', '#b91c1c')}${sel(list.filter((l) => /closing/.test(l.langkah)).length, 'Siap closing', '#15803d')}</tr></table>`;
};

/** Temuan yang dibuat tim 7 hari terakhir: jumlah per pelapor + daftar bertautan (terbaru di atas). */
function htmlTemuanTim(temuan, app, maks = 50) {
  if (!temuan.length) return `${judul('Temuan yang dibuat timmu (7 hari terakhir)')}<p style="margin:0">Belum ada temuan Hazard atau Inspeksi dari timmu.</p>`;
  const selesai = (t) => t.status.startsWith('CLOSED');
  const m = new Map();
  for (const t of temuan) { const x = m.get(t.nama) || { hz: 0, ins: 0, selesai: 0 }; String(t.id).startsWith('INSP') ? x.ins++ : x.hz++; if (selesai(t)) x.selesai++; m.set(t.nama, x); }
  const zebra = (i) => (i % 2 ? ' style="background:#f8fafc"' : '');
  const angka = (v) => `<td ${td('text-align:center')}>${v}</td>`;
  const orang = [...m].sort((a, b) => b[1].hz + b[1].ins - a[1].hz - a[1].ins).map(([n, x], i) => `<tr${zebra(i)}>
      <td ${td('font-weight:600')}>${esc(n)}</td>${angka(x.hz)}${angka(x.ins)}${angka(x.selesai)}${angka(x.hz + x.ins - x.selesai)}</tr>`);
  const baris = [...temuan].sort((a, b) => String(b.tgl).localeCompare(String(a.tgl))).slice(0, maks).map((t, i) => {
    const url = `${app}/laporan-detail.html?id=${encodeURIComponent(t.id)}`, ins = String(t.id).startsWith('INSP');
    return `<tr${zebra(i)}><td ${td('white-space:nowrap')}>${esc(String(t.tgl || '-').slice(0, 10))}</td>
      <td ${td()}><a href="${url}" style="color:#00205B;font-weight:700;text-decoration:none">${esc(ringkasTeks(t.desc) || (ins ? NAMA_INSPEKSI[t.jenis] || 'Temuan inspeksi' : 'Tanpa deskripsi'))}</a>
        <br><span style="color:#64748b;font-size:12px">${ins ? 'Inspeksi' : 'Hazard'}${t.lokasi ? ` · ${esc(t.lokasi)}` : ''}</span></td>
      <td ${td()}>${esc(t.nama)}</td><td ${td()}>${esc(t.nama_pic || '-')}</td>
      <td ${td(`font-weight:600;color:${selesai(t) ? '#15803d' : '#b45309'}`)}>${selesai(t) ? 'Selesai' : t.status === 'FOLLOWUP' ? 'Closing menunggu persetujuan' : 'Belum selesai'}</td></tr>`;
  });
  const sisa = temuan.length - baris.length;
  return `${judul(`Temuan yang dibuat timmu (7 hari terakhir): ${temuan.length}`)}${tabel(['Pelapor', 'Hazard', 'Inspeksi', 'Selesai', 'Belum selesai'], orang)}
    ${tabel(['Tanggal', 'Temuan', 'Pelapor', 'PIC', 'Status'], baris)}${sisa > 0 ? `<p style="margin:-10px 0 18px;font-size:12px;color:#64748b">... dan ${sisa} temuan lainnya (lihat di ONE-SAP).</p>` : ''}`;
}

// Gmail memotong email di atas ±100 KB → daftar laporan dibatasi (angka total & ringkasan per PIC tetap lengkap).
const MAKS_EMAIL = 40;
const judulDaftar = (list) => judul(list.length > MAKS_EMAIL ? `Daftar laporan (${MAKS_EMAIL} paling terlambat)` : 'Daftar laporan (paling terlambat di atas)');
function htmlEmailKepala({ nama, dep, pt, list, temuan = [] }, app) {
  if (!list.length) return `<p style="margin:0 0 6px">Halo ${esc(nama)},</p>
    <p style="margin:0">Tidak ada laporan Open atau Progress dengan PIC dari departemen <b>${esc(dep)}</b> (${esc(pt)}).</p>${htmlTemuanTim(temuan, app)}`;
  return `<p style="margin:0 0 6px">Halo ${esc(nama)},</p>
    ${htmlTemuanTim(temuan, app)}${judul('Laporan yang harus diselesaikan timmu')}
    <p style="margin:0">Berikut laporan Hazard &amp; Inspeksi dengan PIC dari departemen <b>${esc(dep)}</b> (${esc(pt)}) yang masih <b>Open</b> atau <b>Progress</b>.</p>
    ${kotakAngka(list)}${kotakMenumpuk(picMenumpuk(list), `Tumpukan sebesar ini sulit diselesaikan sendiri. Mohon dibahas langsung dengan PIC tersebut, dan minta PIC memakai tombol "Bukan PIC saya" untuk laporan yang bukan tanggung jawabnya.`)}
    ${judul('Ringkasan per PIC')}${htmlTabelPerPic(list)}
    ${judulDaftar(list)}${htmlTabelLaporan(list, app, { maks: MAKS_EMAIL })}
    <p style="margin:0">Mohon bantu dorong PIC di departemenmu untuk menyelesaikannya. Klik nomor laporan untuk membuka detailnya.</p>`;
}

function htmlEmailPic({ nama, list }, app) {
  return `<p style="margin:0 0 6px">Halo ${esc(nama)},</p>
    <p style="margin:0">Berikut laporan yang masih <b>Open</b> atau <b>Progress</b> dengan kamu sebagai PIC.</p>
    ${kotakAngka(list)}${judulDaftar(list)}${htmlTabelLaporan(list, app, { kolomPic: false, maks: MAKS_EMAIL })}
    <p style="margin:0">Buka menu <a href="${app}/tugas-saya.html" style="color:#00205B;font-weight:700">Tugas Saya</a>: laporan yang siap closing bisa ditutup sekaligus dengan satu foto perbaikan.</p>`;
}

/** Ringkasan SHE: satu baris per departemen PIC. */
function htmlEmailShe(departemen, total, telat) {
  const baris = departemen.map((d, i) => {
    const t = d.list.filter((l) => l.telat > 0).length;
    return `<tr${i % 2 ? ' style="background:#f8fafc"' : ''}><td ${td('font-weight:600')}>${esc(d.dep)}</td><td ${td()}>${esc(d.pt)}</td>
      <td ${td('text-align:center')}>${d.temuan?.length || 0}</td><td ${td('text-align:center')}>${d.list.length}</td><td ${td(`text-align:center;${t ? 'color:#b91c1c;font-weight:700' : ''}`)}>${t}</td>
      <td ${td(d.kepala.length ? '' : 'color:#b91c1c')}>${esc(d.kepala.map((k) => k.nama).join(', ') || 'Tidak ada di roster')}</td></tr>`;
  });
  return `<p style="margin:0">Rekap laporan Hazard &amp; Inspeksi yang masih Open/Progress per departemen PIC: <b>${total}</b> laporan, <b style="color:#b91c1c">${telat}</b> terlambat.
    Tiap PIC dan kepala departemennya menerima rinciannya masing-masing.</p>
    ${kotakMenumpuk(picMenumpuk(departemen.flatMap((d) => d.list)), `PIC dengan ${BATAS_MENUMPUK}+ laporan terlambat. Kepala departemennya menerima sorotan yang sama.`)}
    ${judul('Per departemen')}${tabel(['Departemen', 'Perusahaan', 'Temuan dibuat (7 hari)', 'Belum selesai', 'Terlambat', 'Penerima rekap'], baris)}`;
}

module.exports = { RE_DEPT_HEAD, RE_SECT_HEAD, RE_PJO, rencanakanRekap, picMenumpuk, langkah, htmlTabelLaporan, htmlTabelPerPic, htmlEmailKepala, htmlEmailPic, htmlEmailShe };
