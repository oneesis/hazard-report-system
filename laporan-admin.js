// Manajemen Laporan — card-based redesign

let lmReports  = [];
let lmFiltered = [];
let lmPage     = 1;
let lmActiveTab = 'semua';
const LM_PAGE_SIZE = 25;

document.addEventListener('DOMContentLoaded', initLaporan);

async function initLaporan() {
  try {
    const user = getCurrentUser();
    _lmBisaTutup = isSuperAdminRole(user?.role);
    lmReports = await fetchAllReports();
    _lmScope(user);
    window.__reportsCache = lmReports;
    populateDeptFilter();
    _lmRestoreFilter(); // #6 — restore filter sebelumnya
    populateDeptFilter(); // terapkan jenjang setelah nilai dipulihkan
    lmRender();
    wireFilters();
  } catch (e) {
    const el = document.getElementById('reportCardList');
    if (el) el.innerHTML = `<div class="lm-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>Gagal memuat data. ${escapeHTML(e.message || '')}</p></div>`;
  }
}

// Non-Super Admin hanya melihat laporan perusahaannya / yang ia jadi PIC
function _lmScope(user) {
    if (!isSuperAdminRole(user?.role)) {
      const myPerusahaan = String(user?.perusahaan || '').trim().toLowerCase();
      const myNama = String(user?.nama || '').trim().toLowerCase();
      const myNik  = String(user?.nik  || '').trim().toLowerCase();
      lmReports = lmReports.filter(r => {
        const rPerusahaan = String(r.perusahaan || r.company || '').trim().toLowerCase();
        const rPic        = String(r.nama_pic || r.pic || '').trim().toLowerCase();
        const rNikPic     = String(r.nik_pic || '').trim().toLowerCase();
        return (myPerusahaan && rPerusahaan === myPerusahaan) ||
               (myNama && rPic === myNama) ||
               (myNik  && rNikPic === myNik);
      });
    }
}

const _lmTR = r => String(r.closing_status || '') === 'tidak_relevan'; // Ditutup – Tidak Relevan
const _lmPerusahaan = r => String(r.perusahaan || r.company || '').trim();
const _lmPic        = r => String(r.nama_pic || '').trim();
const _lmDept       = r => String(r.departemen || r.department || '').trim();
const _lmPersPic    = r => String(r.perusahaan_pic || '').trim();
const _lmDeptPic    = r => String(r.departemen_pic || '').trim();
const _lmPelapor    = r => String(r.nama || '').trim();

// Isi ulang opsi filter dari data, berjenjang: Perusahaan → Dept → orang (pelapor & PIC masing-masing).
// Pilihan hilir yang tak ada lagi di daftar baru otomatis kembali ke "Semua". Aman dipanggil berulang.
const _LM_CASCADE = ['perusahaanFilter','deptFilter','persPicFilter','deptPicFilter'];
function populateDeptFilter() {
  const val = id => document.getElementById(id)?.value || '';
  const fill = (id, rows, getVal) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const keep = sel.value;
    while (sel.options.length > 1) sel.remove(1);
    [...new Set(rows.map(getVal).filter(Boolean))].sort().forEach(v => sel.add(new Option(v, v)));
    sel.value = keep; // tak ada di opsi → '' (Semua)
  };
  const by = (rows, id, getVal) => { const v = val(id); return v ? rows.filter(r => getVal(r) === v) : rows; };

  fill('perusahaanFilter', lmReports, _lmPerusahaan);
  const pPers = by(lmReports, 'perusahaanFilter', _lmPerusahaan);
  fill('deptFilter', pPers, _lmDept);
  fill('pelaporFilter', by(pPers, 'deptFilter', _lmDept), _lmPelapor);

  fill('persPicFilter', lmReports, _lmPersPic);
  const cPers = by(lmReports, 'persPicFilter', _lmPersPic);
  fill('deptPicFilter', cPers, _lmDeptPic);
  fill('picFilter', by(cPers, 'deptPicFilter', _lmDeptPic), _lmPic);
}

const _LM_FILTER_KEY = () => 'lm_filter_' + (getCurrentUser()?.nik || 'guest');
function _lmSaveFilter() {
  try {
    const state = {};
    ['searchInput','statusFilter','typeFilter','perusahaanFilter','deptFilter','pelaporFilter','persPicFilter','deptPicFilter','picFilter','slaFilter','dateRange','sortSelect']
      .forEach(id => { const el = document.getElementById(id); if (el) state[id] = el.value; });
    sessionStorage.setItem(_LM_FILTER_KEY(), JSON.stringify(state));
  } catch {}
}
function _lmRestoreFilter() {
  try {
    const state = JSON.parse(sessionStorage.getItem(_LM_FILTER_KEY()) || '{}');
    Object.entries(state).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el && val) el.value = val;
    });
  } catch {}
}

function wireFilters() {
  ['searchInput','statusFilter','typeFilter','perusahaanFilter','deptFilter','pelaporFilter','persPicFilter','deptPicFilter','picFilter','slaFilter','dateRange'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      if (_LM_CASCADE.includes(id)) populateDeptFilter();
      lmPage = 1; _lmSaveFilter(); lmRender();
    });
    document.getElementById(id)?.addEventListener('input',  () => { lmPage = 1; _lmSaveFilter(); lmRender(); });
  });
  document.getElementById('sortSelect')?.addEventListener('change', () => { lmPage = 1; _lmSaveFilter(); lmRender(); });

  document.getElementById('btnRefresh')?.addEventListener('click', async () => {
    const el = document.getElementById('reportCardList');
    if (el) el.innerHTML = '<div class="lm-loading"><i class="fa-solid fa-spinner fa-spin"></i> Memuat...</div>';
    lmReports = await fetchAllReports();
    _lmScope(getCurrentUser());
    window.__reportsCache = lmReports;
    populateDeptFilter();
    lmPage = 1; lmRender();
  });

  document.getElementById('btnExportCsv')?.addEventListener('click', exportCsv);

  // Card click → modal
  document.getElementById('reportCardList')?.addEventListener('change', e => {
    const cb = e.target.closest('.lm-pilih');
    if (!cb) return;
    cb.checked ? _lmPilih.add(cb.dataset.id) : _lmPilih.delete(cb.dataset.id);
    cb.closest('.lm-card')?.classList.toggle('lm-card--dipilih', cb.checked);
    _lmRenderBar();
  });
  _lmWireTutup();
  document.getElementById('reportCardList')?.addEventListener('click', e => {
    const btn = e.target.closest('.lm-detail-btn');
    if (!btn) return;
    const idx = Number(btn.dataset.reportIndex);
    if (lmFiltered[idx]) openReportModal(lmFiltered[idx]);
  });

  // Tab filter
  document.getElementById('lmTabs')?.addEventListener('click', e => {
    const tab = e.target.closest('.lm-tab');
    if (!tab) return;
    document.querySelectorAll('.lm-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    lmActiveTab = tab.dataset.tab || 'semua';
    lmPage = 1;
    lmRender();
  });

  // Advanced filter toggle
  document.getElementById('btnFilterToggle')?.addEventListener('click', () => {
    const extra = document.getElementById('lmFilterExtra');
    const btn   = document.getElementById('btnFilterToggle');
    if (!extra) return;
    const open = extra.classList.toggle('open');
    btn.classList.toggle('active', open);
  });

  // "Lainnya" dropdown
  document.getElementById('btnLainnya')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('lainnyaDropdown')?.classList.toggle('open');
  });
  document.addEventListener('click', () => {
    document.getElementById('lainnyaDropdown')?.classList.remove('open');
  });

  // Modal close
  document.getElementById('modalClose')?.addEventListener('click', closeReportModal);
  document.querySelector('.modal-overlay')?.addEventListener('click', closeReportModal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeReportModal(); });
}

function slaDays(report) {
  const due = new Date(report.batas_waktu || report.due_date || '');
  if (isNaN(due)) return null;
  return Math.round((due - new Date()) / 86400000);
}

function slaBadge(report) {
  if ((report.status_perbaikan || 'OPEN') === 'CLOSED') return '';
  const days = slaDays(report);
  if (days === null) return '<span class="sla-badge sla-none">-</span>';
  if (days < 0)  return `<span class="sla-badge sla-overdue"><i class="fa-solid fa-clock"></i> TERLAMBAT ${Math.abs(days)} HARI</span>`;
  if (days === 0) return `<span class="sla-badge sla-warning"><i class="fa-solid fa-clock"></i> JATUH TEMPO HARI INI</span>`;
  if (days <= 3) return `<span class="sla-badge sla-warning"><i class="fa-solid fa-triangle-exclamation"></i> SISA ${days} HARI</span>`;
  return `<span class="sla-badge sla-ok"><i class="fa-solid fa-circle-check"></i> SISA ${days} HARI</span>`;
}

function slaPercent(r) {
  const created = new Date(r.timestamp || r.tanggal_laporan || 0);
  const due     = new Date(r.batas_waktu || r.due_date || 0);
  if (!due || isNaN(due) || isNaN(created)) return 0;
  const total   = due - created;
  if (total <= 0) return 100;
  return Math.min(100, Math.round(((Date.now() - created) / total) * 100));
}

function getRiskLevel(r) {
  return getReportValue(r, ['tingkat_resiko', 'tingkat_risiko', 'risiko', 'risk_level'], '');
}

function getCardPhoto(r) {
  const photos = getReportImages(r, ['upload_foto_bahaya', 'upload_foto_inspeksi', 'upload_foto_bahaya_pic', 'foto_temuan', 'foto_before', 'foto_before_url', 'foto_bahaya']);
  return { first: photos[0] || null, count: photos.length };
}

function lmRender() {
  const search  = (document.getElementById('searchInput')?.value || '').toLowerCase();
  const status  = document.getElementById('statusFilter')?.value || '';
  const type    = document.getElementById('typeFilter')?.value || '';
  const dept    = document.getElementById('deptFilter')?.value || '';
  const pers    = document.getElementById('perusahaanFilter')?.value || '';
  const pic     = document.getElementById('picFilter')?.value || '';
  const persPic = document.getElementById('persPicFilter')?.value || '';
  const deptPic = document.getElementById('deptPicFilter')?.value || '';
  const pelapor = document.getElementById('pelaporFilter')?.value || '';
  const sla     = document.getElementById('slaFilter')?.value || '';
  const dateVal = (document.getElementById('dateRange')?.value || '').trim();
  const sortVal = document.getElementById('sortSelect')?.value || 'due_asc';

  let startDate = null, endDate = null;
  if (dateVal) {
    const parts = dateVal.split(/\s*(?:to|-|sampai)\s*/i);
    if (parts.length >= 2) { startDate = new Date(parts[0]); endDate = new Date(parts[1]); }
    else { startDate = endDate = new Date(parts[0]); }
    if (endDate) endDate.setHours(23, 59, 59, 999);
  }

  lmFiltered = lmReports.filter(r => {
    const rStatus = r.status_perbaikan || 'OPEN';
    const rDept   = (r.departemen || r.department || '').trim();
    const rDate   = parseReportDate(r);
    const days    = slaDays(r);

    if (status === 'TIDAK_RELEVAN') { if (!_lmTR(r)) return false; }
    else if (status === 'CLOSED') { if (rStatus !== 'CLOSED' || _lmTR(r)) return false; }
    else if (status && rStatus !== status) return false;
    if (type   && getReportType(r) !== type) return false;
    if (dept   && rDept !== dept) return false;
    if (pers   && _lmPerusahaan(r) !== pers) return false;
    if (persPic && _lmPersPic(r) !== persPic) return false;
    if (deptPic && _lmDeptPic(r) !== deptPic) return false;
    if (pic    && _lmPic(r) !== pic) return false;
    if (pelapor && _lmPelapor(r) !== pelapor) return false;
    if (sla === 'overdue' && (rStatus === 'CLOSED' || days === null || days >= 0)) return false;
    if (sla === 'warning' && (rStatus === 'CLOSED' || days === null || days < 0 || days > 3)) return false;
    if (sla === 'ok'      && (rStatus === 'CLOSED' || days === null || days <= 3)) return false;
    if (startDate && rDate && rDate < startDate) return false;
    if (endDate   && rDate && rDate > endDate)   return false;
    if (search) {
      const hay = [r.id, r.nama, r.nama_pic, getDashboardLocation(r), getDashboardDescription(r)].join(' ').toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const lmBase = lmFiltered; // hasil filter sebelum tab — dasar angka KPI & tab

  // Tab filter applied on top
  if (lmActiveTab === 'open') {
    lmFiltered = lmFiltered.filter(r => (r.status_perbaikan || 'OPEN') === 'OPEN');
  } else if (lmActiveTab === 'progress') {
    lmFiltered = lmFiltered.filter(r => r.status_perbaikan === 'PROGRESS');
  } else if (lmActiveTab === 'overdue') {
    lmFiltered = lmFiltered.filter(r => slaDays(r) !== null && slaDays(r) < 0 && r.status_perbaikan !== 'CLOSED');
  } else if (lmActiveTab === 'risiko-tinggi') {
    lmFiltered = lmFiltered.filter(r => /TINGGI|EKSTREM|HIGH/.test(getRiskLevel(r).toUpperCase()));
  }

  // Sort
  lmFiltered.sort((a, b) => {
    if (sortVal === 'date_desc') return new Date(b.timestamp || b.tanggal_laporan || 0) - new Date(a.timestamp || a.tanggal_laporan || 0);
    if (sortVal === 'date_asc')  return new Date(a.timestamp || a.tanggal_laporan || 0) - new Date(b.timestamp || b.tanggal_laporan || 0);
    // due_asc (default): overdue first, then by remaining days
    const da = slaDays(a) ?? 9999, db = slaDays(b) ?? 9999;
    return da - db;
  });

  updateLmKpi(lmBase);
  renderLmCards();
}

function updateLmKpi(list = lmReports) {
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  // KPI & tab mengikuti filter aktif (pencarian, status, jenis, dept, SLA, tanggal)
  const nOpen     = list.filter(r => (r.status_perbaikan || 'OPEN') === 'OPEN').length;
  const nProgress = list.filter(r => r.status_perbaikan === 'PROGRESS').length;
  const nOverdue  = list.filter(r => slaDays(r) !== null && slaDays(r) < 0 && r.status_perbaikan !== 'CLOSED').length;
  set('kpiTotal',    list.length);
  set('kpiOpen',     nOpen);
  set('kpiProgress', nProgress);
  set('kpiClosed',   list.filter(r => r.status_perbaikan === 'CLOSED' && !_lmTR(r)).length); // tanpa Tidak Relevan
  set('kpiOverdue',  nOverdue);

  set('tabCountOpen',     nOpen);
  set('tabCountProgress', nProgress);
  set('tabCountOverdue',  nOverdue);
  set('tabCountSemua',    list.length);
  set('tabCountRisiko',   list.filter(r => /TINGGI|EKSTREM|HIGH/.test(getRiskLevel(r).toUpperCase())).length);

  // Jumlah filter lanjutan yang aktif, tampil di tombol Filter
  const nFilter = ['statusFilter','typeFilter','perusahaanFilter','deptFilter','pelaporFilter','persPicFilter','deptPicFilter','picFilter','slaFilter','dateRange']
    .filter(id => (document.getElementById(id)?.value || '').trim()).length;
  const fc = document.getElementById('filterCount');
  if (fc) { fc.textContent = nFilter; fc.hidden = !nFilter; }
}

function renderLmCards() {
  const container = document.getElementById('reportCardList');
  if (!container) return;

  if (!lmFiltered.length) {
    container.innerHTML = '<div class="lm-empty"><i class="fa-solid fa-inbox"></i><p>Tidak ada laporan ditemukan</p></div>';
    renderLmPagination();
    _lmRenderBar();
    return;
  }

  const startIdx = (lmPage - 1) * LM_PAGE_SIZE;
  const slice    = lmFiltered.slice(startIdx, startIdx + LM_PAGE_SIZE);

  container.innerHTML = slice.map((r, i) => {
    const globalIdx = startIdx + i;
    const status    = r.status_perbaikan || 'OPEN';
    const risk      = getRiskLevel(r);
    const riskUp    = risk.toUpperCase();
    const isHigh    = /TINGGI|EKSTREM|HIGH/.test(riskUp);
    const isMed     = riskUp.includes('SEDANG');
    const borderCls = isHigh ? 'lm-card--high' : isMed ? 'lm-card--med' : 'lm-card--low';

    const { first: photo, count: photoCount } = getCardPhoto(r);
    const extraPhotos = photoCount > 1 ? photoCount - 1 : 0;

    const due    = r.batas_waktu || r.due_date || '';
    const dueFmt = due ? new Date(due).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
    const pct    = slaPercent(r);
    const isOverdue = slaDays(r) !== null && slaDays(r) < 0 && status !== 'CLOSED';
    const barColor  = isOverdue ? '#dc2626' : pct > 80 ? '#f59e0b' : '#16a34a';

    const shift  = getReportValue(r, ['shift_kejadian', 'shift_inspeksi', 'shift'], '');
    const tglRaw = r.tanggal_kejadian || r.timestamp || r.tanggal_laporan || '';
    const tglFmt = tglRaw ? formatDate(tglRaw) : '-';

    const statusCls = status === 'OPEN' ? 'status-open' : status === 'PROGRESS' ? 'status-progress' : 'status-closed';
    const typeLabel = escapeHTML(getReportTypeLabel(r));
    const typeCls   = getReportType(r).toLowerCase();

    const bisaPilih = _lmBisaTutup && status !== 'CLOSED';
    return `<div class="lm-card ${borderCls}${_lmPilih.has(r.id) ? ' lm-card--dipilih' : ''}">
      <div class="lm-card-left">
        <div class="lm-card-id">${bisaPilih ? `<input type="checkbox" class="lm-pilih" data-id="${escapeHTML(r.id)}" ${_lmPilih.has(r.id) ? 'checked' : ''} aria-label="Pilih ${escapeHTML(r.id)}"> ` : ''}${escapeHTML(r.id || '-')}</div>
        <div class="lm-card-tags">
          <span class="report-type-badge ${typeCls}">${typeLabel}</span>
          ${risk ? `<span class="lm-risk-badge lm-risk--${isHigh ? 'high' : isMed ? 'med' : 'low'}"><i class="fa-solid fa-shield-halved"></i> ${escapeHTML(risk)}</span>` : ''}
        </div>
        <div class="lm-card-location"><i class="fa-solid fa-location-dot"></i> ${escapeHTML(getDashboardLocation(r))}</div>
        <div class="lm-card-desc">${escapeHTML(getDashboardDescription(r))}</div>
        ${photo ? `<div class="lm-card-photo-wrap">
          <img class="lm-card-photo" src="${escapeHTML(photo)}" alt="foto" loading="lazy">
          ${extraPhotos > 0 ? `<span class="lm-photo-more">+${extraPhotos}</span>` : ''}
        </div>` : ''}
      </div>

      <div class="lm-card-mid">
        <div class="lm-meta-row"><i class="fa-solid fa-user lm-meta-icon"></i><div><div class="lm-meta-label">PELAPOR</div><div class="lm-meta-val">${escapeHTML(r.nama || '-')}</div></div></div>
        <div class="lm-meta-row"><i class="fa-solid fa-user-tie lm-meta-icon"></i><div><div class="lm-meta-label">PIC</div><div class="lm-meta-val">${escapeHTML(r.nama_pic || '-')}</div></div></div>
        <div class="lm-meta-row"><i class="fa-solid fa-calendar lm-meta-icon"></i><div><div class="lm-meta-label">TANGGAL KEJADIAN</div><div class="lm-meta-val">${escapeHTML(tglFmt)}</div></div></div>
        ${shift ? `<div class="lm-meta-row"><i class="fa-solid fa-clock lm-meta-icon"></i><div><div class="lm-meta-label">SHIFT</div><div class="lm-meta-val">${escapeHTML(shift)}</div></div></div>` : ''}
      </div>

      <div class="lm-card-right">
        <div>
          <div class="lm-meta-label">BATAS WAKTU</div>
          <div class="lm-card-due-date">${escapeHTML(dueFmt)}</div>
        </div>
        ${slaBadge(r)}
        ${status !== 'CLOSED' && pct > 0 ? `<div class="lm-sla-bar-wrap">
          <div class="lm-meta-label">SLA PROGRESS <span class="lm-bar-pct">${pct}%</span></div>
          <div class="lm-bar"><div class="lm-bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
        </div>` : ''}
        <div>${_lmTR(r) ? `<span class="status-badge lm-status-tr" title="${escapeHTML(r.tutup_tidak_relevan?.alasan || '')}">Ditutup – Tidak Relevan</span>` : `<span class="status-badge ${statusCls}">${escapeHTML(status)}</span>`}</div>
        <button class="lm-detail-btn" data-report-index="${globalIdx}">
          Lihat Detail <i class="fa-solid fa-chevron-right"></i>
        </button>
      </div>
    </div>`;
  }).join('');

  renderLmPagination();
  _lmRenderBar();
}

function renderLmPagination() {
  const el = document.getElementById('tablePagination');
  if (!el) return;
  const total = lmFiltered.length;
  const pages = Math.max(1, Math.ceil(total / LM_PAGE_SIZE));
  const s = total === 0 ? 0 : (lmPage - 1) * LM_PAGE_SIZE + 1;
  const e = Math.min(lmPage * LM_PAGE_SIZE, total);
  el.innerHTML = `
    <span class="lm-pag-info">Menampilkan ${s}–${e} dari ${total} laporan</span>
    ${total > LM_PAGE_SIZE ? `
    <div class="lm-pag-btns">
      <button class="um-page-btn${lmPage <= 1 ? ' disabled' : ''}" ${lmPage <= 1 ? 'disabled' : ''} onclick="lmGoPage(${lmPage - 1})"><i class="fa-solid fa-chevron-left"></i></button>
      <span class="lm-pag-cur">${lmPage} / ${pages}</span>
      <button class="um-page-btn${lmPage >= pages ? ' disabled' : ''}" ${lmPage >= pages ? 'disabled' : ''} onclick="lmGoPage(${lmPage + 1})"><i class="fa-solid fa-chevron-right"></i></button>
    </div>` : ''}
  `;
}

function lmGoPage(p) {
  const pages = Math.max(1, Math.ceil(lmFiltered.length / LM_PAGE_SIZE));
  lmPage = Math.min(Math.max(1, p), pages);
  renderLmCards();
  document.getElementById('reportCardList')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function exportCsv() {
  if (!lmFiltered.length) return;
  const headers = ['ID','Jenis','Tanggal','Pelapor','Dept','Lokasi','Deskripsi','PIC','Batas Waktu','Status','SLA Hari'];
  const rows = lmFiltered.map(r => [
    r.id || '',
    getReportTypeLabel(r),
    formatDate(r.timestamp || r.tanggal_laporan || ''),
    r.nama || '',
    r.departemen || r.department || '',
    getDashboardLocation(r),
    getDashboardDescription(r),
    r.nama_pic || '',
    r.batas_waktu || r.due_date || '',
    r.status_perbaikan || 'OPEN',
    slaDays(r) ?? '',
  ]);
  const csv = [headers, ...rows].map(row =>
    row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')
  ).join('\n');
  const a = document.createElement('a');
  a.href = 'data:text/csv;charset=utf-8,﻿' + encodeURIComponent(csv);
  a.download = `laporan_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
}

// ── Tutup massal "Ditutup – Tidak Relevan" (Super Admin) ─────────────────────
// Untuk laporan lama yang kondisinya sudah tidak ada (area kerja berubah). Alasan wajib.
let _lmBisaTutup = false;
const _lmPilih = new Set();
const _lmBelumTutup = () => lmFiltered.filter(r => (r.status_perbaikan || 'OPEN') !== 'CLOSED');

function _lmRenderBar() {
  const bar = document.getElementById('lmBulkBar');
  if (!bar) return;
  const sisa = _lmBelumTutup().length;
  bar.hidden = !_lmBisaTutup || (!_lmPilih.size && !sisa);
  document.getElementById('lmBulkInfo').textContent = _lmPilih.size ? `${_lmPilih.size} laporan dipilih` : 'Centang laporan yang kondisinya sudah tidak ada';
  const semua = document.getElementById('lmBulkSemua');
  semua.textContent = `Pilih semua hasil filter (${sisa})`;
  semua.hidden = !sisa;
  document.getElementById('lmBulkBatal').hidden = !_lmPilih.size;
  document.getElementById('lmBulkTutup').disabled = !_lmPilih.size;
}

function _lmWireTutup() {
  if (!_lmBisaTutup) return;
  const modal = document.getElementById('lmTutupModal');
  const alasan = document.getElementById('lmTutupAlasan');
  document.getElementById('lmBulkSemua')?.addEventListener('click', () => { _lmBelumTutup().forEach(r => _lmPilih.add(r.id)); renderLmCards(); });
  document.getElementById('lmBulkBatal')?.addEventListener('click', () => { _lmPilih.clear(); renderLmCards(); });
  document.getElementById('lmBulkTutup')?.addEventListener('click', () => {
    document.getElementById('lmTutupJumlah').textContent = _lmPilih.size;
    alasan.value = ''; modal.hidden = false; alasan.focus();
  });
  modal.querySelectorAll('[data-tutup-batal]').forEach(b => b.addEventListener('click', () => { modal.hidden = true; }));
  document.getElementById('lmTutupKirim')?.addEventListener('click', async (e) => {
    const teks = alasan.value.trim();
    if (teks.length < 5) { showToast('Alasan wajib diisi (minimal 5 karakter).', 'error'); alasan.focus(); return; }
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const res = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'tutupTidakRelevan', data: { ids: [..._lmPilih], alasan: teks } }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.status === 'error') throw new Error(j.message || 'Gagal menutup laporan.');
      showToast(j.message);
      modal.hidden = true; _lmPilih.clear();
      document.getElementById('btnRefresh')?.click(); // muat ulang data
    } catch (err) { showToast(err.message, 'error'); }
    finally { btn.disabled = false; }
  });
}
