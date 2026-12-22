// Tugas Saya (C4, 2026-12-22): laporan Hazard/Inspeksi dengan user sebagai PIC, paling terlambat di atas.
// Laporan siap closing bisa dicentang lalu ditutup sekaligus dengan satu catatan + foto (C3, action closingMassal).
const TS_MAKS = 20; // sama dengan MAKS_CLOSING_MASSAL di server
const TS_GRUP = [
  { k: 'siap', judul: 'Siap closing', ket: 'Centang beberapa laporan lalu tutup sekaligus dengan satu foto perbaikan.' },
  { k: 'rencana', judul: 'Perlu rencana tindakan', ket: 'Buka laporan lalu kirim rencana perbaikan ke pelapor.' },
  { k: 'tunggu', judul: 'Menunggu pihak lain', ket: 'Menunggu persetujuan pelapor atau keputusan admin.' },
];
let tsData = [];
const tsPilih = new Set();
let tsDipilihDialog = [];
let tsFoto = [];

function tsGrup(r, nik) {
  const st = String(r.status_perbaikan || 'OPEN').toUpperCase();
  const plan = String(r.plan_status || '').trim().toLowerCase();
  const sendiri = !!nik && String(r.nik || '').trim() === nik && String(r.nik_pic || '').trim() === nik;
  if (r.pic_dispute?.status === 'PENDING' || st === 'FOLLOWUP') return 'tunggu';
  if (plan === 'approved' || sendiri) return 'siap';
  return plan === 'pending_review' ? 'tunggu' : 'rencana';
}

function tsSisaHari(r) {
  const d = new Date(String(r.batas_waktu || '').slice(0, 10));
  if (isNaN(d)) return Infinity;
  const t = new Date(); t.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
  return Math.round((d - t) / 864e5);
}

async function tsMuat() {
  const user = getCurrentUser();
  const nik = String(user?.nik || '').trim();
  const semua = await fetchAllReports().catch(() => null);
  if (!semua) { document.getElementById('tsIsi').innerHTML = '<p class="ts-kosong">Gagal memuat laporan. Coba muat ulang halaman.</p>'; return; }
  tsData = semua
    .filter((r) => String(r.status_perbaikan || 'OPEN').toUpperCase() !== 'CLOSED'
      && cocokOrang(r.nik_pic, r.nama_pic, nik, user?.nama))
    .map((r) => ({ r, id: getReportId(r), grup: tsGrup(r, nik), sisa: tsSisaHari(r) }))
    .sort((a, b) => a.sisa - b.sisa);
  for (const id of [...tsPilih]) if (!tsData.some((x) => x.id === id && x.grup === 'siap')) tsPilih.delete(id);
  tsRender();
}
document.addEventListener('reportsRefreshed', () => tsMuat());

function tsKartu(x) {
  const r = x.r, isIns = getReportType(r) === 'INSPECTION';
  let desc = String(r.deskripsi_bahaya || r.temuan_inspeksi || r.temuan || '').replace(/^\s*\d+\.\s*/, '').trim();
  if (!/[\p{L}\p{N}]/u.test(desc)) desc = isIns ? 'Temuan inspeksi' : 'Tanpa deskripsi';
  const lokasi = r.lokasi_bahaya || r.lokasi_inspeksi || r.lokasi || '';
  const due = x.sisa === Infinity ? '' : x.sisa < 0 ? `<span class="ts-due ts-due--telat">Terlambat ${-x.sisa} hari</span>`
    : x.sisa === 0 ? '<span class="ts-due ts-due--telat">Batas hari ini</span>' : `<span class="ts-due">${x.sisa} hari lagi</span>`;
  const href = `laporan-detail.html?id=${encodeURIComponent(x.id)}`;
  const aksi = x.grup === 'siap' ? `<button type="button" class="ts-btn" data-closing="${escapeHTML(x.id)}"><i class="fa-solid fa-camera"></i> Closing</button>`
    : x.grup === 'rencana' ? `<a class="ts-btn ts-btn--sec" href="${href}"><i class="fa-solid fa-pen-to-square"></i> Isi rencana</a>`
    : `<span class="ts-ket">${String(r.status_perbaikan).toUpperCase() === 'FOLLOWUP' ? 'Menunggu konfirmasi pelapor' : r.pic_dispute?.status === 'PENDING' ? 'PIC sedang ditinjau admin' : 'Rencana menunggu pelapor'}</span>`;
  return `<div class="ts-kartu${x.sisa < 0 ? ' ts-kartu--telat' : ''}">
    ${x.grup === 'siap' ? `<label class="ts-cek" title="Pilih untuk closing sekaligus"><input type="checkbox" data-pilih="${escapeHTML(x.id)}"${tsPilih.has(x.id) ? ' checked' : ''} aria-label="Pilih ${escapeHTML(x.id)}"></label>` : ''}
    <a class="ts-utama" href="${href}">
      <span class="ts-desc"><span class="ts-chip ts-chip--${isIns ? 'ins' : 'hr'}">${isIns ? 'Inspeksi' : 'Hazard'}</span>${escapeHTML(desc)}</span>
      <span class="ts-meta">${escapeHTML(x.id)}${lokasi ? ` · ${escapeHTML(lokasi)}` : ''} ${due}</span>
    </a>
    <div class="ts-aksi">${aksi}</div>
  </div>`;
}

function tsRender() {
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  set('tsTotal', tsData.length);
  set('tsTelat', tsData.filter((x) => x.sisa < 0).length);
  set('tsSiap', tsData.filter((x) => x.grup === 'siap').length);
  const isi = document.getElementById('tsIsi');
  if (!tsData.length) { isi.innerHTML = '<p class="ts-kosong"><i class="fa-solid fa-circle-check"></i> Tidak ada laporan yang menunggu tindakanmu sebagai PIC.</p>'; tsBar(); return; }
  isi.innerHTML = TS_GRUP.map((g) => {
    const list = tsData.filter((x) => x.grup === g.k);
    if (!list.length) return '';
    const semuaDipilih = g.k === 'siap' && list.slice(0, TS_MAKS).every((x) => tsPilih.has(x.id));
    return `<section class="ts-grup">
      <div class="ts-grup-kepala"><h2>${g.judul} <span class="ts-n">${list.length}</span></h2>
        ${g.k === 'siap' && list.length > 1 ? `<button type="button" class="ts-link" data-semua="${semuaDipilih ? 0 : 1}">${semuaDipilih ? 'Batal pilih semua' : `Pilih ${Math.min(list.length, TS_MAKS)} teratas`}</button>` : ''}</div>
      <p class="ts-grup-ket">${g.ket}</p>
      ${list.map(tsKartu).join('')}
    </section>`;
  }).join('');
  tsBar();
}

function tsBar() {
  const bar = document.getElementById('tsBar');
  bar.hidden = !tsPilih.size;
  document.getElementById('tsBarN').textContent = `${tsPilih.size} laporan dipilih`;
}

document.addEventListener('change', (e) => {
  const id = e.target.dataset?.pilih;
  if (id === undefined) return;
  if (e.target.checked && tsPilih.size >= TS_MAKS) {
    e.target.checked = false;
    showToast(`Maksimal ${TS_MAKS} laporan sekali kirim.`, 'error');
    return;
  }
  e.target.checked ? tsPilih.add(id) : tsPilih.delete(id);
  tsRender();
});

document.addEventListener('click', (e) => {
  const tombol = e.target.closest('[data-closing],[data-semua],#tsBarKirim,#tsBarBatal,#tsBatal');
  if (!tombol) return;
  if (tombol.dataset.closing) return tsBukaDialog([tombol.dataset.closing]);
  if (tombol.dataset.semua !== undefined) {
    tsPilih.clear();
    if (tombol.dataset.semua === '1') tsData.filter((x) => x.grup === 'siap').slice(0, TS_MAKS).forEach((x) => tsPilih.add(x.id));
    return tsRender();
  }
  if (tombol.id === 'tsBarKirim') return tsBukaDialog([...tsPilih]);
  if (tombol.id === 'tsBarBatal') { tsPilih.clear(); return tsRender(); }
  if (tombol.id === 'tsBatal') document.getElementById('tsDialog').close();
});

function tsBukaDialog(ids) {
  tsDipilihDialog = ids;
  tsFoto = [];
  document.getElementById('tsDlgJudul').textContent = ids.length > 1 ? `Closing ${ids.length} laporan sekaligus` : 'Closing laporan';
  document.getElementById('tsDlgList').innerHTML = ids.map((id) => `<li>${escapeHTML(id)}</li>`).join('');
  document.getElementById('tsCatatan').value = '';
  document.getElementById('tsFotoInput').value = '';
  document.getElementById('tsPreview').innerHTML = '';
  document.getElementById('tsDialog').showModal();
}

document.getElementById('tsFotoInput').addEventListener('change', async (e) => {
  const prev = document.getElementById('tsPreview');
  prev.innerHTML = '<span class="ts-ket">Memproses foto...</span>';
  tsFoto = (await Promise.all(Array.from(e.target.files || []).slice(0, 5).map((f) => compressPhotoFile(f)))).filter(Boolean);
  prev.innerHTML = tsFoto.map((src) => `<img src="${src}" alt="Foto perbaikan">`).join('');
});

document.getElementById('tsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const catatan = document.getElementById('tsCatatan').value.trim();
  if (!catatan) return showToast('Catatan closing wajib diisi.', 'error');
  if (!tsFoto.length) return showToast('Foto perbaikan (after) wajib diunggah.', 'error');
  const btn = document.getElementById('tsKirim');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengirim...';
  try {
    const byId = new Map(tsData.map((x) => [x.id, x.r]));
    const items = tsDipilihDialog.map((id) => ({ id, inspection_sheet: getReportType(byId.get(id) || {}) === 'INSPECTION' ? byId.get(id).inspection_sheet : '' }));
    const res = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'closingMassal', data: { items, catatan_closing: catatan, foto: tsFoto } }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.status !== 'success') throw new Error(j.message || 'Gagal mengirim closing.');
    showToast(j.message);
    document.getElementById('tsDialog').close();
    tsDipilihDialog.forEach((id) => tsPilih.delete(id));
    invalidateReportsCache();
    await tsMuat();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim closing';
  }
});
