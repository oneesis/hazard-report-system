// Data laporan
let reports = [];
let filteredReports = [];
let currentReport = null;
let overdueOnlyFilter = false;
let paretoChartInstance = null;
let riskTrendChartInstance = null;
let paretoData = [];       // {label, count}[]
let paretoInRange = [];    // reports in current range, for drill-down
let selectedParetoIndex = -1;
let selectedAfterPhotoBase64List = [];
let selectedStatus = "OPEN";
let statusChartInstance = null;
let lokasiChartInstance = null;
let trendChartInstance = null;
let moduleTrendChartInstance = null;
let sboStatusChartInstance = null;
let sboCategoryChartInstance = null;
let sboTrendChartInstance = null;
let insJenisChartInstance = null;
let _insTemuanChartInstance = null;
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
let _insJenisFilter = '';   // kode aktif saat drill-down INS, '' = tampilkan semua
let _insSortedCodes = [];   // urutan kode sesuai chart (untuk highlight bar)
let _sboReports = [];
let _activeTab = 'general';
// Kartu KPI aktif (diketuk) → filter tabel. Arti tergantung tab (lihat _kpiMatch).
let _activeKpi = null;
let currentPage = 1;
const PAGE_SIZE = 20;
let _perusahaanFilter = ""; // filter per-perusahaan dashboard ("" = semua)

// Rentang tanggal dari #dateRange (flatpickr range, format m/d/Y, pemisah "to"/"-").
function _dashDateRange() {
  const v = (document.getElementById("dateRange")?.value || "").trim();
  if (!v) return { start: null, end: null };
  const parts = v.split(/\s*(?:to|sampai|–|-)\s*/i).map((s) => s.trim()).filter(Boolean);
  let start = parts[0] ? new Date(parts[0]) : null;
  let end = parts[1] ? new Date(parts[1]) : start;
  if (start && isNaN(start.getTime())) start = null;
  if (end && isNaN(end.getTime())) end = null;
  if (end) { end = new Date(end); end.setHours(23, 59, 59, 999); }
  return { start, end };
}

// Filter konteks (perusahaan + tanggal) dipakai SEMUA bagian dashboard (KPI,
// tabel, chart, analitik) supaya rentang waktu & perusahaan benar-benar berlaku,
// bukan cuma di tabel. parseReportDate menangani berbagai field tanggal/report.
function scopeByContext(list) {
  const { start, end } = _dashDateRange();
  const co = _perusahaanFilter;
  if (!co && !start && !end) return list || [];
  return (list || []).filter((r) => {
    if (co && String(r.perusahaan || r.perusahaan_observer || r.company || "").trim() !== co) return false;
    if (start || end) {
      const d = parseReportDate(r);
      if (!d) return false;
      if (start && d < start) return false;
      if (end && d > end) return false;
    }
    return true;
  });
}
function visibleSbo() { return scopeByContext(_sboReports); }

// Isi dropdown filter perusahaan dari data yang ada (HR/INS + SBO).
function populatePerusahaanFilter() {
  const sel = document.getElementById("perusahaanFilter");
  if (!sel) return;
  const set = new Set();
  (reports || []).forEach((r) => { const c = String(r.perusahaan || r.company || "").trim(); if (c) set.add(c); });
  (_sboReports || []).forEach((r) => { const c = String(r.perusahaan_observer || "").trim(); if (c) set.add(c); });
  const cur = sel.value;
  sel.innerHTML = '<option value="">Semua Perusahaan</option>' +
    [...set].sort().map((c) => `<option value="${c}">${c}</option>`).join("");
  if (cur && set.has(cur)) sel.value = cur;
}

// Re-render penuh saat filter konteks berubah (KPI + tabel + chart + analitik).
function refreshDashboard() {
  if (_activeTab === "general") { renderModuleSummary(getVisibleReportsFromCache()); return; }
  updateKPI();
  renderTable();
  if (_activeTab === "sbo") renderSboSection();
  if (_activeTab === "hr") updateAnalyticsKpi(getVisibleReportsFromCache());
}

// ========================================
// INITIALIZE
// ========================================
document.addEventListener("DOMContentLoaded", () => {
  // Skip auto-init when included as utility by other pages
  if (typeof window.__skipDashboardInit !== 'undefined') return;

  initNotificationBell();
  refreshNotifications().catch(console.error);
  initAnalyticsSection();
  loadReports();

  // Wire tabs
  document.querySelectorAll('.dash-tab').forEach(btn =>
    btn.addEventListener('click', () => switchTab(btn.dataset.tab))
  );

  document
    .getElementById("btnRefresh")
    ?.addEventListener("click", loadReports);

  document
    .getElementById("searchInput")
    ?.addEventListener("input", renderTable);

  document
    .getElementById("statusFilter")
    ?.addEventListener("change", renderTable);

  document
    .getElementById("perusahaanFilter")
    ?.addEventListener("change", (e) => { _perusahaanFilter = e.target.value || ""; refreshDashboard(); });

  document
    .getElementById("typeFilter")
    ?.addEventListener("change", renderTable);

  // Rentang tanggal mengubah seluruh dashboard (KPI/chart/analitik), bukan cuma tabel.
  // Isi manual → lepas sorotan tombol cepat (kecuali dikosongkan = Semua).
  document
    .getElementById("dateRange")
    ?.addEventListener("change", (e) => {
      _setPeriodChip(e.target.value.trim() ? null : "0");
      refreshDashboard();
    });

  // Tombol cepat periode: isi #dateRange (awal bulan N-1 bulan lalu s/d hari ini).
  document.querySelectorAll("#periodChips .range-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const n = Number(btn.dataset.range);
      const input = document.getElementById("dateRange");
      const fp = input?._flatpickr;
      if (n === 0) {
        fp ? fp.clear(false) : (input.value = "");
      } else {
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth() - n + 1, 1);
        fp ? fp.setDate([start, now], false) : (input.value = `${start.getMonth() + 1}/${start.getDate()}/${start.getFullYear()} to ${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`);
      }
      _setPeriodChip(String(n));
      refreshDashboard();
    });
  });

  document
    .getElementById("btnExportCsv")
    ?.addEventListener("click", exportCsv);

  document
    .getElementById("reportTableBody")
    ?.addEventListener("click", event => {
      const button = event.target.closest(".btn-view");
      if (!button) return;

      const rowIndex = Number(button.dataset.reportIndex);
      const report = filteredReports[rowIndex];
      if (!report) return;

      window.location.href = 'laporan-detail.html?id=' + encodeURIComponent(getReportId(report));
    });

  document
    .getElementById("modalClose")
    ?.addEventListener("click", closeReportModal);

  document
    .querySelector(".modal-overlay")
    ?.addEventListener("click", closeReportModal);

  document
    .getElementById("btnDownloadPdf")
    ?.addEventListener("click", downloadReportPDF);

  document
    .getElementById("btnSubmitClosing")
    ?.addEventListener("click", submitClosingNote);

  document
    .getElementById("modalInputClosingNote")
    ?.addEventListener("input", () => {
      const row = document.querySelector(".field-row.field-row-textarea");
      row?.classList.remove("error");
    });

  document.querySelectorAll(".status-button").forEach(button => {
    button.addEventListener("click", handleStatusButtonClick);
  });

  document
    .getElementById("modalInputAfterPhoto")
    ?.addEventListener("change", handleAfterPhotoChange);


  document
    .getElementById("modalPhotoBefore")
    ?.addEventListener("click", toggleZoomPhoto);

  document
    .getElementById("modalPhotoAfter")
    ?.addEventListener("click", toggleZoomPhoto);

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeReportModal();
    }
  });

  // Photo zoom close
  document.getElementById("photoZoomClose")?.addEventListener("click", () => {
    document.getElementById("photoZoomOverlay")?.classList.remove("active");
  });
});

// ========================================
// LOAD REPORTS
// ========================================
async function loadReports() {
  try {
    const tbody =
      document.getElementById("reportTableBody");

    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="loading-row">
          Memuat data...
        </td>
      </tr>
    `;

    // Fetch HR/INS dan SBO secara paralel
    const [allReports, sboRes] = await Promise.all([
      fetchAllReports(),
      fetch('/api?action=getSBOReports').then(r => r.json()).catch(() => ({ data: [] })),
    ]);
    reports = allReports;
    _sboReports = (sboRes && sboRes.data) ? sboRes.data : [];
    populatePerusahaanFilter();

    // Jika ada data di server tetapi pengguna tidak melihatnya karena visibilitas,
    // tampilkan pesan informatif di tabel agar mudah didiagnosis.
    const visible = getVisibleReports(reports) || [];
    if (reports.length > 0 && visible.length === 0) {
document.getElementById('reportTableBody').innerHTML = `
        <tr>
          <td colspan="9" class="loading-row">
            Ditemukan ${reports.length} laporan di server, tetapi tidak ada yang terlihat untuk akun ini.
            Periksa: user login, peran (role), dan kesesuaian 'nama'/'nik' pada laporan.
          </td>
        </tr>
      `;
      // Tetap update KPI dengan nol agar tidak keliru
      updateKPI();
      renderModuleSummary(visible);
      return;
    }
    window.__reportsCache = reports;

    // Terapkan initial tab state (General) — show/hide sections yang benar
    switchTab('general');
    renderModuleSummary(visible);
    handleOpenReportQuery();

  } catch (error) {
    console.error(error);

    document.getElementById(
      "reportTableBody"
    ).innerHTML = `
      <tr>
        <td colspan="9" class="loading-row">
            Gagal memuat data. ${error && error.message ? '- ' + error.message : ''}
        </td>
      </tr>
    `;
  }
}

// ========================================
// TAB SWITCHING
// ========================================
function switchTab(name) {
  _activeTab = name;
  _setActiveKpi(null);

  // Active tab style
  document.querySelectorAll('.dash-tab').forEach(t =>
    t.classList.toggle('active', t.dataset.tab === name)
  );

  const show = (id, visible) => { const el = typeof id === 'string' ? document.getElementById(id) : id; if (el) el.style.display = visible ? '' : 'none'; };

  // analyticsSection = Pareto / Tren Risiko / Aging / Top Lokasi / Hotspot → HR tab only (admin-gated)
  const analyticsSec = document.getElementById('analyticsSection');
  if (analyticsSec) show(analyticsSec, name === 'hr' && !!analyticsSec.dataset.adminVisible);

  // Module Summary 3-blok + Trend Komparasi → Umum tab only
  show('moduleSummarySection', name === 'general');
  show('moduleTrendSection',   name === 'general');

  // KPI grid + Charts section + Leaderboard/Dept → semua tab kecuali Umum (Umum pakai module-summary)
  const kpiGrid    = document.querySelector('.kpi-grid');
  const chartsSec  = document.getElementById('dashboardChartsSection');
  const analyticRow = document.querySelector('.analytics-row');
  show(kpiGrid,     name !== 'general');
  show(chartsSec,   name !== 'general');
  show(analyticRow, name !== 'general');

  // Reset drill-down INS saat pindah dari tab INS
  if (name !== 'ins' && _insJenisFilter) {
    _insJenisFilter = '';
    document.getElementById('insFilterChip')?.remove();
  }

  // INS detail section
  show('insSection', name === 'ins');

  // SBO section (pie + kategori)
  show('sboSection', name === 'sbo');

  // Sync hidden typeFilter
  const tf = document.getElementById('typeFilter');
  if (tf) tf.value = { general: '', hr: 'HAZARD', ins: 'INSPECTION', sbo: 'SBO' }[name] || '';

  // Re-render
  updateKPI();
  renderTable();
  if (name === 'ins') renderInsSection();
  // HR tab: refresh analytics KPI dengan data HR
  if (name === 'hr') updateAnalyticsKpi(getVisibleReportsFromCache());
  // Umum: module summary ikut filter konteks (perusahaan/tanggal)
  if (name === 'general') renderModuleSummary(getVisibleReportsFromCache());
}

// D9 (16 Des 2026): di HP tabel diganti kartu ringkas (±110 px/kartu). Tabel tetap untuk PC.
function _renderKartuHp(list, startIdx) {
  const box = document.getElementById('reportCardsHp');
  if (!box) return;
  if (!list.length) { box.innerHTML = '<div class="kh-kosong">Tidak ada data.</div>'; return; }
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tglPendek = v => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }); };
  box.innerHTML = list.map(r => {
    const isSbo = !!(r.status_observasi || r.id_sbo);
    const id = isSbo ? (r.id || r.id_sbo || '') : (r.id || '');
    const status = isSbo ? (r.status_perbaikan || r.status_observasi || 'OPEN') : (r.status_perbaikan || 'OPEN');
    const tr = isTidakRelevan(r);
    const stCls = tr ? 'kh-tr' : status === 'OPEN' ? 'kh-open' : status === 'PROGRESS' || status === 'ADA_TEMUAN' ? 'kh-prog' : 'kh-closed';
    const stLbl = tr ? 'Tidak Relevan' : status;
    let od = '';
    if (isOverdue(r)) {
      const due = new Date(getReportValue(r, ['batas_waktu', 'due_date'], ''));
      const hari = Math.max(1, Math.round((today - due) / 86400000));
      od = `<span class="kh-chip kh-od">Overdue ${hari} hr</span>`;
    }
    const jenis = isSbo ? 'SBO' : getReportTypeLabel(r);
    const jenisCls = isSbo ? 'kh-sbo' : getReportType(r) === 'INSPECTION' ? 'kh-ins' : 'kh-hz';
    const lokasi = isSbo ? (r.lokasi || '-') : getDashboardLocation(r);
    const desk = isSbo ? (r.nama_pekerjaan || '') : getDashboardDescription(r);
    const orang = isSbo ? (r.nama_observer || r.nama || '') : (r.nama_pic || '');
    const tgl = tglPendek(isSbo ? r.tgl_observasi : (r.tanggal_kejadian || r.timestamp));
    const href = isSbo ? 'sbo.html' : 'laporan-detail.html?id=' + encodeURIComponent(getReportId(r));
    return `<a class="kh${od ? ' kh--od' : ''}" href="${href}">
      <div class="kh-atas"><span class="kh-id">${escapeHTML(id)}</span><span class="kh-chip ${jenisCls}">${escapeHTML(jenis)}</span>
        <span class="kh-kanan"><span class="kh-chip ${stCls}">${escapeHTML(stLbl)}</span>${od}</span></div>
      <div class="kh-lok">${escapeHTML(lokasi)}</div>
      ${desk ? `<div class="kh-desk">${escapeHTML(desk)}</div>` : ''}
      <div class="kh-bawah">${orang ? `<span><i class="fa-solid ${isSbo ? 'fa-user' : 'fa-user-tie'}"></i>${escapeHTML(orang)}</span>` : ''}${tgl ? `<span><i class="fa-regular fa-calendar"></i>${tgl}</span>` : ''}</div>
      <i class="fa-solid fa-chevron-right kh-go" aria-hidden="true"></i>
    </a>`;
  }).join('');
}

function isOverdue(report) {
  if ((report.status_perbaikan || 'OPEN') === 'CLOSED') return false;
  const due = new Date(getReportValue(report, ['batas_waktu', 'due_date'], ''));
  if (isNaN(due)) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today;
}

function getVisibleReportsFromCache() {
  return scopeByContext(getVisibleReports(reports));
}

function handleOpenReportQuery() {
  const openId = new URLSearchParams(window.location.search).get("open");
  if (!openId) return;

  const report = reports.find(r => getReportId(r) === openId);
  if (!report || !isReportVisible(report)) return;

  window.location.href = 'laporan-detail.html?id=' + encodeURIComponent(openId);
  if (typeof markNotificationRead === "function") {
    markNotificationRead(openId);
  }
}

// ========================================
// UPDATE KPI
// ========================================
function updateKPI() {
  const set    = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
  const setTxt = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };

  // ── SBO tab: different KPI semantics ─────────────────────────────────────
  if (_activeTab === 'sbo') {
    const sbo     = visibleSbo();
    const total   = sbo.length;
    const aman    = sbo.filter(r => (r.status_observasi || '').toUpperCase() === 'AMAN').length;
    const temuan  = sbo.filter(r => (r.status_observasi || '').toUpperCase() === 'ADA_TEMUAN').length;
    const tOpen   = sbo.filter(r => (r.status_observasi || '').toUpperCase() === 'ADA_TEMUAN' && (r.status_perbaikan || 'OPEN') !== 'CLOSED').length;
    const tClosed = sbo.filter(r => (r.status_observasi || '').toUpperCase() === 'ADA_TEMUAN' && (r.status_perbaikan || '') === 'CLOSED').length;

    setTxt('kpiTitleOpen',     'Total Observasi');
    setTxt('kpiTitleProgress', 'AMAN');
    setTxt('kpiTitleClosed',   'ADA TEMUAN');
    setTxt('kpiTitleOverdue',  'Temuan OPEN');
    setTxt('kpiTitleAvg',      'Temuan CLOSED');
    setTxt('kpiAvgUnit',       '');

    set('kpiOpen',     total);
    set('kpiProgress', aman);
    set('kpiClosed',   temuan);
    set('kpiOverdue',  tOpen);
    set('kpiAvgClose', tClosed);
    return;
  }

  // ── HR / INS / General: restore labels ───────────────────────────────────
  setTxt('kpiTitleOpen',     'OPEN');
  setTxt('kpiTitleProgress', 'PROGRESS');
  setTxt('kpiTitleClosed',   'CLOSED');
  setTxt('kpiTitleOverdue',  'OVERDUE');
  setTxt('kpiTitleAvg',      'AVG. CLOSING');
  setTxt('kpiAvgUnit',       'hari');

  const base = getVisibleReportsFromCache();
  const visibleReports = _activeTab === 'hr'  ? base.filter(r => !isInspectionReport(r))
                       : _activeTab === 'ins' ? base.filter(isInspectionReport)
                       : base;

  const openCount     = visibleReports.filter(r => (r.status_perbaikan || "OPEN") === "OPEN").length;
  const progressCount = visibleReports.filter(r => r.status_perbaikan === "PROGRESS").length;
  const closedCount   = visibleReports.filter(isClosedReal).length;

  set("kpiOpen",     openCount);
  set("kpiProgress", progressCount);
  set("kpiClosed",   closedCount);
  set("kpiOverdue",  visibleReports.filter(isOverdue).length);

  // Kondisi vs Tindakan Tidak Aman — khusus Hazard (field jenis_bahaya).
  const showKT = _activeTab === 'hr';
  const ktWrap = document.getElementById("kpiKondisiTindakan");
  if (ktWrap) ktWrap.style.display = showKT ? 'contents' : 'none';
  if (showKT) {
    const jb = (r) => String(getReportValue(r, ['jenis_bahaya'], '')).toLowerCase();
    set("kpiKondisi",  visibleReports.filter(r => jb(r).includes('kondisi tidak aman')).length);
    set("kpiTindakan", visibleReports.filter(r => jb(r).includes('tindakan tidak aman')).length);
  }

  // Avg. closing days
  const closed = visibleReports.filter(r => r.status_perbaikan === "CLOSED");
  if (closed.length) {
    const totalDays = closed.reduce((sum, r) => {
      const open  = new Date(r.tanggal_laporan || r.timestamp || 0);
      const close = new Date(r.tanggal_closing || r.closing_date || 0);
      if (isNaN(open) || isNaN(close) || close <= open) return sum;
      return sum + Math.round((close - open) / 86400000);
    }, 0);
    set("kpiAvgClose", Math.round(totalDays / closed.length));
  } else {
    set("kpiAvgClose", "-");
  }
}

// ========================================
// RENDER TABLE
// ========================================
function _setActiveKpi(id) {
  _activeKpi = id;
  document.querySelectorAll('.kpi-card--active').forEach(c => c.classList.remove('kpi-card--active'));
  if (id) document.getElementById(id)?.closest('.kpi-card')?.classList.add('kpi-card--active');
}

// Predikat filter kartu KPI. Tab SBO: kartu = Total / AMAN / ADA TEMUAN / Temuan OPEN.
function _kpiMatch(r) {
  if (!_activeKpi) return true;
  const st  = String(r.status_perbaikan || 'OPEN').toUpperCase();
  const obs = String(r.status_observasi || '').toUpperCase();
  if (_activeTab === 'sbo') {
    if (_activeKpi === 'kpiProgress') return obs === 'AMAN';
    if (_activeKpi === 'kpiClosed')   return obs === 'ADA_TEMUAN';
    if (_activeKpi === 'kpiOverdue')  return obs === 'ADA_TEMUAN' && st !== 'CLOSED';
    return true; // kpiOpen = Total Observasi
  }
  if (_activeKpi === 'kpiOpen')     return st === 'OPEN';
  if (_activeKpi === 'kpiProgress') return st === 'PROGRESS';
  if (_activeKpi === 'kpiClosed')   return st === 'CLOSED';
  if (_activeKpi === 'kpiOverdue')  return isOverdue(r);
  if (_activeKpi === 'kpiKondisi')  return String(r.jenis_bahaya || '') === 'Kondisi Tidak Aman';
  if (_activeKpi === 'kpiTindakan') return String(r.jenis_bahaya || '') === 'Tindakan Tidak Aman';
  return true;
}

function renderTable() {
  const tbody =
    document.getElementById("reportTableBody");

  const search =
    document.getElementById("searchInput")
      .value
      .toLowerCase();

  const statusFilter =
    document.getElementById("statusFilter")
      .value;
  const typeFilter =
    document.getElementById("typeFilter")
      ?.value || "";

  // Tanggal & perusahaan sudah difilter di scopeByContext (getVisibleReportsFromCache /
  // visibleSbo) agar berlaku di KPI & chart juga, bukan cuma tabel ini.
  const baseList = typeFilter === 'SBO' ? visibleSbo() : getVisibleReportsFromCache();
  const filtered = baseList.filter(report => {
    const status = report.status_perbaikan || report.status_observasi || "OPEN";

    const matchesSearch =
      !search ||
      (report.id || report.id_sbo || "").toLowerCase().includes(search) ||
      (report.nama || report.nama_observer || "").toLowerCase().includes(search) ||
      (report.nama_pic || "").toLowerCase().includes(search) ||
      (getDashboardLocation(report) || "").toLowerCase().includes(search);

    const matchesStatus = !statusFilter || status === statusFilter;
    // SBO sudah difilter dari baseList; HAZARD/INSPECTION tetap difilter
    const matchesType = typeFilter === 'SBO' || !typeFilter || getReportType(report) === typeFilter;

    const matchesOverdue = !overdueOnlyFilter || isOverdue(report);
    // Drill-down INS: filter per jenis inspeksi
    const matchesInsJenis = !_insJenisFilter || _activeTab !== 'ins' ||
      (report.inspection_sheet || '').trim().toUpperCase() === _insJenisFilter;
    return matchesSearch && matchesStatus && matchesType && matchesOverdue && matchesInsJenis && _kpiMatch(report);
  });

  filteredReports = filtered;
  currentPage = 1;

  renderTablePage();
  // Hanya kirim HR+INS ke renderDashboardCharts (SBO punya renderSboSection sendiri)
  const visForCharts = typeFilter === 'SBO' ? visibleSbo() : filtered;
  renderDashboardCharts(visForCharts);
}

function renderTablePage() {
  const tbody = document.getElementById("reportTableBody");
  if (!tbody) return;

  if (filteredReports.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="loading-row">Tidak ada data.</td></tr>`;
    _renderKartuHp([], 0);
    renderPagination();
    return;
  }

  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, filteredReports.length);
  _renderKartuHp(filteredReports.slice(startIdx, endIdx), startIdx);

  tbody.innerHTML = filteredReports.slice(startIdx, endIdx)
    .map((report, localIndex) => {
      const globalIndex = startIdx + localIndex;
      // Deteksi apakah ini baris SBO (punya status_observasi atau id_sbo)
      const isSboRow = !!(report.status_observasi || report.id_sbo);
      const status = isSboRow
        ? (report.status_perbaikan || report.status_observasi || 'OPEN')
        : (report.status_perbaikan || 'OPEN');
      const badgeClass = status === "OPEN" ? "status-open" : status === "PROGRESS" ? "status-progress" : (status === 'AMAN' ? 'status-closed' : "status-closed");
      const overdue = isOverdue(report);

      if (isSboRow) {
        const tgl = report.tgl_observasi ? formatDate(report.tgl_observasi) : '-';
        const observer = report.nama_observer || report.nama || '-';
        const lokasi   = report.lokasi || '-';
        const jobDesc  = report.nama_pekerjaan || '-';
        const statusObs = report.status_observasi || '-';
        const obsClass = statusObs === 'AMAN' ? 'status-closed' : (statusObs === 'ADA_TEMUAN' ? 'status-progress' : 'status-open');
        return `
          <tr${overdue ? ' class="row-overdue"' : ''}>
            <td><strong>${report.id || report.id_sbo || ''}</strong></td>
            <td><span class="report-type-badge" style="background:#fffbeb;color:#92400e;border:1px solid #fde68a">SBO</span></td>
            <td>${tgl}</td>
            <td>${observer}</td>
            <td>${lokasi}</td>
            <td>${jobDesc}</td>
            <td>-</td>
            <td><span class="status-badge ${obsClass}">${statusObs}</span>${overdue ? '<span class="badge-overdue">Overdue</span>' : ''}</td>
            <td><a href="sbo.html" class="btn-view" style="text-decoration:none">Lihat</a></td>
          </tr>
        `;
      }

      return `
        <tr${overdue ? ' class="row-overdue"' : ''}>
          <td><strong>${report.id || ""}</strong></td>
          <td><span class="report-type-badge ${getReportType(report).toLowerCase()}">${getReportTypeLabel(report)}</span></td>
          <td>${formatDate(report.timestamp)}</td>
          <td>${report.nama || ""}</td>
          <td>${getDashboardLocation(report)}</td>
          <td><div class="td-clamp" title="${escapeHTML(getDashboardDescription(report))}">${escapeHTML(getDashboardDescription(report))}</div></td>
          <td>${report.nama_pic || ""}</td>
          <td><span class="status-badge ${badgeClass}">${status}</span>${overdue ? '<span class="badge-overdue">Overdue</span>' : ''}</td>
          <td>
            <button class="btn-view" data-report-index="${globalIndex}" aria-label="Lihat detail laporan">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 5c-7 0-10 6.3-10 7s3 7 10 7 10-6.3 10-7-3-7-10-7zm0 12c-3.9 0-6.7-2.7-8-5 1.3-2.3 4.1-5 8-5s6.7 2.7 8 5c-1.3 2.3-4.1 5-8 5zm0-9a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/></svg>
              Lihat
            </button>
          </td>
        </tr>
      `;
    })
    .join("");

  renderPagination();
}

function renderPagination() {
  const container = document.getElementById("tablePagination");
  if (!container) return;

  const total = filteredReports.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const end = Math.min(currentPage * PAGE_SIZE, total);

  if (total <= PAGE_SIZE) {
    container.innerHTML = `<div class="pagination-info">${total} laporan</div>`;
    return;
  }

  container.innerHTML = `
    <div class="pagination-info">Menampilkan ${start}–${end} dari ${total} laporan</div>
    <div class="pagination-controls">
      <button class="pagination-btn" ${currentPage <= 1 ? "disabled" : ""} onclick="goToPage(${currentPage - 1})" aria-label="Halaman sebelumnya">
        <i class="fa-solid fa-chevron-left"></i>
      </button>
      <span class="pagination-page">${currentPage} / ${totalPages}</span>
      <button class="pagination-btn" ${currentPage >= totalPages ? "disabled" : ""} onclick="goToPage(${currentPage + 1})" aria-label="Halaman berikutnya">
        <i class="fa-solid fa-chevron-right"></i>
      </button>
    </div>
  `;
}

function goToPage(page) {
  const totalPages = Math.max(1, Math.ceil(filteredReports.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, page), totalPages);
  renderTablePage();
  document.querySelector(".table-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Label angka pada chart (chartjs-plugin-datalabels): line → di atas titik, lainnya → di tengah; sembunyikan nol.
if (typeof Chart !== 'undefined' && typeof ChartDataLabels !== 'undefined' && !Chart.registry.plugins.get('datalabels')) {
  Chart.register(ChartDataLabels);
  Chart.defaults.set('plugins.datalabels', {
    color: (c) => c.chart.config.type === 'line' ? '#334155' : '#fff',
    textStrokeColor: (c) => c.chart.config.type === 'line' ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.45)',
    textStrokeWidth: 2,
    font: { weight: '700', size: 10 },
    anchor: (c) => c.chart.config.type === 'line' ? 'end' : 'center',
    align:  (c) => c.chart.config.type === 'line' ? 'top' : 'center',
    formatter: (v) => {
      const n = (v && typeof v === 'object') ? (v.y ?? v.r ?? null) : v;
      return (n === 0 || n == null || n === '') ? null : n;
    },
  });
}

function renderDashboardCharts(reportsList) {
  if (typeof Chart === "undefined") {
    console.warn("Chart.js is not loaded yet.");
    return;
  }

  // ── SBO tab: gunakan _sboReports, render chart berbeda ───────────────────
  if (_activeTab === 'sbo') {
    _renderSboTabCharts();
    renderLeaderboard([], 'sbo');
    renderDeptBreakdown([], 'sbo');
    return;
  }

  // ── Update chart titles sesuai tab ───────────────────────────────────────
  const titles = {
    hr:  ['Distribusi Status Hazard Report', 'Lokasi Bahaya (Top 5)', 'Tren Hazard Report per Bulan'],
    ins: ['Distribusi Status Inspeksi',      'Lokasi Inspeksi (Top 5)', 'Tren Inspeksi per Bulan'],
  };
  const [tStatus, tLokasi, tTrend] = titles[_activeTab] || ['Distribusi Status Laporan', 'Temuan Berdasarkan Lokasi (Top 5)', 'Tren Laporan per Bulan (6 Bulan Terakhir)'];
  const setTitle = (id, txt) => { const e = document.getElementById(id); if (e) e.textContent = txt; };
  setTitle('chartTitleStatus', tStatus);
  setTitle('chartTitleLokasi', tLokasi);
  setTitle('chartTitleTrend',  tTrend);

  // ── Leaderboard/dept titles ───────────────────────────────────────────────
  const lbTitle = document.getElementById('leaderboardTitle');
  if (lbTitle) lbTitle.innerHTML = `<i class="fa-solid fa-trophy" style="color:#F2A900"></i> ${_activeTab === 'ins' ? 'Top Pemeriksa (Inspeksi)' : 'Top Pelapor'}`;
  const dtTitle = document.getElementById('deptTitle');
  if (dtTitle) dtTitle.innerHTML = `<i class="fa-solid fa-sitemap" style="color:#307FE2"></i> Distribusi per Departemen`;

  // 1. Process Status Data
  let statusCounts = { OPEN: 0, PROGRESS: 0, CLOSED: 0 };
  reportsList.forEach(r => {
    const status = r.status_perbaikan || "OPEN";
    if (statusCounts[status] !== undefined) {
      statusCounts[status]++;
    }
  });

  // 2. Process Location Data
  let locationCounts = {};
  reportsList.forEach(r => {
    const loc = getDashboardLocation(r) || "Tidak Diketahui";
    const normalizedLoc = loc.trim();
    locationCounts[normalizedLoc] = (locationCounts[normalizedLoc] || 0) + 1;
  });

  let sortedLocations = Object.entries(locationCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  let locationLabels = sortedLocations.map(item => item[0]);
  let locationData = sortedLocations.map(item => item[1]);

  if (locationLabels.length === 0) {
    locationLabels = ["Tidak Ada Data"];
    locationData = [0];
  }

  // --- Render Status Chart (Doughnut) ---
  const ctxStatus = document.getElementById("chartStatus")?.getContext("2d");
  if (ctxStatus) {
    if (statusChartInstance) {
      statusChartInstance.destroy();
    }

    statusChartInstance = new Chart(ctxStatus, {
      type: "doughnut",
      data: {
        labels: ["OPEN", "PROGRESS", "CLOSED"],
        datasets: [{
          data: [statusCounts.OPEN, statusCounts.PROGRESS, statusCounts.CLOSED],
          backgroundColor: ["#dc2626", "#d97706", "#16a34a"],
          borderWidth: 1,
          borderColor: "#ffffff"
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              font: {
                family: "Inter, system-ui, sans-serif",
                weight: "bold",
                size: 11
              },
              color: "#475569"
            }
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                const value = context.raw;
                const percentage = total > 0 ? Math.round((value / total) * 100) : 0;
                return ` ${context.label}: ${value} (${percentage}%)`;
              }
            }
          }
        },
        cutout: "70%"
      }
    });
  }

  // --- Render Trend Chart (Stacked Bar by Status) ---
  const ctxTrend = document.getElementById("chartTrend")?.getContext("2d");
  if (ctxTrend) {
    if (trendChartInstance) trendChartInstance.destroy();
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      return { label: d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }), year: d.getFullYear(), month: d.getMonth() };
    });
    const byMonth = (status) => months.map(m =>
      reportsList.filter(r => {
        const d = parseReportDate(r);
        return d && d.getFullYear() === m.year && d.getMonth() === m.month &&
               (r.status_perbaikan || "OPEN") === status;
      }).length
    );
    trendChartInstance = new Chart(ctxTrend, {
      type: "bar",
      data: {
        labels: months.map(m => m.label),
        datasets: [
          { label: "OPEN",     data: byMonth("OPEN"),     backgroundColor: "rgba(220,38,38,.75)",  borderRadius: 4 },
          { label: "PROGRESS", data: byMonth("PROGRESS"), backgroundColor: "rgba(245,158,11,.75)", borderRadius: 4 },
          { label: "CLOSED",   data: byMonth("CLOSED"),   backgroundColor: "rgba(22,163,74,.75)",  borderRadius: 4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { font: { size: 11 }, color: "#475569" } }
        },
        scales: {
          x: { stacked: true, ticks: { color: "#475569", font: { weight: "bold", size: 11 } }, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0, color: "#64748b", font: { size: 11 } }, grid: { color: "#f1f5f9" } }
        }
      }
    });
  }

  // --- Analytics: Leaderboard + Dept Breakdown ---
  renderLeaderboard(reportsList);
  renderDeptBreakdown(reportsList);

  // --- Render Location Chart (Horizontal Bar) ---
  const ctxLokasi = document.getElementById("chartLokasi")?.getContext("2d");
  if (ctxLokasi) {
    if (lokasiChartInstance) {
      lokasiChartInstance.destroy();
    }

    lokasiChartInstance = new Chart(ctxLokasi, {
      type: "bar",
      data: {
        labels: locationLabels,
        datasets: [{
          label: "Jumlah Temuan",
          data: locationData,
          backgroundColor: "rgba(37, 99, 235, 0.8)",
          hoverBackgroundColor: "#2563eb",
          borderRadius: 8,
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: "y",
        plugins: {
          legend: {
            display: false
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              precision: 0,
              color: "#64748b",
              font: {
                family: "Inter, system-ui, sans-serif",
                size: 10
              }
            },
            grid: {
              color: "#f1f5f9"
            }
          },
          y: {
            ticks: {
              color: "#475569",
              font: {
                family: "Inter, system-ui, sans-serif",
                weight: "bold",
                size: 10
              }
            },
            grid: {
              display: false
            }
          }
        }
      }
    });
  }

  // Widget tambahan: hanya di tab General
  if (_activeTab === 'general') {
    renderModuleTrend(reportsList);
  }
}

// ── Helpers shared ───────────────────────────────────────────────────────────

function _last6Months() {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`, label: d.toLocaleDateString('id-ID', { month:'short', year:'2-digit' }) });
  }
  return months;
}

function _countByMonth(list) {
  const m = {};
  list.forEach(r => {
    const d = parseReportDate(r);
    if (!d) return;
    const k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    m[k] = (m[k] || 0) + 1;
  });
  return m;
}

// ── renderModuleSummary ──────────────────────────────────────────────────────

function renderModuleSummary(visibleReports) {
  // D6 (16 Des 2026): kartu modul = total + batang komposisi status + 3 angka kunci (tinggi seragam).
  const all = visibleReports || [];
  const hrList  = all.filter(r => !isInspectionReport(r));
  const insList = all.filter(r =>  isInspectionReport(r));
  const now = new Date();
  const bulanIni = list => list.filter(r => { const d = parseReportDate(r); return d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;
  const pct = (a, b) => b > 0 ? Math.round(a / b * 100) : 0;
  const statusLaporan = list => ({
    open:     list.filter(r => (r.status_perbaikan || 'OPEN') === 'OPEN').length,
    progress: list.filter(r => ['PROGRESS', 'FOLLOWUP'].includes(r.status_perbaikan)).length,
    closed:   list.filter(isClosedReal).length,
    tr:       list.filter(isTidakRelevan).length,
  });

  const hr = statusLaporan(hrList), ins = statusLaporan(insList);
  const insJenis = _mostCommon(insList, r => r.inspection_sheet || r.jenis_inspeksi || r.tipe_inspeksi || '-');
  const hrAvg = _avgClosingDays(hrList), insAvg = _avgClosingDays(insList);

  _modCard('modCardHr', {
    ikon: 'fa-triangle-exclamation', judul: 'Hazard Report', total: hrList.length, satuan: 'laporan',
    inti: `${pct(hr.closed, hrList.length)}% selesai diperbaiki`,
    segmen: [['Open', hr.open, '#ef4444'], ['Progress', hr.progress, '#f59e0b'], ['Closed', hr.closed, '#22c55e'], ['Tidak relevan', hr.tr, '#94a3b8']],
    mini: [['fa-clock', hrList.filter(isOverdue).length, 'Overdue', 'red'], ['fa-stopwatch', hrAvg > 0 ? hrAvg + ' hr' : '-', 'Rata² closing'], ['fa-calendar-plus', bulanIni(hrList), 'Bulan ini']],
  });
  _modCard('modCardIns', {
    ikon: 'fa-list-check', judul: 'Inspeksi', total: insList.length, satuan: 'laporan',
    inti: insJenis && insJenis !== '-' ? `Terbanyak: ${(_INS_LABELS[insJenis] || insJenis).replace(/^Inspeksi /, '')}` : `${pct(ins.closed, insList.length)}% selesai`,
    segmen: [['Open', ins.open, '#ef4444'], ['Progress', ins.progress, '#f59e0b'], ['Closed', ins.closed, '#22c55e'], ['Tidak relevan', ins.tr, '#94a3b8']],
    mini: [['fa-clock', insList.filter(isOverdue).length, 'Overdue', 'red'], ['fa-stopwatch', insAvg > 0 ? insAvg + ' hr' : '-', 'Rata² closing'], ['fa-calendar-plus', bulanIni(insList), 'Bulan ini']],
  });

  const sbo = visibleSbo();
  const sboAman   = sbo.filter(r => (r.status_observasi || '').toUpperCase() === 'AMAN').length;
  const temuan    = sbo.filter(r => (r.status_observasi || '').toUpperCase() === 'ADA_TEMUAN');
  const tOpen     = temuan.filter(r => (r.status_perbaikan || 'OPEN') !== 'CLOSED').length;
  const tClosed   = temuan.filter(r => (r.status_perbaikan || '') === 'CLOSED').length;
  const tOverdue  = temuan.filter(r => {
    if ((r.status_perbaikan || 'OPEN') === 'CLOSED') return false;
    const due = new Date(r.batas_waktu || r.tanggal_rencana || '');
    return !isNaN(due) && due < now;
  }).length;
  _modCard('modCardSbo', {
    ikon: 'fa-eye', judul: 'Safe Behavior Observation', total: sbo.length, satuan: 'observasi',
    inti: sbo.length ? `${pct(sboAman, sbo.length)}% observasi aman` : 'Belum ada observasi',
    segmen: [['Aman', sboAman, '#22c55e'], ['Ada temuan', temuan.length, '#f59e0b']],
    mini: [['fa-circle-exclamation', tOpen, 'Temuan open', 'red'], ['fa-clock', tOverdue, 'Overdue', 'red'], ['fa-circle-check', temuan.length ? pct(tClosed, temuan.length) + '%' : '-', 'Temuan closed']],
  });
}

function _modCard(id, c) {
  const el = document.getElementById(id);
  if (!el) return;
  const total = c.segmen.reduce((a, s) => a + s[1], 0);
  const bar = total
    ? c.segmen.filter(s => s[1] > 0).map(s => `<i style="width:${(s[1] / total * 100).toFixed(1)}%;background:${s[2]}" title="${s[0]}: ${s[1]}"></i>`).join('')
    : '';
  el.innerHTML = `
    <div class="mc-hd">
      <div class="mc-ic"><i class="fa-solid ${c.ikon}"></i></div>
      <div class="mc-tt"><div class="mc-judul">${c.judul}</div><div class="mc-inti">${escapeHTML(c.inti)}</div></div>
      <div class="mc-total"><b>${c.total}</b><span>${c.satuan}</span></div>
    </div>
    <div class="mc-bar" role="img" aria-label="${c.segmen.map(s => `${s[0]} ${s[1]}`).join(', ')}">${bar}</div>
    <div class="mc-leg">${c.segmen.map(s => `<span style="--d:${s[2]}">${s[0]} <b>${s[1]}</b></span>`).join('')}</div>
    <div class="mc-mini">${c.mini.map(m => `<div class="mc-m${m[3] ? ' mc-' + m[3] : ''}"><i class="fa-solid ${m[0]}"></i><b>${m[1]}</b><small>${m[2]}</small></div>`).join('')}</div>`;
}

// D7: laporan "Ditutup – Tidak Relevan" (tutup massal SA) tidak dihitung sebagai perbaikan selesai.
const isTidakRelevan = r => String(r?.closing_status || '') === 'tidak_relevan';
const isClosedReal   = r => (r?.status_perbaikan || '') === 'CLOSED' && !isTidakRelevan(r);

function _ms(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }

function _avgClosingDays(list) {
  // D1: data menyimpan tanggal_closing (dulu dibaca tanggal_closed → selalu "-"). Tidak Relevan dikecualikan.
  const tglTutup = r => r.tanggal_closing || r.tanggal_closed || '';
  const closed = list.filter(r => isClosedReal(r) && tglTutup(r));
  if (!closed.length) return 0;
  const sum = closed.reduce((acc, r) => {
    const open = parseReportDate(r);
    const cls  = new Date(tglTutup(r));
    if (!open || isNaN(cls)) return acc;
    return acc + (cls - open) / 86400000;
  }, 0);
  return Math.round(sum / closed.length);
}

function _mostCommon(list, keyFn) {
  const m = {};
  list.forEach(r => { const k = keyFn(r); if (k && k !== '-') m[k] = (m[k]||0)+1; });
  return Object.entries(m).sort((a,b)=>b[1]-a[1])[0]?.[0] || '-';
}

// ── renderModuleTrend ────────────────────────────────────────────────────────

function renderModuleTrend(visibleReports) {
  const canvas = document.getElementById('chartModuleTrend');
  if (!canvas) return;

  const months = _last6Months();
  const labels  = months.map(m => m.label);

  const hrList  = (visibleReports||[]).filter(r => !isInspectionReport(r));
  const insList = (visibleReports||[]).filter(r =>  isInspectionReport(r));

  const hrM   = _countByMonth(hrList);
  const insM  = _countByMonth(insList);
  const sboM  = _countByMonth(visibleSbo());

  const hrData  = months.map(m => hrM[m.key]  || 0);
  const insData = months.map(m => insM[m.key] || 0);
  const sboData = months.map(m => sboM[m.key] || 0);

  if (moduleTrendChartInstance) moduleTrendChartInstance.destroy();
  moduleTrendChartInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Hazard Report', data: hrData,  backgroundColor: 'rgba(48,127,226,.75)',  borderRadius: 4 },
        { label: 'Inspeksi',      data: insData, backgroundColor: 'rgba(16,185,129,.75)', borderRadius: 4 },
        { label: 'SBO',           data: sboData, backgroundColor: 'rgba(245,158,11,.75)', borderRadius: 4 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'top' }, tooltip: { mode: 'index', intersect: false } },
      scales: {
        x: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { color: '#f1f5f9' } },
        y: { beginAtZero: true, ticks: { precision: 0, color: '#64748b', font: { size: 10 } }, grid: { color: '#f1f5f9' } },
      },
    },
  });
}

// ── renderSboSection ─────────────────────────────────────────────────────────

function renderSboSection() {
  const sbo = visibleSbo();
  if (!sbo.length) return;

  // Pie: AMAN vs ADA_TEMUAN
  const pieCvs = document.getElementById('sboChartStatus');
  if (pieCvs) {
    const aman   = sbo.filter(r => (r.status_observasi||'').toUpperCase() === 'AMAN').length;
    const temuan = sbo.filter(r => (r.status_observasi||'').toUpperCase() === 'ADA_TEMUAN').length;
    if (sboStatusChartInstance) sboStatusChartInstance.destroy();
    sboStatusChartInstance = new Chart(pieCvs, {
      type: 'doughnut',
      data: {
        labels: ['AMAN', 'ADA TEMUAN'],
        datasets: [{ data: [aman, temuan], backgroundColor: ['#10b981','#f59e0b'], borderWidth: 0 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        cutout: '60%',
      },
    });
  }

  // Bar: Top 5 kategori temuan
  const barCvs = document.getElementById('sboChartCategory');
  if (barCvs) {
    const cm = {};
    sbo.forEach(r => {
      const cats = String(r.kategori_temuan || r.kategori || '').split(/[,;]+/).map(s=>s.trim()).filter(Boolean);
      cats.forEach(c => { cm[c] = (cm[c]||0)+1; });
    });
    const sorted = Object.entries(cm).sort((a,b)=>b[1]-a[1]).slice(0,5);
    if (sboCategoryChartInstance) sboCategoryChartInstance.destroy();
    sboCategoryChartInstance = new Chart(barCvs, {
      type: 'bar',
      data: {
        labels: sorted.map(([k])=>k),
        datasets: [{ label: 'Jumlah', data: sorted.map(([,v])=>v), backgroundColor: 'rgba(245,158,11,.8)', borderRadius: 4 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        indexAxis: 'y',
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { precision: 0, color: '#64748b', font:{size:10} }, grid:{color:'#f1f5f9'} },
          y: { ticks: { color:'#475569', font:{size:10} }, grid:{display:false} },
        },
      },
    });
  }

  // Line: trend SBO per bulan
  const trendCvs = document.getElementById('sboChartTrend');
  if (trendCvs) {
    const months = _last6Months();
    const sboM   = _countByMonth(sbo);
    if (sboTrendChartInstance) sboTrendChartInstance.destroy();
    sboTrendChartInstance = new Chart(trendCvs, {
      type: 'line',
      data: {
        labels: months.map(m=>m.label),
        datasets: [{
          label: 'Observasi SBO',
          data: months.map(m=>sboM[m.key]||0),
          borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,.12)',
          tension: 0.35, fill: true, pointRadius: 4,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color:'#64748b', font:{size:10} }, grid:{color:'#f1f5f9'} },
          y: { beginAtZero: true, ticks: { precision:0, color:'#64748b', font:{size:10} }, grid:{color:'#f1f5f9'} },
        },
      },
    });
  }
}

// ── SBO Tab: render chartStatus/Lokasi/Trend dengan data SBO ─────────────────

function _renderSboTabCharts() {
  const sbo = visibleSbo();
  if (typeof Chart === 'undefined') return;

  // Update judul chart
  const setTitle = (id, txt) => { const e = document.getElementById(id); if (e) e.textContent = txt; };
  setTitle('chartTitleStatus', 'Status Observasi (AMAN / ADA TEMUAN)');
  setTitle('chartTitleLokasi', 'Lokasi Observasi (Top 5)');
  setTitle('chartTitleTrend',  'Tren Observasi SBO per Bulan (6 Bulan)');

  // Pie: AMAN vs ADA_TEMUAN
  const statusCvs = document.getElementById('chartStatus');
  if (statusCvs) {
    const aman   = sbo.filter(r => (r.status_observasi||'').toUpperCase() === 'AMAN').length;
    const temuan = sbo.filter(r => (r.status_observasi||'').toUpperCase() === 'ADA_TEMUAN').length;
    if (statusChartInstance) statusChartInstance.destroy();
    statusChartInstance = new Chart(statusCvs, {
      type: 'doughnut',
      data: {
        labels: ['AMAN', 'ADA TEMUAN'],
        datasets: [{ data: [aman, temuan], backgroundColor: ['#10b981', '#f59e0b'], borderWidth: 0 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        cutout: '55%',
      },
    });
  }

  // Bar: top 5 lokasi SBO
  const lokasiCvs = document.getElementById('chartLokasi');
  if (lokasiCvs) {
    const locMap = {};
    sbo.forEach(r => { const l = r.lokasi || 'Tidak Diketahui'; locMap[l] = (locMap[l]||0)+1; });
    const sorted = Object.entries(locMap).sort((a,b)=>b[1]-a[1]).slice(0,5);
    if (lokasiChartInstance) lokasiChartInstance.destroy();
    lokasiChartInstance = new Chart(lokasiCvs, {
      type: 'bar',
      data: {
        labels: sorted.map(([k])=>k),
        datasets: [{ label: 'Observasi', data: sorted.map(([,v])=>v), backgroundColor: 'rgba(245,158,11,.8)', borderRadius:4 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, indexAxis: 'y',
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { precision:0, color:'#64748b', font:{size:10} }, grid:{color:'#f1f5f9'} },
          y: { ticks: { color:'#475569', font:{size:10} }, grid:{display:false} },
        },
      },
    });
  }

  // Line: trend SBO per bulan (reuse chartTrend canvas)
  const trendCvs = document.getElementById('chartTrend');
  if (trendCvs) {
    const months = _last6Months();
    const sboM   = _countByMonth(sbo);
    if (trendChartInstance) trendChartInstance.destroy();
    trendChartInstance = new Chart(trendCvs, {
      type: 'line',
      data: {
        labels: months.map(m=>m.label),
        datasets: [{
          label: 'Observasi SBO',
          data: months.map(m=>sboM[m.key]||0),
          borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,.12)',
          tension: 0.35, fill: true, pointRadius: 4,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color:'#64748b', font:{size:10} }, grid:{color:'#f1f5f9'} },
          y: { beginAtZero: true, ticks: { precision:0, color:'#64748b', font:{size:10} }, grid:{color:'#f1f5f9'} },
        },
      },
    });
  }

  // Also render sboSection (pie + kategori) in SBO tab
  renderSboSection();
}

// ── renderInsSection ──────────────────────────────────────────────────────────

function wrapLabel(str, maxLen) {
  const max = maxLen || 22;
  const words = String(str).split(/\s+/);
  const lines = [];
  let cur = '';
  words.forEach(w => {
    if (!cur) { cur = w; return; }
    if ((cur + ' ' + w).length <= max) { cur += ' ' + w; }
    else { lines.push(cur); cur = w; }
  });
  if (cur) lines.push(cur);
  return lines.length > 1 ? lines : str; // array = multiline, string = single line
}

const _INS_LABELS = {
  INS_CB: 'Inspeksi Conveyor Belt',
  INS_JA: 'Inspeksi Jalan Angkut',
  INS_MD: 'Inspeksi Mess dan Dapur',
  INS_KG: 'Inspeksi Kantor dan Gudang',
  INS_SP: 'Inspeksi Settling Pond',
  INS_T:  'Inspeksi Tambang',
  INS_TB: 'Inspeksi Tangki BBM',
  INS_WS: 'Inspeksi Workshop',
};

function renderInsSection() {
  const canvas = document.getElementById('insChartJenis');
  if (!canvas || typeof Chart === 'undefined') return;

  const insList = getVisibleReportsFromCache().filter(isInspectionReport);

  // Hitung per kode (bukan nama) supaya bisa filter tabel pakai kode
  const rawCounts = {};
  insList.forEach(r => {
    const code = (r.inspection_sheet || r.jenis_inspeksi || r.tipe_inspeksi || 'LAINNYA').trim().toUpperCase();
    rawCounts[code] = (rawCounts[code] || 0) + 1;
  });

  const sorted = Object.entries(rawCounts).sort((a, b) => b[1] - a[1]);
  if (!sorted.length) return;

  _insSortedCodes = sorted.map(([code]) => code);
  const labels = sorted.map(([code]) => _INS_LABELS[code] || code);
  const data   = sorted.map(([, v]) => v);

  // Warna bar: highlighted jika sedang di-filter
  const barColors = () => _insSortedCodes.map(code =>
    _insJenisFilter
      ? (code === _insJenisFilter ? 'rgba(16,185,129,1)' : 'rgba(16,185,129,.25)')
      : 'rgba(16,185,129,.8)'
  );

  if (insJenisChartInstance) insJenisChartInstance.destroy();
  insJenisChartInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label: 'Jumlah Inspeksi', data, backgroundColor: barColors(), borderRadius: 4 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => labels[items[0]?.dataIndex] || '',
            label:  (item) => ` ${item.raw} inspeksi — klik untuk lihat temuan`,
          },
        },
      },
      scales: {
        x: { beginAtZero: true, ticks: { precision: 0, color: '#64748b', font: { size: 10 } }, grid: { color: '#f1f5f9' } },
        y: { ticks: { color: '#475569', font: { size: 11 }, autoSkip: false }, grid: { display: false } },
      },
      onClick: (evt, elements) => {
        if (!elements.length) return;
        const clickedCode = _insSortedCodes[elements[0].index];
        // Toggle: klik sama → clear filter
        _insJenisFilter = (_insJenisFilter === clickedCode) ? '' : clickedCode;
        // Update warna bar tanpa re-render seluruh chart
        insJenisChartInstance.data.datasets[0].backgroundColor = barColors();
        insJenisChartInstance.update('none');
        // Update chip + panel temuan + tabel
        _renderInsFilterChip();
        renderInsTemuanPanel(_insJenisFilter);
        renderTable();
        if (_insJenisFilter) {
          document.getElementById('insTemuanPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      },
    },
  });

  const minH = Math.max(280, sorted.length * 44);
  canvas.parentElement.style.minHeight = minH + 'px';
  insJenisChartInstance.resize();
  _renderInsFilterChip();
}

function _renderInsFilterChip() {
  const chipId = 'insFilterChip';
  let chip = document.getElementById(chipId);
  if (!_insJenisFilter) {
    if (chip) chip.remove();
    return;
  }
  const label = _INS_LABELS[_insJenisFilter] || _insJenisFilter;
  if (!chip) {
    chip = document.createElement('div');
    chip.id = chipId;
    chip.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 14px;background:#ecfdf5;border:1.5px solid #6ee7b7;border-radius:8px;font-size:.82rem;font-weight:600;color:#065f46;margin:0 20px 8px;flex-wrap:wrap';
    // Sisipkan sebelum filter-bar
    const filterBar = document.querySelector('.filter-bar');
    if (filterBar) filterBar.parentNode.insertBefore(chip, filterBar);
  }
  chip.innerHTML = `<i class="fa-solid fa-filter"></i> Filter: <strong>${label}</strong>
    <button onclick="_insJenisFilter='';_renderInsFilterChip();renderInsTemuanPanel('');if(insJenisChartInstance){insJenisChartInstance.data.datasets[0].backgroundColor=_insSortedCodes.map(()=>'rgba(16,185,129,.8)');insJenisChartInstance.update('none');}renderTable();"
      style="margin-left:4px;background:#d1fae5;border:1px solid #6ee7b7;border-radius:6px;padding:2px 8px;cursor:pointer;font-size:.78rem;color:#065f46">
      × Hapus Filter
    </button>`;
}

// ── Panel temuan abnormal per jenis inspeksi ────────────────────────────────

function renderInsTemuanPanel(code) {
  // Destroy chart lama
  if (_insTemuanChartInstance) { _insTemuanChartInstance.destroy(); _insTemuanChartInstance = null; }

  let panel = document.getElementById('insTemuanPanel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'insTemuanPanel';
    document.getElementById('insSection')?.appendChild(panel);
  }

  if (!code) { panel.style.display = 'none'; panel.innerHTML = ''; return; }

  const insList = getVisibleReportsFromCache().filter(r =>
    isInspectionReport(r) &&
    (r.inspection_sheet || '').trim().toUpperCase() === code
  );
  const withTemuan = insList.filter(r => r.temuan_inspeksi && r.temuan_inspeksi.trim());
  const jenisLabel = _INS_LABELS[code] || code;
  panel.style.display = '';

  if (!withTemuan.length) {
    panel.innerHTML = `<div class="ins-no-temuan">
      <i class="fa-solid fa-circle-check" style="color:#10b981"></i>
      Tidak ada temuan abnormal tercatat untuk <strong>${jenisLabel}</strong>.
    </div>`;
    return;
  }

  // Hitung frekuensi tiap item abnormal di semua laporan jenis ini
  const freq = {};
  withTemuan.forEach(r => {
    let items = [];
    try {
      const cl = JSON.parse(r.inspection_checklist || '[]');
      items = cl.filter(x => x.status === 'Abnormal' || x.status === 'abnormal').map(x => x.item || '');
    } catch {}
    if (!items.length && r.temuan_inspeksi) {
      items = r.temuan_inspeksi.trim().split(/\n+/).filter(Boolean).map(line => {
        const sep = line.indexOf(' : ');
        return sep > -1 ? line.slice(0, sep) : line;
      });
    }
    items.forEach(name => {
      const key = name.trim();
      if (key) freq[key] = (freq[key] || 0) + 1;
    });
  });

  // Sort desc, ambil maks 20 item teratas
  const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 20);
  // Buang nomor urut checklist ("1. ") + bungkus jadi beberapa baris agar kalimat utuh.
  const wrapW = window.innerWidth <= 600 ? 26 : 48;
  const wrapLabel = (t) => {
    const lines = [];
    let cur = '';
    for (const w of t.split(/\s+/)) {
      if (cur && (cur + ' ' + w).length > wrapW) { lines.push(cur); cur = w; }
      else cur = cur ? cur + ' ' + w : w;
    }
    if (cur) lines.push(cur);
    return lines;
  };
  const labels = sorted.map(([k]) => wrapLabel(k.replace(/^\s*\d+\s*[.)]\s*/, '')));
  const values = sorted.map(([, v]) => v);

  // Warna gradasi: merah penuh untuk tertinggi, merah muda untuk terendah
  const max = values[0] || 1;
  const barColors = values.map(v => {
    const alpha = 0.35 + 0.65 * (v / max);
    return `rgba(220,38,38,${alpha.toFixed(2)})`;
  });

  // Chart height proporsional ke jumlah bar (min 260px)
  const chartH = Math.max(260, labels.reduce((n, l) => n + Math.max(2, l.length), 0) * 17 + 60);

  panel.innerHTML = `
    <div class="section-heading" style="color:#dc2626;border-top-color:#fecaca;margin-top:16px">
      <i class="fa-solid fa-triangle-exclamation"></i>
      Frekuensi Temuan Abnormal — ${esc(jenisLabel)}
      <span style="font-size:.75rem;font-weight:500;color:#94a3b8;text-transform:none">(dari ${withTemuan.length} laporan)</span>
    </div>
    <div class="chart-card" style="margin-top:10px">
      <div class="chart-container" style="height:${chartH}px;position:relative">
        <canvas id="insTemuanChart"></canvas>
      </div>
    </div>`;

  const ctx = document.getElementById('insTemuanChart').getContext('2d');
  _insTemuanChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Frekuensi Abnormal',
        data: values,
        backgroundColor: barColors,
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.parsed.x}× ditemukan abnormal`,
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { stepSize: 1, precision: 0 },
          grid: { color: 'rgba(0,0,0,.06)' },
          title: { display: true, text: 'Frekuensi', font: { size: 11 } },
        },
        y: {
          ticks: {
            font: { size: 11 },
            autoSkip: false,
          },
          grid: { display: false },
        },
      },
    },
  });
}

// ========================================
// MODAL DETAIL
// ========================================
function getReportImages(report, keys = []) {
  const rawValue = getReportValue(report, keys, "");
  if (!rawValue) return [];
  const urls = String(rawValue).split(/[\n,;]+/).map(u => u.trim()).filter(Boolean);
  return urls.map(normalizeImageUrl);
}

function isInspectionReport(report) {
  return getReportType(report) === "INSPECTION";
}

function renderPhotosIntoContainer(containerId, placeholderText, imageUrls, altText) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = ""; // clear

  if (!imageUrls || imageUrls.length === 0) {
    const placeholder = document.createElement("div");
    placeholder.className = "photo-placeholder";
    placeholder.textContent = placeholderText;
    container.appendChild(placeholder);
    return;
  }

  // Set container layout based on count
  container.style.display = "grid";
  if (imageUrls.length === 1) {
    container.style.gridTemplateColumns = "1fr";
  } else if (imageUrls.length === 2) {
    container.style.gridTemplateColumns = "1fr 1fr";
  } else {
    container.style.gridTemplateColumns = "repeat(auto-fit, minmax(120px, 1fr))";
  }
  container.style.gap = "10px";
  container.style.padding = "10px";
  container.style.width = "100%";
  container.style.boxSizing = "border-box";

  imageUrls.forEach((url, index) => {
    const wrapper = document.createElement("div");
    wrapper.style.position = "relative";
    wrapper.style.aspectRatio = "4 / 3";
    wrapper.style.overflow = "hidden";
    wrapper.style.borderRadius = "12px";
    wrapper.style.background = "#f1f5f9";
    wrapper.style.border = "1px solid #cbd5e1";
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";
    wrapper.style.justifyContent = "center";

    const img = document.createElement("img");
    img.src = url;
    img.alt = `${altText} - ${index + 1}`;
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "cover";
    img.style.cursor = "pointer";

    img.addEventListener("click", () => {
      const overlay = document.getElementById("photoZoomOverlay");
      const zoomImg = document.getElementById("zoomedPhoto");
      if (overlay && zoomImg) {
        zoomImg.src = url;
        overlay.classList.add("active");
      }
    });

    wrapper.appendChild(img);
    container.appendChild(wrapper);
  });
}

function getDashboardLocation(report) {
  const lok = String(getReportValue(report, [
    "lokasi_bahaya",
    "lokasi_inspeksi",
    "lokasi",
    "location"
  ], ""));
  const sub = getReportValue(report, ["sub_lokasi_bahaya", "sub_lokasi_lainnya"], "");
  return sub ? `${lok} — ${sub}` : lok;
}

function getDashboardDescription(report) {
  return String(getReportValue(report, [
    "deskripsi_bahaya",
    "temuan_inspeksi",
    "deskripsi",
    "description"
  ], ""));
}

function getDashboardCategory(report) {
  return getReportValue(report, [
    "jenis_bahaya",
    "jenis_inspeksi",
    "kategori_hazard",
    "kategori"
  ], "-");
}

function normalizeImageUrl(url) {
  if (!url) return "";

  const trimmed = String(url).trim();

  // Format: https://drive.google.com/file/d/FILE_ID/view
  const fileMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) {
    const fileId = fileMatch[1];
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=w2000`;
  }

  // Format: ...?id=FILE_ID
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch) {
    const fileId = idMatch[1];
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=w2000`;
  }

  return trimmed;
}

function parseReportDate(report) {
  const rawValue = getReportValue(report, [
    "timestamp",
    "tanggal_laporan",
    "tgl_laporan",
    "tanggal_laporan_hazard",
    "tanggal_inspeksi",
    "tanggal_kejadian",
    "tgl_observasi",
    "tanggal",
    "date"
  ], "");

  if (!rawValue) return null;

  const value = String(rawValue).trim();
  let parsed = new Date(value);
  if (!isNaN(parsed)) {
    return parsed;
  }

  const parts = value.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (parts) {
    const day = parts[1].padStart(2, "0");
    const month = parts[2].padStart(2, "0");
    const year = parts[3];
    parsed = new Date(`${year}-${month}-${day}`);
    return isNaN(parsed) ? null : parsed;
  }

  return null;
}

function getReportDateString(report) {
  return getReportValue(report, [
    "timestamp",
    "tanggal_laporan",
    "tgl_laporan",
    "tanggal_laporan_hazard",
    "tanggal_inspeksi",
    "tanggal_kejadian",
    "tanggal",
    "date"
  ], "");
}

function escapeCsv(value) {
  return `"${String(value || "").replace(/"/g, '""')}"`;
}

function exportCsv() {
  if (!filteredReports || filteredReports.length === 0) {
    showToast("Tidak ada data untuk diekspor.", "error");
    return;
  }

  const header = [
    "ID",
    "Jenis",
    "Tanggal",
    "Pelapor",
    "Lokasi",
    "Deskripsi Temuan",
    "PIC",
    "Status"
  ];

  const rows = filteredReports.map(report => {
    const status = report.status_perbaikan || "OPEN";
    return [
      escapeCsv(getReportValue(report, ["id", "nomor_hazard", "no_hazard"], "")),
      escapeCsv(getReportTypeLabel(report)),
      escapeCsv(formatDate(getReportDateString(report))),
      escapeCsv(getReportValue(report, ["nama", "pelapor"], "")),
      escapeCsv(getDashboardLocation(report)),
      escapeCsv(getDashboardDescription(report)),
      escapeCsv(getReportValue(report, ["nama_pic", "pic", "penanggung_jawab"], "")),
      escapeCsv(status)
    ].join(",");
  });

  const csvContent = [header.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `one_sap_reports_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast("Data berhasil diekspor ke CSV.");
}

function downloadReportPDF() {
  window.print();
}

function openReportModal(report) {
  const inspection = isInspectionReport(report);
  const status = report.status_perbaikan || "OPEN";
  selectedStatus = status;
  const badgeClass =
    status === "OPEN"
      ? "status-open"
      : status === "PROGRESS"
      ? "status-progress"
      : "status-closed";

  const hazardNumber = getReportValue(report, ["id", "nomor_hazard", "no_hazard"], "-");
  currentReport = report;
  selectedAfterPhotoBase64List = [];
  const beforePhotos = getReportImages(report, ["upload_foto_bahaya", "upload_foto_inspeksi", "upload_foto_bahaya_pic", "foto_temuan", "foto_before", "foto_before_url", "foto_bahaya"]);
  const afterPhotos = getReportImages(report, ["upload_foto_perbaikan_pic", "upload_foto_perbaikan", "foto_perbaikan", "foto_after", "foto_after_url", "after_photo"]);

  document.getElementById("modalStatusBadge").textContent = status;
  document.getElementById("modalStatusBadge").className = `status-badge ${badgeClass}`;
  document.getElementById("modalFieldStatus").textContent = status;
  document.querySelectorAll(".status-button").forEach(button => {
    button.classList.toggle("selected", button.dataset.status === status);
  });
  document.getElementById("modalReportTag").textContent = `Preview Laporan ${getReportTypeLabel(report)}`;
  document.getElementById("modalTitle").textContent = `Detail Laporan ${getReportTypeLabel(report)}`;
  document.getElementById("modalHazardNumber").textContent = `${getReportTypeLabel(report)} #${hazardNumber}`;
  document.getElementById("modalNumberLabel").textContent = inspection ? "Nomor Inspeksi" : "Nomor Hazard";
  document.getElementById("modalCategoryLabel").textContent = inspection ? "Jenis Inspeksi" : "Kategori Hazard";
  document.getElementById("modalRiskLabel").textContent = inspection ? "Shift Inspeksi" : "Tingkat Risiko";
  document.getElementById("modalDescriptionTitle").textContent = inspection ? "Temuan Inspeksi" : "Deskripsi Hazard";
  document.getElementById("modalFieldHazardNumber").textContent = hazardNumber;
  document.getElementById("modalFieldDate").textContent = formatDate(
    getReportValue(report, ["timestamp", "tanggal_laporan", "tgl_laporan", "tanggal_laporan_hazard", "tanggal_inspeksi", "tanggal_kejadian"], "-")
  );
  document.getElementById("modalFieldReporter").textContent =
    getReportValue(report, ["nama", "pelapor"], "-");
  document.getElementById("modalFieldDepartment").textContent =
    getReportValue(report, ["departemen", "department", "bagian"], "-");
  document.getElementById("modalFieldLocation").textContent =
    getDashboardLocation(report) || "-";
  document.getElementById("modalFieldCategory").textContent =
    getDashboardCategory(report);
  document.getElementById("modalFieldRisk").textContent =
    inspection
      ? getReportValue(report, ["shift_inspeksi", "shift_kejadian"], "-")
      : getReportValue(report, ["tingkat_resiko", "tingkat_risiko", "risiko", "risk_level"], "-");
  document.getElementById("modalFieldDescription").textContent =
    getDashboardDescription(report) || "-";
  document.getElementById("modalFieldRecommendation").textContent =
    getReportValue(report, [
      "tindakan_perbaikan_yang_diusulkan_kepada_penanggungjawab_pic",
      "tindakan_perbaikan_yang_langsung_dilakukan",
      "tindakan_usulan_pic",
      "rekomendasi_perbaikan",
      "recommendation",
      "rekomendasi",
      "tindakan_perbaikan",
    ],
    "-");
  document.getElementById("modalFieldStatement").textContent =
    getReportValue(report, ["pernyataan"], "-") === "Ya"
      ? "Pelapor telah menyetujui pernyataan laporan."
      : getReportValue(report, ["pernyataan"], "-");
  document.getElementById("modalFieldPic").textContent =
    getReportValue(report, ["nama_pic", "pic", "penanggung_jawab"], "-");
  document.getElementById("modalFieldDueDate").textContent = formatDate(
    getReportValue(report, ["batas_waktu", "due_date", "tanggal_due", "due_date_laporan", "tgl_jatuh_tempo"], "-")
  );
  document.getElementById("modalFieldStatus").textContent = status;
  document.getElementById("modalInputClosingNote").value =
    getReportValue(report, ["catatan_closing", "closing_note", "catatan", "catatan_closing_pic"], "");
  document.getElementById("modalFieldClosingDate").textContent = formatDate(
    getReportValue(report, ["tanggal_closing", "closing_date", "tgl_closing", "tanggal_selesai", "tgl_selesai"], "-")
  );

  const afterPhotoInput = document.getElementById("modalInputAfterPhoto");
  const reporterSignature = document.getElementById("modalReporterSignature");
  const signatureValue = getReportValue(report, ["tanda_tangan", "signature"], "");

  renderPhotosIntoContainer("modalPhotoBeforeContainer", "Tidak ada foto temuan", beforePhotos, `Foto temuan ${getReportTypeLabel(report)}`);
  renderPhotosIntoContainer("modalPhotoAfterContainer", "Belum ada foto perbaikan", afterPhotos, `Foto perbaikan hazard`);

  if (afterPhotoInput) {
    afterPhotoInput.value = "";
  }
  const _sigSrc = (s) => s.startsWith("data:") ? s : normalizeImageUrl(s);
  if (signatureValue) {
    reporterSignature.src = _sigSrc(signatureValue);
    reporterSignature.classList.remove("hidden");
  } else {
    // Daftar kini tak memuat tanda tangan (hemat payload) — ambil lazy by id.
    reporterSignature.removeAttribute("src");
    reporterSignature.classList.add("hidden");
    fetch(`/api?action=getReport&id=${encodeURIComponent(hazardNumber)}`)
      .then(r => r.json())
      .then(j => {
        const sig = j && j.status === "success" ? getReportValue(j.data, ["tanda_tangan", "signature"], "") : "";
        if (sig) { reporterSignature.src = _sigSrc(sig); reporterSignature.classList.remove("hidden"); }
      })
      .catch(() => {});
  }

  // "Buka halaman detail" link
  const detailLinkEl = document.getElementById('modalDetailLink');
  if (detailLinkEl) detailLinkEl.href = `laporan-detail.html?id=${encodeURIComponent(hazardNumber)}`;

  document.body.classList.add("no-scroll");
  const modal = document.getElementById("reportModal");
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
}

function handleStatusButtonClick(event) {
  const button = event.currentTarget;
  selectedStatus = button.dataset.status || "OPEN";
  document.getElementById("modalFieldStatus").textContent = selectedStatus;
  document.querySelectorAll(".status-button").forEach(btn => {
    btn.classList.toggle("selected", btn === button);
  });
}

function closeReportModal() {
  const modal = document.getElementById("reportModal");
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("no-scroll");

}

async function submitClosingNote() {
  if (!currentReport) return;

  const noteField = document.getElementById("modalInputClosingNote");
  const note = noteField.value.trim();

  const noteRow = document.querySelector(".field-row.field-row-textarea");

  const photoInput = document.getElementById("modalInputAfterPhoto");

  // ========================================
  // VALIDASI KHUSUS JIKA STATUS = CLOSED
  // ========================================
  if (selectedStatus === "CLOSED") {
    // Validasi catatan closing
    if (!note) {
      noteRow?.classList.add("error");
      noteRow?.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });
      noteField.focus();
      showToast(
        "Catatan Closing wajib diisi jika status CLOSED.",
        "error"
      );
      return;
    }

    // Validasi foto perbaikan:
    // wajib jika belum ada foto lama dan user belum memilih foto baru
    const existingAfterPhoto =
      currentReport?.upload_foto_perbaikan_pic ||
      currentReport?.upload_foto_perbaikan ||
      currentReport?.foto_perbaikan ||
      "";

    const hasNewPhoto = selectedAfterPhotoBase64List && selectedAfterPhotoBase64List.length > 0;
    const hasExistingPhoto = !!existingAfterPhoto;

    if (!hasNewPhoto && !hasExistingPhoto) {
      photoInput?.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });

      showToast(
        "Upload Foto Perbaikan wajib diisi jika status CLOSED.",
        "error"
      );

      photoInput?.focus();
      return;
    }
  }

  const submitButton = document.getElementById("btnSubmitClosing");
  const originalText = submitButton.innerHTML;
  submitButton.disabled = true;
  submitButton.innerHTML = "Menyimpan...";

  const closingDate = new Date().toISOString();

  try {
    const updateData = {
      id: currentReport.id,
      inspection_sheet: currentReport.inspection_sheet || "",
      catatan_closing: note,
      tanggal_closing: closingDate,
      status_perbaikan: selectedStatus
    };

    if (selectedAfterPhotoBase64List && selectedAfterPhotoBase64List.length > 0) {
      updateData.upload_foto_perbaikan_pic = JSON.stringify(selectedAfterPhotoBase64List);
    }

    const response = await fetch(BASE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: isInspectionReport(currentReport)
          ? "updateInspectionReport"
          : "updateHazardReport",
        data: updateData
      })
    });

    const text = await response.text();
    let result;

    try {
      result = JSON.parse(text);
    } catch (err) {
      throw new Error("Response bukan JSON valid: " + text);
    }

    if (result.status !== "success") {
      throw new Error(result.message || "Gagal memperbarui catatan closing.");
    }

    currentReport.catatan_closing = note;
    currentReport.tanggal_closing = closingDate;
    currentReport.status_perbaikan = selectedStatus;
    if (result.foto_perbaikan_url) {
      currentReport.upload_foto_perbaikan_pic = result.foto_perbaikan_url;
    }
    document.getElementById("modalFieldClosingDate").textContent = formatDate(closingDate);
    document.getElementById("modalFieldStatus").textContent = selectedStatus;
    document.querySelectorAll(".status-button").forEach(button => {
      button.classList.toggle("selected", button.dataset.status === selectedStatus);
    });
    showToast("Catatan closing berhasil disimpan.");
    renderTable();
} catch (error) {
    console.error("Update closing note error:", error);
    showToast(
      "Terjadi kesalahan: " + error.message,
      "error"
    );
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = originalText;
  }
}

function printReport() {
  window.print();
}

function renderAfterPhotosPreview() {
  const container = document.getElementById("modalPhotoAfterContainer");
  const fileInput = document.getElementById("modalInputAfterPhoto");
  if (!container || !fileInput) return;

  container.innerHTML = "";

  if (selectedAfterPhotoBase64List.length === 0) {
    const placeholder = document.createElement("div");
    placeholder.className = "photo-placeholder";
    placeholder.id = "modalPhotoAfterPlaceholder";
    placeholder.textContent = "Belum ada foto perbaikan";
    container.appendChild(placeholder);
    return;
  }

  container.style.display = "grid";
  const totalItems = selectedAfterPhotoBase64List.length + 1; // +1 for the add button card
  if (totalItems === 1) {
    container.style.gridTemplateColumns = "1fr";
  } else if (totalItems === 2) {
    container.style.gridTemplateColumns = "1fr 1fr";
  } else {
    container.style.gridTemplateColumns = "repeat(auto-fit, minmax(120px, 1fr))";
  }
  container.style.gap = "10px";
  container.style.padding = "10px";

  selectedAfterPhotoBase64List.forEach((base64, index) => {
    const wrapper = document.createElement("div");
    wrapper.style.position = "relative";
    wrapper.style.aspectRatio = "4 / 3";
    wrapper.style.overflow = "hidden";
    wrapper.style.borderRadius = "12px";
    wrapper.style.background = "#f1f5f9";
    wrapper.style.border = "1px solid #cbd5e1";
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";
    wrapper.style.justifyContent = "center";

    const img = document.createElement("img");
    img.src = base64;
    img.alt = `Foto perbaikan dipilih - ${index + 1}`;
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "cover";
    img.style.cursor = "pointer";

    img.addEventListener("click", () => {
      const overlay = document.getElementById("photoZoomOverlay");
      const zoomImg = document.getElementById("zoomedPhoto");
      if (overlay && zoomImg) {
        zoomImg.src = base64;
        overlay.classList.add("active");
      }
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
    deleteBtn.style.position = "absolute";
    deleteBtn.style.top = "6px";
    deleteBtn.style.right = "6px";
    deleteBtn.style.width = "28px";
    deleteBtn.style.height = "28px";
    deleteBtn.style.borderRadius = "50%";
    deleteBtn.style.background = "rgba(239, 68, 68, 0.9)";
    deleteBtn.style.color = "#ffffff";
    deleteBtn.style.border = "none";
    deleteBtn.style.cursor = "pointer";
    deleteBtn.style.display = "flex";
    deleteBtn.style.alignItems = "center";
    deleteBtn.style.justifyContent = "center";
    deleteBtn.style.fontSize = "12px";
    deleteBtn.style.zIndex = "10";
    deleteBtn.style.boxShadow = "0 2px 4px rgba(0,0,0,0.2)";
    deleteBtn.title = "Hapus foto";

    deleteBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectedAfterPhotoBase64List.splice(index, 1);
      renderAfterPhotosPreview();
    });

    wrapper.appendChild(img);
    wrapper.appendChild(deleteBtn);
    container.appendChild(wrapper);
  });

  const addCard = document.createElement("div");
  addCard.style.position = "relative";
  addCard.style.aspectRatio = "4 / 3";
  addCard.style.overflow = "hidden";
  addCard.style.borderRadius = "12px";
  addCard.style.background = "linear-gradient(135deg, rgba(37, 99, 235, 0.08) 0%, rgba(37, 99, 235, 0.03) 100%)";
  addCard.style.border = "2px dashed rgba(37, 99, 235, 0.4)";
  addCard.style.display = "flex";
  addCard.style.flexDirection = "column";
  addCard.style.alignItems = "center";
  addCard.style.justifyContent = "center";
  addCard.style.cursor = "pointer";
  addCard.style.color = "#2563eb";
  addCard.style.transition = "all 0.2s ease";

  addCard.addEventListener("mouseenter", () => {
    addCard.style.background = "linear-gradient(135deg, rgba(37, 99, 235, 0.12) 0%, rgba(37, 99, 235, 0.06) 100%)";
    addCard.style.borderColor = "#2563eb";
  });
  addCard.addEventListener("mouseleave", () => {
    addCard.style.background = "linear-gradient(135deg, rgba(37, 99, 235, 0.08) 0%, rgba(37, 99, 235, 0.03) 100%)";
    addCard.style.borderColor = "rgba(37, 99, 235, 0.4)";
  });

  addCard.addEventListener("click", () => {
    fileInput.click();
  });

  const plusIcon = document.createElement("i");
  plusIcon.className = "fa-solid fa-plus";
  plusIcon.style.fontSize = "20px";
  plusIcon.style.marginBottom = "4px";

  const addText = document.createElement("span");
  addText.textContent = "Tambah Foto";
  addText.style.fontSize = "11px";
  addText.style.fontWeight = "600";

  addCard.appendChild(plusIcon);
  addCard.appendChild(addText);
  container.appendChild(addCard);
}

function compressImage(base64Str, maxWidth = 800, maxHeight = 800, quality = 0.7) {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      const compressedBase64 = canvas.toDataURL("image/jpeg", quality);
      resolve(compressedBase64);
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
}

function handleAfterPhotoChange(event) {
  const files = Array.from(event.target.files || []);
  if (files.length === 0) return;

  const invalidFile = files.find(file => !file.type.startsWith("image/"));
  if (invalidFile) {
    showToast("Semua file harus berupa gambar.", "error");
    event.target.value = "";
    return;
  }

  const base64Promises = files.map(file => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = function(e) {
        resolve(e.target.result);
      };
      reader.readAsDataURL(file);
    });
  });

  Promise.all(base64Promises).then(async base64Array => {
    const compressedPromises = base64Array.map(base64 => compressImage(base64));
    const compressedArray = await Promise.all(compressedPromises);

    selectedAfterPhotoBase64List = selectedAfterPhotoBase64List.concat(compressedArray);
    renderAfterPhotosPreview();
    event.target.value = "";
  });
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function toggleZoomPhoto(event) {
  const image = event.currentTarget;
  if (!image || !image.src) return;
  image.classList.toggle("zoomed");
}

// ========================================
// FORMAT DATE
// ========================================
function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (isNaN(date)) return value;

  return date.toLocaleDateString("id-ID");
}
function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.className = `toast ${type}`;

  // Trigger animation
  requestAnimationFrame(() => {
    toast.classList.add("show");
  });

  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 3000);
}

// ========================================
// LEADERBOARD
// ========================================
function renderLeaderboard(reportsList, mode) {
  const el = document.getElementById("leaderboardList");
  if (!el) return;

  // SBO mode: gunakan _sboReports, field nama_observer
  const isSbo = (mode === 'sbo') || (_activeTab === 'sbo');
  const list = isSbo ? visibleSbo() : reportsList;

  // Update judul leaderboard
  const lbTitle = document.getElementById('leaderboardTitle');
  if (lbTitle) {
    if (isSbo) lbTitle.innerHTML = '<i class="fa-solid fa-trophy" style="color:#F2A900"></i> Top Observer (SBO)';
    else if (_activeTab === 'ins') lbTitle.innerHTML = '<i class="fa-solid fa-trophy" style="color:#F2A900"></i> Top Pemeriksa (Inspeksi)';
    else lbTitle.innerHTML = '<i class="fa-solid fa-trophy" style="color:#F2A900"></i> Top Pelapor';
  }

  const counts = {};
  const depts  = {};
  list.forEach(r => {
    const name = isSbo
      ? (r.nama_observer || r.nama || "").trim()
      : (r.nama || r.pelapor || "").trim();
    if (!name) return;
    counts[name] = (counts[name] || 0) + 1;
    if (!depts[name]) {
      depts[name] = isSbo
        ? (r.departemen_observer || r.departemen || "")
        : (r.departemen || r.department || "");
    }
  });

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!sorted.length) { el.innerHTML = '<p style="color:#94a3b8;font-size:.82rem;padding:12px 0">Belum ada data</p>'; return; }

  const max = sorted[0][1];
  el.innerHTML = sorted.map(([name, count], i) => {
    const initials = name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
    const dept     = esc(depts[name] || "");
    const pct      = Math.round((count / max) * 100);
    const rankCls  = i < 3 ? `rank-${i + 1}` : "";
    return `<div class="leader-item">
      <div class="leader-rank ${rankCls}">${i + 1}</div>
      <div class="leader-avatar">${esc(initials)}</div>
      <div class="leader-info">
        <div class="leader-name">${esc(name)}</div>
        ${dept ? `<div class="leader-dept">${dept}</div>` : ""}
      </div>
      <div class="leader-bar-wrap"><div class="leader-bar" style="width:${pct}%"></div></div>
      <div class="leader-count">${count}</div>
    </div>`;
  }).join("");
}

// ========================================
// DEPT BREAKDOWN
// ========================================
function renderDeptBreakdown(reportsList, mode) {
  const el = document.getElementById("deptBreakdown");
  if (!el) return;

  const isSbo = (mode === 'sbo') || (_activeTab === 'sbo');
  const list = isSbo ? visibleSbo() : reportsList;

  const counts = {};
  list.forEach(r => {
    const dept = isSbo
      ? ((r.departemen_observee || r.departemen || "Lainnya").trim() || "Lainnya")
      : ((r.departemen || r.department || "Lainnya").trim() || "Lainnya");
    counts[dept] = (counts[dept] || 0) + 1;
  });

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (!sorted.length) { el.innerHTML = '<p style="color:#94a3b8;font-size:.82rem;padding:12px 0">Belum ada data</p>'; return; }

  const max = sorted[0][1];
  el.innerHTML = sorted.map(([dept, count]) => {
    const pct = Math.round((count / max) * 100);
    return `<div class="dept-row">
      <div class="dept-name" title="${esc(dept)}">${esc(dept)}</div>
      <div class="dept-bar-wrap"><div class="dept-bar" style="width:${pct}%"></div></div>
      <div class="dept-count">${count}</div>
    </div>`;
  }).join("");
}

// ========================================
// ANALYTICS KPI (admin-only)
// ========================================

// TODO: Confirm actual date formats from a live data sample before relying on this.
// Sheet dates may be DD/MM/YYYY, ISO strings, or Excel serial numbers.
function parseSheetDate(value) {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;

  // ISO / native parse (works for most standard formats)
  let d = new Date(s);
  if (!isNaN(d)) return d;

  // DD/MM/YYYY or D/M/YYYY (common Indonesian format)
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    d = new Date(`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`);
    if (!isNaN(d)) return d;
  }

  return null;
}

function initAnalyticsSection() {
  const role = String((typeof getCurrentUser === 'function' ? getCurrentUser() : null)?.role || '').toUpperCase();
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return;

  const section = document.getElementById('analyticsSection');
  if (!section) return;
  // Tandai sebagai "admin-visible" — switchTab() yang mengatur display berdasarkan tab aktif
  section.dataset.adminVisible = '1';
  // Hanya tampil saat di tab HR (bukan General)
  if (_activeTab === 'hr') section.style.display = '';

  document.getElementById('akpiOverdueCard')?.addEventListener('click', () => {
    overdueOnlyFilter = !overdueOnlyFilter;
    document.getElementById('akpiOverdueCard').classList.toggle('akpi-overdue-card--active', overdueOnlyFilter);
    renderTable();
    document.querySelector('.table-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Kartu KPI bisa diketuk → filter tabel; ketuk lagi = lepas filter.
  ['kpiOpen', 'kpiProgress', 'kpiClosed', 'kpiOverdue', 'kpiKondisi', 'kpiTindakan'].forEach(valId => {
    const card = document.getElementById(valId)?.closest('.kpi-card');
    if (!card) return;
    card.classList.add('kpi-card--clickable');
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.title = 'Ketuk untuk filter tabel';
    const apply = () => {
      _setActiveKpi(_activeKpi === valId ? null : valId);
      renderTable();
      document.querySelector('.table-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    card.addEventListener('click', apply);
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply(); } });
  });
  // Ubah filter status manual → lepas sorotan kartu KPI agar tak membingungkan.
  document.getElementById('statusFilter')?.addEventListener('change', () => _setActiveKpi(null));

  document.getElementById('drilldownClose')?.addEventListener('click', closeDrilldown);
}

function _setPeriodChip(range) {
  document.querySelectorAll('#periodChips .range-chip').forEach(b =>
    b.classList.toggle('range-chip--active', b.dataset.range === range));
}

// Jendela analitik dari #dateRange; start null = semua data.
function _analyticsWindow() {
  const { start, end } = _dashDateRange();
  if (!start) return { start: null, end: null };
  const s = new Date(start); s.setHours(0, 0, 0, 0);
  const e = end ? new Date(end) : new Date(); e.setHours(23, 59, 59, 999);
  return { start: s, end: e };
}

function updateAnalyticsKpi(allReports) {
  const role = String((typeof getCurrentUser === 'function' ? getCurrentUser() : null)?.role || '').toUpperCase();
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return;

  const visible = getVisibleReports(allReports) || [];

  // Periode = rentang tanggal dashboard (#dateRange). Kosong = semua data, tanpa pembanding.
  const { start: rangeStart, end: rangeEnd } = _analyticsWindow();
  const dateKeys = ['timestamp','tanggal_laporan','tanggal_inspeksi','tanggal_kejadian','tanggal','date'];
  const inRange = visible.filter(r => {
    if (!rangeStart) return true;
    const d = parseSheetDate(getReportValue(r, dateKeys, ''));
    return d && d >= rangeStart && d <= rangeEnd;
  });
  // Pembanding: periode sepanjang yang sama tepat sebelum rangeStart.
  const prevStart = rangeStart ? new Date(rangeStart.getTime() - (rangeEnd - rangeStart) - 1) : null;
  const inPrev = !rangeStart ? [] : visible.filter(r => {
    const d = parseSheetDate(getReportValue(r, dateKeys, ''));
    return d && d >= prevStart && d < rangeStart;
  });

  // 1. Total Laporan
  const total = inRange.length;
  const el1 = document.getElementById('akpiTotal');
  if (el1) el1.textContent = total.toLocaleString('id-ID');

  const deltaEl = document.getElementById('akpiTotalDelta');
  if (deltaEl) {
    if (inPrev.length > 0) {
      const pct = Math.round(((total - inPrev.length) / inPrev.length) * 100);
      deltaEl.textContent = (pct >= 0 ? '+' : '') + pct + '% vs periode sebelumnya';
      deltaEl.className = 'akpi-delta ' + (pct >= 0 ? 'akpi-delta--up' : 'akpi-delta--down');
    } else {
      deltaEl.textContent = '';
    }
  }

  // 2. % Closing Tepat Waktu
  const closed = inRange.filter(r => r.status_perbaikan === 'CLOSED');
  const ontimeEl = document.getElementById('akpiOntime');
  const ontimeTag = document.getElementById('akpiOntimeTag');
  if (closed.length > 0) {
    const ontime = closed.filter(r => {
      const closing = parseSheetDate(getReportValue(r, ['tanggal_closing','closing_date','tgl_closing','tanggal_selesai'], ''));
      const due     = parseSheetDate(getReportValue(r, ['batas_waktu','due_date','tanggal_due'], ''));
      return closing && due && closing <= due;
    });
    const pct = Math.round((ontime.length / closed.length) * 100);
    if (ontimeEl) {
      ontimeEl.textContent = pct + '%';
      ontimeEl.style.color = pct >= 90 ? 'var(--color-status-closed)'
                           : pct >= 70 ? 'var(--color-accent)'
                           : 'var(--color-status-overdue)';
    }
    if (ontimeTag) {
      ontimeTag.textContent = pct >= 90 ? 'High Perf' : pct >= 70 ? 'Cukup' : 'Perlu Perhatian';
      ontimeTag.className = 'akpi-tag ' + (pct >= 90 ? 'akpi-tag--green' : pct >= 70 ? 'akpi-tag--sun' : 'akpi-tag--red');
    }
  } else {
    if (ontimeEl) { ontimeEl.textContent = '—'; ontimeEl.style.color = ''; }
    if (ontimeTag) { ontimeTag.textContent = 'Tidak ada data'; ontimeTag.className = 'akpi-tag'; }
  }

  // 3. Rata-rata hari closing
  const avgEl = document.getElementById('akpiAvgDays');
  if (avgEl) {
    let totalDays = 0, count = 0;
    closed.forEach(r => {
      const open  = parseSheetDate(getReportValue(r, dateKeys, ''));
      const close = parseSheetDate(getReportValue(r, ['tanggal_closing','closing_date','tgl_closing','tanggal_selesai'], ''));
      if (!open || !close || close <= open) return;
      totalDays += (close - open) / 86400000;
      count++;
    });
    avgEl.textContent = count > 0 ? (totalDays / count).toFixed(1) : '—';
  }

  // 4. Overdue (all visible, not range-gated — you always want total open overdue)
  const overdueEl = document.getElementById('akpiOverdueCount');
  if (overdueEl) overdueEl.textContent = visible.filter(isOverdue).length;

  renderParetoChart(allReports);
  renderRiskTrend(allReports);
  renderAging(allReports);
  renderTopLokasi();
  renderHotspot();
}

// ========================================
// PARETO CHART + DRILL-DOWN (Fase 3)
// ========================================
function renderParetoChart(allReports) {
  const role = String((typeof getCurrentUser === 'function' ? getCurrentUser() : null)?.role || '').toUpperCase();
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return;

  const ctx = document.getElementById('chartPareto')?.getContext('2d');
  if (!ctx) return;

  const visible = getVisibleReports(allReports) || [];
  const { start: rangeStart, end: rangeEnd } = _analyticsWindow();

  const dateKeys = ['timestamp','tanggal_laporan','tanggal_inspeksi','tanggal_kejadian','tanggal','date'];
  paretoInRange = visible.filter(r => {
    if (!rangeStart) return true;
    const d = parseSheetDate(getReportValue(r, dateKeys, ''));
    return d && d >= rangeStart && d <= rangeEnd;
  });

  // Count by ketidaksesuaian_bahaya (hazard-only field)
  const counts = {};
  paretoInRange.forEach(r => {
    const val = String(r.ketidaksesuaian_bahaya || '').trim();
    if (!val) return;
    counts[val] = (counts[val] || 0) + 1;
  });

  paretoData = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count }));

  const card = document.getElementById('paretoCard');
  if (!paretoData.length) {
    if (card) card.style.display = 'none';
    return;
  }
  if (card) card.style.display = '';

  selectedParetoIndex = -1;
  closeDrilldown();

  const total = paretoData.reduce((s, d) => s + d.count, 0);
  let running = 0;
  const cumulative = paretoData.map(d => { running += d.count; return Math.round((running / total) * 100); });

  if (paretoChartInstance) paretoChartInstance.destroy();

  paretoChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: paretoData.map(d => d.label),
      datasets: [
        {
          type: 'bar',
          label: 'Jumlah',
          data: paretoData.map(d => d.count),
          backgroundColor: paretoData.map(() => '#003087'),
          borderWidth: 0,
          borderRadius: 4,
          yAxisID: 'y',
          order: 2
        },
        {
          type: 'line',
          label: 'Kumulatif %',
          data: cumulative,
          borderColor: '#F2A900',
          backgroundColor: 'transparent',
          borderWidth: 2.5,
          pointRadius: 3,
          pointBackgroundColor: '#F2A900',
          tension: 0.3,
          yAxisID: 'y2',
          order: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (_evt, elements) => {
        if (!elements.length) return;
        openDrilldown(elements[0].index);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ctx.datasetIndex === 1
              ? ` Kumulatif: ${ctx.raw}%`
              : ` Jumlah: ${ctx.raw}`
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#475569', font: { size: 11, weight: '600', family: 'Inter,sans-serif' }, maxRotation: 30 }
        },
        y: {
          beginAtZero: true,
          grid: { color: '#f1f5f9' },
          ticks: { precision: 0, color: '#64748b', font: { size: 11 } }
        },
        y2: {
          position: 'right',
          min: 0, max: 100,
          grid: { display: false },
          ticks: { color: '#F2A900', font: { size: 11 }, callback: v => v + '%' }
        }
      }
    }
  });
}

function openDrilldown(idx) {
  const item = paretoData[idx];
  if (!item) return;

  selectedParetoIndex = idx;

  // Highlight selected bar, fade others
  if (paretoChartInstance) {
    paretoChartInstance.data.datasets[0].backgroundColor = paretoData.map((_, i) =>
      i === idx ? '#F2A900' : 'rgba(0,48,135,0.35)'
    );
    paretoChartInstance.update('none');
  }

  // Count sub_ketidaksesuaian for selected category
  const subCounts = {};
  paretoInRange.forEach(r => {
    if (String(r.ketidaksesuaian_bahaya || '').trim() !== item.label) return;
    const sub = String(r.sub_ketidaksesuaian || '').trim();
    if (!sub) return;
    subCounts[sub] = (subCounts[sub] || 0) + 1;
  });

  const subs = Object.entries(subCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const catTotal = subs.reduce((s, [, c]) => s + c, 0);

  const breadcrumb = document.getElementById('drilldownBreadcrumb');
  if (breadcrumb) breadcrumb.textContent = `Semua Ketidaksesuaian / ${item.label}`;

  const barsEl = document.getElementById('drilldownBars');
  if (barsEl) {
    if (!subs.length) {
      barsEl.innerHTML = '<p class="drilldown-empty">Tidak ada data sub ketidaksesuaian.</p>';
    } else {
      barsEl.innerHTML = subs.map(([sub, count]) => {
        const pct = catTotal > 0 ? Math.round((count / catTotal) * 100) : 0;
        return `<div class="drilldown-row">
          <div class="drilldown-row-label" title="${esc(sub)}">${esc(sub)}</div>
          <div class="drilldown-row-bar-wrap"><div class="drilldown-row-bar" style="width:${pct}%"></div></div>
          <div class="drilldown-row-count">${count}</div>
          <span class="drilldown-row-pct">${pct}%</span>
        </div>`;
      }).join('');
    }
  }

  document.getElementById('paretoDrilldown').style.display = '';
}

function closeDrilldown() {
  const panel = document.getElementById('paretoDrilldown');
  if (panel) panel.style.display = 'none';

  if (paretoChartInstance && selectedParetoIndex !== -1) {
    selectedParetoIndex = -1;
    paretoChartInstance.data.datasets[0].backgroundColor = paretoData.map(() => '#003087');
    paretoChartInstance.update('none');
  }
}

// ========================================
// TREN TINGKAT RISIKO (Fase 4)
// ========================================
function renderRiskTrend(allReports) {
  const role = String((typeof getCurrentUser === 'function' ? getCurrentUser() : null)?.role || '').toUpperCase();
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return;

  const ctx = document.getElementById('chartRiskTrend')?.getContext('2d');
  if (!ctx) return;

  const visible = getVisibleReports(allReports) || [];
  const now = new Date();

  // Fixed 6 months per spec
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    return { label: d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }), year: d.getFullYear(), month: d.getMonth() };
  });

  const dateKeys = ['timestamp','tanggal_laporan','tanggal_inspeksi','tanggal_kejadian','tanggal','date'];

  function normalizeRisk(r) {
    const val = String(getReportValue(r, ['tingkat_resiko','tingkat_risiko','risiko','risk_level'], '')).toLowerCase();
    if (val.includes('rendah') || val.includes('low'))   return 'Rendah';
    if (val.includes('sedang') || val.includes('med'))   return 'Sedang';
    if (val.includes('tinggi') || val.includes('high'))  return 'Tinggi';
    if (val.includes('ekstrem'))                         return 'Ekstrem';
    return null;
  }

  const byMonth = level => months.map(m =>
    visible.filter(r => {
      const d = parseSheetDate(getReportValue(r, dateKeys, ''));
      return d && d.getFullYear() === m.year && d.getMonth() === m.month && normalizeRisk(r) === level;
    }).length
  );

  if (riskTrendChartInstance) riskTrendChartInstance.destroy();

  riskTrendChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: months.map(m => m.label),
      datasets: [
        { label: 'Rendah', data: byMonth('Rendah'), backgroundColor: '#16A34A', borderRadius: 3 },
        { label: 'Sedang', data: byMonth('Sedang'), backgroundColor: '#F2A900', borderRadius: 3 },
        { label: 'Tinggi', data: byMonth('Tinggi'), backgroundColor: '#DC2626', borderRadius: 3 },
        { label: 'Ekstrem', data: byMonth('Ekstrem'), backgroundColor: '#7F1D1D', borderRadius: 3 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { color: '#475569', font: { size: 11 } } },
        y: { stacked: true, beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { precision: 0, color: '#64748b', font: { size: 11 } } }
      }
    }
  });
}

// ========================================
// AGING LAPORAN OPEN (Fase 4)
// ========================================
function renderAging(allReports) {
  const role = String((typeof getCurrentUser === 'function' ? getCurrentUser() : null)?.role || '').toUpperCase();
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return;

  const visible = getVisibleReports(allReports) || [];
  const openReports = visible.filter(r => (r.status_perbaikan || 'OPEN') !== 'CLOSED');
  const now = Date.now();
  const dateKeys = ['timestamp','tanggal_laporan','tanggal_inspeksi','tanggal_kejadian','tanggal','date'];

  let c0_7 = 0, c8_14 = 0, cOver14 = 0;
  openReports.forEach(r => {
    const d = parseSheetDate(getReportValue(r, dateKeys, ''));
    if (!d) return;
    const age = Math.floor((now - d) / 86400000);
    if (age <= 7)       c0_7++;
    else if (age <= 14) c8_14++;
    else                cOver14++;
  });

  const set = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
  set('agingCount0_7', c0_7);
  set('agingCount8_14', c8_14);
  set('agingCountOver14', cOver14);
}

// ========================================
// TOP 5 LOKASI BAHAYA (Fase 4)
// ========================================
function renderTopLokasi() {
  const el = document.getElementById('topLokasiList');
  if (!el) return;

  const counts = {};
  paretoInRange.forEach(r => {
    const loc = getDashboardLocation(r).trim();
    if (!loc) return;
    counts[loc] = (counts[loc] || 0) + 1;
  });

  const top5 = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!top5.length) { el.innerHTML = '<p class="top-lokasi-empty">Tidak ada data</p>'; return; }

  const max = top5[0][1];
  el.innerHTML = top5.map(([loc, count], i) => {
    const pct = Math.round((count / max) * 100);
    const color = i === 0 ? 'var(--color-accent)' : 'var(--color-primary)';
    return `<div class="top-lokasi-row">
      <div class="top-lokasi-label" title="${esc(loc)}">${esc(loc)}</div>
      <div class="top-lokasi-bar-wrap"><div class="top-lokasi-bar" style="width:${pct}%;background:${color}"></div></div>
      <div class="top-lokasi-count">${count}</div>
    </div>`;
  }).join('');
}

// ========================================
// HOTSPOT MATRIKS (Fase 4)
// ========================================
function renderHotspot() {
  const tbody = document.getElementById('hotspotTableBody');
  if (!tbody) return;

  const counts = {};
  paretoInRange.forEach(r => {
    const sub = String(r.sub_ketidaksesuaian || '').trim();
    const loc = getDashboardLocation(r).trim();
    if (!sub || !loc) return;
    const key = sub + '\x00' + loc;
    counts[key] = (counts[key] || 0) + 1;
  });

  const top5 = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!top5.length) { tbody.innerHTML = '<tr><td colspan="3" class="hotspot-empty">Tidak ada data</td></tr>'; return; }

  tbody.innerHTML = top5.map(([key, count]) => {
    const sep = key.indexOf('\x00');
    const sub = key.slice(0, sep);
    const loc = key.slice(sep + 1);
    return `<tr>
      <td class="hotspot-td-sub">${esc(sub)}</td>
      <td class="hotspot-td-loc">${esc(loc)}</td>
      <td><span class="hotspot-badge">${count}</span></td>
    </tr>`;
  }).join('');
}
