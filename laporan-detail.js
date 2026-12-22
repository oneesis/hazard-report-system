let detailReport = null;
let detailStatus = 'OPEN';
let detailAfterPhotos = [];

function getDetailUser() { return getCurrentUser(); }

function isPelapor(r) {
  const u = getDetailUser();
  if (!u) return false;
  const nik = String(getReportValue(r, ['nik'], '') || '').trim();
  return nik && nik === String(u.nik || '').trim();
}

function isPic(r) {
  const u = getDetailUser();
  if (!u) return false;
  const nikPic = String(getReportValue(r, ['nik_pic'], '') || '').trim();
  if (nikPic && nikPic === String(u.nik || '').trim()) return true;
  const waPic = String(getReportValue(r, ['no_whatsapp_pic'], '') || '').replace(/\D/g, '');
  const uWa   = String(u.no_whatsapp || '').replace(/\D/g, '');
  if (waPic && uWa && waPic === uWa) return true;
  const namaPic = String(getReportValue(r, ['nama_pic'], '') || '').trim().toLowerCase();
  const uNama   = String(u.nama || '').trim().toLowerCase();
  return !!(namaPic && uNama && namaPic === uNama);
}

function renderWaBadge(r, isInspection) {
  const badge = document.getElementById('dfWaBadge');
  const btn   = document.getElementById('dfWaResendBtn');
  if (!badge) return;
  const raw = (r['WA_PIC_STATUS'] || r['wa_pic_status'] || '').trim().toUpperCase();
  const map = {
    'TERKIRIM':    { label: '✓ Terkirim', cls: 'terkirim' },
    'GAGAL':       { label: '✗ Gagal',    cls: 'gagal' },
  };
  const info = map[raw] || { label: '-', cls: 'tidak-ada' };
  badge.textContent = info.label;
  badge.className   = `detail-wa-badge ${info.cls}`;
  // Tombol pengingat (email + PWA) untuk admin, selama laporan belum ditutup.
  const role = String(getDetailUser()?.role || '').toUpperCase().replace(/\s+/g, '_');
  const tutup = String(r.status_perbaikan || '').toUpperCase() === 'CLOSED';
  if (btn) btn.style.display = (['ADMIN', 'SUPER_ADMIN'].includes(role) && !tutup) ? '' : 'none';
}

// Cuaca hari kejadian (Open-Meteo harian, deteksi dini 2026-10-15) — opsional, gagal = tidak tampil.
async function tampilCuaca(r) {
  const row = document.getElementById('dfRiskRow');
  const tgl = String(r.tanggal_kejadian || r.tanggal_inspeksi || '').slice(0, 10);
  if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) return;
  try {
    const j = await fetch('/api?action=cuacaTanggal&tanggal=' + tgl).then((x) => x.json());
    const c = j.data;
    if (!c) return;
    row.parentElement.querySelector('.cuaca-hari')?.remove();
    const el = document.createElement('div');
    el.className = 'detail-field-row cuaca-hari';
    el.innerHTML = `<span>Cuaca hari itu</span><strong><i class="fa-solid ${escapeHTML(c.ikon)}"></i> ${escapeHTML(c.kategori || '')}${c.hujan_mm >= 0.1 ? ` ${(+c.hujan_mm).toFixed(1)} mm (${Math.round(c.jam_hujan)} jam)` : ''} · angin ${Math.round(c.angin_maks)} km/j</strong>`;
    row.insertAdjacentElement('afterend', el);
  } catch {}
}

// Koreksi risiko 5×5 oleh SHE (Super Admin, 2026-10-14) — batas waktu tidak diubah.
function pasangKoreksiRisiko(r, isInspection) {
  const row = document.getElementById('dfRiskRow');
  row?.parentElement.querySelector('.koreksi-risiko')?.remove();
  const role = String(getDetailUser()?.role || '').toUpperCase().replace(/\s+/g, '_');
  if (!row || isInspection || role !== 'SUPER_ADMIN' || !r.kode_temuan) return;
  const N = ['', 'Tidak Signifikan', 'Minor', 'Sedang', 'Mayor', 'Bencana'];
  const K = ['', 'Jarang', 'Kecil kemungkinan', 'Mungkin', 'Sangat mungkin', 'Hampir pasti'];
  const opsi = (L, v) => [1, 2, 3, 4, 5].map((i) => `<option value="${i}"${i === Number(v) ? ' selected' : ''}>${i} ${L[i]}</option>`).join('');
  const box = document.createElement('div');
  box.className = 'koreksi-risiko';
  box.style.cssText = 'margin:6px 0 10px;font-size:.82rem';
  const info = r.koreksi_risiko ? `<div style="color:#64748b;margin-bottom:4px">Dikoreksi ${escapeHTML(r.koreksi_risiko.oleh || '')} (sebelumnya ${escapeHTML(r.koreksi_risiko.sebelum?.tingkat || '-')})</div>` : '';
  box.innerHTML = `${info}<button type="button" class="btn-secondary" style="padding:5px 10px;font-size:.78rem"><i class="fa-solid fa-sliders"></i> Koreksi risiko</button>
    <div class="kr-form" style="display:none;flex-wrap:wrap;gap:6px;margin-top:6px;align-items:center">
      <select data-f="p" title="Keparahan">${opsi(N, r.keparahan)}</select>
      <select data-f="k" title="Kemungkinan">${opsi(K, r.kemungkinan)}</select>
      <input data-f="alasan" placeholder="Alasan koreksi" maxlength="300" style="flex:1 1 180px;padding:6px 8px">
      <button type="button" class="btn-primary" style="padding:6px 12px;font-size:.78rem">Simpan</button>
    </div>`;
  row.insertAdjacentElement('afterend', box);
  const form = box.querySelector('.kr-form');
  box.querySelector('.btn-secondary').addEventListener('click', () => { form.style.display = form.style.display === 'none' ? 'flex' : 'none'; });
  box.querySelector('.btn-primary').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      const res = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'koreksiRisiko',
        data: { id: getReportId(r), keparahan: form.querySelector('[data-f="p"]').value, kemungkinan: form.querySelector('[data-f="k"]').value, alasan: form.querySelector('[data-f="alasan"]').value } }) });
      const j = await res.json();
      if (!res.ok || j.status === 'error') throw new Error(j.message || 'Gagal');
      showToast(j.message);
      setTimeout(() => location.reload(), 900);
    } catch (err) { showToast(err.message, 'error'); e.currentTarget.disabled = false; }
  });
}

async function resendWaPic() {
  const r = detailReport;
  if (!r) return;
  const id   = getReportId(r);
  const isInspection = String(id).startsWith('INSP-');
  const sheet = isInspection
    ? (r['inspection_sheet'] || r['INSPECTION_SHEET'] || r['jenis_inspeksi'] || r['JENIS INSPEKSI'] || '').trim().toUpperCase()
    : 'Hazard_Report';

  const btn = document.getElementById('dfWaResendBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Mengirim...'; }

  try {
    const res = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ingatkanPic', data: { report_id: id, sheet_name: sheet } })
    });
    const result = await res.json();
    if (result.wa_pic_status) {
      r['WA_PIC_STATUS'] = result.wa_pic_status;
      renderWaBadge(r, isInspection);
    }
    const msg = result.message || (result.status === 'success' ? 'Pengingat terkirim.' : 'Gagal mengirim pengingat.');
    showToast(msg, result.status === 'success' ? 'success' : 'error');
  } catch (e) { showToast(e.message, 'error'); }
  finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-bell"></i> Ingatkan PIC'; }
  }
}

async function initDetailPage() {
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id) return showError('Tidak ada ID laporan pada URL.');

  try {
    // Ambil 1 laporan PENUH by id (termasuk tanda tangan) — tak perlu tarik
    // seluruh daftar (yang kini ramping tanpa tanda tangan).
    const res  = await fetch(`/api?action=getReport&id=${encodeURIComponent(id)}`);
    const json = await res.json().catch(() => null);
    const report = json && json.status === 'success' ? json.data : null;
    if (!report) return showError(json?.message || `Laporan "${id}" tidak ditemukan.`);

    detailReport = report;
    renderDetail(report);
    document.getElementById('detailLoading').style.display = 'none';
    document.getElementById('detailMain').style.display = '';

    // Photo zoom setup
    document.getElementById('photoZoomClose')?.addEventListener('click', () => {
      document.getElementById('photoZoomOverlay')?.classList.remove('active');
    });
  } catch (e) {
    if (typeof invalidateReportsCache === 'function') invalidateReportsCache();
    showError('Gagal memuat data: ' + e.message, true);
  }
}

function showError(msg, canRetry = false) {
  document.getElementById('detailLoading').style.display = 'none';
  const errEl = document.getElementById('detailError');
  errEl.style.display = '';
  document.getElementById('detailErrorMsg').textContent = msg;
  const retryBtn = document.getElementById('detailErrorRetry');
  if (retryBtn) retryBtn.style.display = canRetry ? '' : 'none';
}

function renderDetail(r) {
  const isInspection = (r.report_type || 'HAZARD').toString().toUpperCase() === 'INSPECTION';
  const status       = r.status_perbaikan || 'OPEN';
  const id           = getReportId(r);
  detailStatus       = status;

  // Breadcrumb
  document.getElementById('bcType').textContent = isInspection ? 'Inspeksi' : 'Hazard';
  document.getElementById('bcId').textContent   = id;
  document.title = `${id} - ONE-SAP`;

  // Hero
  const heroType = document.getElementById('heroTypeBadge');
  heroType.textContent = isInspection ? 'Inspeksi' : 'Hazard';
  heroType.className   = `report-type-badge ${isInspection ? 'inspection' : 'hazard'}`;

  const STATUS_LABELS = { OPEN: 'Open', PROGRESS: 'In Progress', CLOSED: 'Closed', FOLLOWUP: 'Menunggu Konfirmasi' };
  const heroStatus = document.getElementById('heroStatusBadge');
  heroStatus.textContent = STATUS_LABELS[status] || status;
  heroStatus.className   = `status-badge status-${status.toLowerCase()}`;

  const due = new Date(r.batas_waktu || r.due_date || '');
  if (!isNaN(due) && status !== 'CLOSED' && due < new Date()) {
    document.getElementById('heroOverdueBadge').style.display = '';
  }

  document.getElementById('heroId').textContent = id;
  document.getElementById('heroDate').innerHTML =
    `<i class="fa-regular fa-calendar"></i> ${fmt(getReportValue(r, ['timestamp','tanggal_laporan','tgl_laporan','tanggal_inspeksi'], ''))}`;

  // Info fields
  set('dfId',       id);
  set('dfDate',     fmt(getReportValue(r, ['timestamp','tanggal_laporan','tgl_laporan','tanggal_inspeksi','tanggal_kejadian'], '-')));
  set('dfReporter', getReportValue(r, ['nama','pelapor'], '-'));
  set('dfDept',     getReportValue(r, ['departemen','department','bagian'], '-'));
  set('dfLokasi',   getDashboardLocation(r) || '-');

  document.getElementById('dfCategoryLabel').textContent = isInspection ? 'Jenis Inspeksi' : 'Kategori';
  const INS_LABELS = { INS_CB:'Inspeksi Conveyor Belt', INS_JA:'Inspeksi Jalan Angkut', INS_MD:'Inspeksi Mess dan Dapur', INS_KG:'Inspeksi Kantor & Gudang', INS_SP:'Inspeksi Settling Pond', INS_T:'Inspeksi Tambang', INS_TB:'Inspeksi Tangki BBM', INS_WS:'Inspeksi Workshop' };
  const catVal = getDashboardCategory(r);
  set('dfCategory', (catVal === '-' && isInspection) ? (INS_LABELS[r.inspection_sheet] || r.inspection_sheet || '-') : catVal);

  document.getElementById('dfRiskLabel').textContent = isInspection ? 'Shift' : 'Tingkat Risiko';
  const riskVal = isInspection
    ? getReportValue(r, ['shift_inspeksi','shift_kejadian'], '-')
    : getReportValue(r, ['tingkat_resiko','tingkat_risiko','risiko','risk_level'], '-');
  // Matriks 5×5 (deteksi dini, 2026-10-14): skor, kelas Mayor/Minor, risiko kritis, kode temuan.
  const skor = !isInspection && getReportValue(r, ['skor_risiko'], '');
  set('dfRisk', skor ? `${riskVal} · skor ${skor} (K${r.kemungkinan} × P${r.keparahan}) · ${r.kelas_temuan || ''}${r.risiko_kritis === 'Ya' ? ' · Risiko kritis' : ''}` : riskVal);
  if (!isInspection && r.kode_temuan) set('dfCategory', `${catVal} · ${r.kode_temuan} ${getReportValue(r, ['sub_ketidaksesuaian'], '')}`);
  if (isInspection && r.kode_temuan) set('dfCategory', `${document.getElementById('dfCategory').textContent} · Kode temuan: ${String(r.kode_temuan).replace(/,/g, ', ')}`);
  pasangKoreksiRisiko(r, isInspection);
  tampilCuaca(r);

  // Description & recommendation
  document.getElementById('dfDescTitle').textContent = isInspection ? 'Temuan Inspeksi' : 'Deskripsi Temuan';
  set('dfDesc', getDashboardDescription(r) || '-');
  set('dfReko', getReportValue(r, [
    'tindakan_perbaikan_yang_diusulkan_kepada_penanggungjawab_pic',
    'tindakan_perbaikan_yang_langsung_dilakukan',
    'tindakan_usulan_pic','rekomendasi_perbaikan','recommendation','rekomendasi','tindakan_perbaikan'
  ], '-'));

  // Pernyataan + signature
  const stmt = getReportValue(r, ['pernyataan'], '-');
  set('dfStatement', stmt === 'Ya' ? 'Pelapor telah menyetujui pernyataan laporan.' : stmt);
  const sig = getReportValue(r, ['tanda_tangan','signature'], '');
  if (sig) {
    const sigEl = document.getElementById('dfSignature');
    // base64 lama dipakai apa adanya; URL Drive baru dinormalisasi jadi thumbnail.
    sigEl.src = sig.startsWith('data:') ? sig : normalizeImageUrl(sig);
    sigEl.style.display = '';
  }

  // Tindak lanjut
  set('dfPic',     getReportValue(r, ['nama_pic','pic','penanggung_jawab'], '-'));
  set('dfDueDate', fmt(getReportValue(r, ['batas_waktu','due_date','tanggal_due','tgl_jatuh_tempo'], '-')));

  // WA PIC badge
  renderWaBadge(r, isInspection);

  const statusBadge = document.getElementById('dfStatusBadge');
  statusBadge.textContent = STATUS_LABELS[status] || status;
  statusBadge.className   = `status-badge status-${status.toLowerCase()}`;
  // Ditutup – Tidak Relevan (tutup massal Super Admin): label + alasan
  const tr = String(r.closing_status || '') === 'tidak_relevan' ? (r.tutup_tidak_relevan || {}) : null;
  document.getElementById('dfAlasanTRRow')?.remove();
  if (tr) {
    statusBadge.textContent = 'Ditutup – Tidak Relevan';
    statusBadge.className = 'status-badge status-closed';
    const row = document.createElement('div');
    row.className = 'detail-field-row'; row.id = 'dfAlasanTRRow';
    const at = tr.at ? fmt(tr.at) : '';
    row.innerHTML = `<span>Alasan ditutup</span><strong></strong>`;
    row.querySelector('strong').textContent = `${tr.alasan || '-'}${tr.oleh ? ` (${tr.oleh}${at ? ', ' + at : ''})` : ''}`;
    document.getElementById('dfClosingDateRow')?.after(row);
  }

  if (status === 'CLOSED') {
    const closingDate = getReportValue(r, ['tanggal_closing','closing_date','tgl_closing','tanggal_selesai','tgl_selesai'], '');
    if (closingDate) {
      document.getElementById('dfClosingDateRow').style.display = '';
      set('dfClosingDate', fmt(closingDate));
    }
  }

  // Photos
  renderGallery('galleryBefore', getImages(r, ['upload_foto_bahaya','upload_foto_inspeksi','upload_foto_bahaya_pic','foto_temuan','foto_before','foto_before_url','foto_bahaya']));
  renderGallery('galleryAfter',  getImages(r, ['upload_foto_perbaikan_pic','upload_foto_perbaikan','foto_perbaikan','foto_after','foto_after_url','after_photo']));

  // Workflow panels
  const user         = getCurrentUser();
  const isAdmin      = isAdminOrAbove(user?.role);
  const planStatus   = String(getReportValue(r, ['plan_status', 'PLAN_STATUS'], '') || '').trim().toLowerCase();
  const closingStatus = String(getReportValue(r, ['closing_status', 'CLOSING_STATUS'], '') || '').trim().toLowerCase();
  const rencana      = getReportValue(r, ['rencana_tindakan', 'RENCANA_TINDAKAN'], '') || '';
  const tanggalR     = getReportValue(r, ['tanggal_rencana', 'TANGGAL_RENCANA'], '') || '';
  const rejComment   = getReportValue(r, ['plan_review_comment', 'PLAN_REVIEW_COMMENT'], '') || '';

  // C2 (2026-12-22): pelapor sekaligus PIC (NIK) — tanpa rencana & konfirmasi diri sendiri, langsung closing.
  const myNik   = String(user?.nik || '').trim();
  const sendiri = !!myNik && String(r.nik || '').trim() === myNik && String(r.nik_pic || '').trim() === myNik;

  // Panel A: untuk PIC atau admin, status OPEN, belum ada rencana
  const inPlanningPhase = !sendiri && (isAdmin || isPic(r)) && status === 'OPEN' &&
    planStatus !== 'pending_review' && planStatus !== 'approved';
  const showPlanForm = inPlanningPhase;
  if (showPlanForm) {
    document.getElementById('planForm').style.display = '';
    if (rencana) document.getElementById('planRencana').value = rencana;
    if (tanggalR) document.getElementById('planTanggal').value = tanggalR.substring(0, 10);
    if (planStatus === 'rejected' && rejComment) {
      document.getElementById('planRejectedAlert').style.display = '';
      document.getElementById('planRejectedComment').textContent = rejComment;
    }
  }

  // Panel B: Pelapor review saat plan pending_review
  const showReviewForm = !sendiri && status !== 'CLOSED' && status !== 'FOLLOWUP' &&
    (isAdmin || isPelapor(r)) && planStatus === 'pending_review';
  if (showReviewForm) {
    document.getElementById('reviewForm').style.display = '';
    document.getElementById('reviewRencana').textContent = rencana || '-';
    document.getElementById('reviewTanggal').textContent = tanggalR ? fmt(tanggalR) : '-';
  }

  // Panel C: Closing form — admin/PIC saat plan approved; read-only saat FOLLOWUP/CLOSED
  const showClosingForm = (isAdmin && !inPlanningPhase && status !== 'CLOSED' && status !== 'FOLLOWUP') ||
    (isPic(r) && planStatus === 'approved' && status !== 'CLOSED') ||
    (sendiri && status !== 'CLOSED') ||
    status === 'CLOSED' || status === 'FOLLOWUP';
  if (showClosingForm) {
    document.getElementById('closingForm').style.display = '';
    wireClosingForm(r, status);
  }

  // Panel D: Pelapor konfirmasi closing saat FOLLOWUP
  const showClosingReviewForm = (isAdmin || isPelapor(r)) &&
    status === 'FOLLOWUP' && closingStatus === 'pending_review';
  if (showClosingReviewForm) {
    document.getElementById('closingReviewForm').style.display = '';
    const cNote = getReportValue(r, ['catatan_closing', 'closing_note', 'catatan_closing_pic'], '');
    document.getElementById('closingReviewNote').textContent = cNote || '(tidak ada catatan)';
  }

  // "PIC yang dicantumkan salah" — selama menunggu admin, panel kerja PIC disembunyikan.
  const picDisputed = typeof PicDispute !== "undefined" && (r.pic_dispute?.status === "PENDING");
  if (typeof PicDispute !== "undefined") {
    PicDispute.render(document.getElementById("picDisputeBox"), {
      modul: isInspection ? "INSPECTION" : "HAZARD", report: { ...r, id }, isPic: isPic(r),
      perusahaan: r.perusahaan, tanggal: getReportValue(r, ["timestamp"], ""), batas: r.batas_waktu, status,
      onDone: () => setTimeout(() => window.location.reload(), 900),
    });
  }
  // Perpanjangan batas waktu (A6) — PIC mengajukan, pelapor/admin memutuskan.
  if (typeof Perpanjangan !== "undefined" && !picDisputed) {
    Perpanjangan.render(document.getElementById("perpanjanganBox"), {
      report: { ...r, id }, status, batas: r.batas_waktu, isPic: isPic(r), bolehPutus: isAdmin || isPelapor(r),
      onDone: () => setTimeout(() => window.location.reload(), 900),
    });
  }
  if (picDisputed && !isAdmin) ["planForm", "closingForm"].forEach((x) => { const el = document.getElementById(x); if (el) el.style.display = "none"; });

  renderPrintSheet(r, isInspection, status, planStatus, rencana, tanggalR);

  // Timeline
  renderTimeline(r, status, isInspection, planStatus, closingStatus, rencana, tanggalR, rejComment);
}

// ── Action Plan ──
function fillRekomendasiPelapor() {
  if (!detailReport) return;
  const reko = getReportValue(detailReport, [
    'tindakan_perbaikan_yang_diusulkan_kepada_penanggungjawab_pic',
    'tindakan_usulan_pic','rekomendasi_perbaikan','rekomendasi','tindakan_perbaikan'
  ], '');
  if (reko) document.getElementById('planRencana').value = reko;
  else showToast('Tidak ada rekomendasi dari pelapor.', 'error');
}

async function submitActionPlan() {
  if (!detailReport) return;
  const rencana = document.getElementById('planRencana').value.trim();
  const tanggal = document.getElementById('planTanggal').value;
  if (!rencana) { showToast('Rencana tindakan wajib diisi.', 'error'); return; }

  const btn = document.getElementById('btnSubmitPlan');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengirim...';

  try {
    const isInspection = (detailReport.report_type || '').toUpperCase() === 'INSPECTION';
    const res = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'submitActionPlan', data: {
        id: detailReport.id,
        inspection_sheet: isInspection ? (detailReport.inspection_sheet || '') : '',
        rencana_tindakan: rencana,
        tanggal_rencana: tanggal,
      }})
    });
    const result = await res.json();
    if (result.status !== 'success') throw new Error(result.message);
    showToast('Rencana berhasil dikirim ke pelapor!');
    setTimeout(() => window.location.reload(), 1200);
  } catch(e) {
    showToast('Gagal: ' + e.message, 'error');
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim ke Pelapor';
  }
}

function toggleRejectForm() {
  const show = document.getElementById('reviewComment').style.display === 'none';
  document.getElementById('reviewComment').style.display = show ? '' : 'none';
  document.getElementById('reviewCommentLabel').style.display = show ? '' : 'none';
  document.getElementById('btnSubmitReject').style.display = show ? '' : 'none';
}

async function reviewActionPlan(decision) {
  if (!detailReport) return;
  const comment = document.getElementById('reviewComment').value.trim();
  if (decision === 'rejected' && !comment) {
    showToast('Komentar wajib diisi jika menolak.', 'error');
    return;
  }

  const btn = decision === 'approved'
    ? document.getElementById('btnApprove')
    : document.getElementById('btnSubmitReject');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

  try {
    const isInspection = (detailReport.report_type || '').toUpperCase() === 'INSPECTION';
    const res = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reviewActionPlan', data: {
        id: detailReport.id,
        inspection_sheet: isInspection ? (detailReport.inspection_sheet || '') : '',
        decision,
        comment,
      }})
    });
    const result = await res.json();
    if (result.status !== 'success') throw new Error(result.message);
    showToast(result.message);
    setTimeout(() => window.location.reload(), 1200);
  } catch(e) {
    showToast('Gagal: ' + e.message, 'error');
    btn.disabled = false;
    btn.innerHTML = decision === 'approved'
      ? '<i class="fa-solid fa-check"></i> Setuju'
      : '<i class="fa-solid fa-paper-plane"></i> Konfirmasi Penolakan';
  }
}

function toggleClosingRejectForm() {
  const show = document.getElementById('closingRejectComment').style.display === 'none';
  document.getElementById('closingRejectComment').style.display    = show ? '' : 'none';
  document.getElementById('closingRejectLabel').style.display      = show ? '' : 'none';
  document.getElementById('btnSubmitClosingReject').style.display  = show ? '' : 'none';
}

async function reviewClosing(decision) {
  if (!detailReport) return;
  const comment = document.getElementById('closingRejectComment').value.trim();
  if (decision === 'rejected' && !comment) {
    showToast('Catatan wajib diisi jika menolak closing.', 'error');
    return;
  }

  const btn = decision === 'confirmed'
    ? document.getElementById('btnClosingConfirm')
    : document.getElementById('btnSubmitClosingReject');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

  try {
    const isInspection = (detailReport.report_type || '').toUpperCase() === 'INSPECTION';
    const res = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reviewClosing', data: {
        id: detailReport.id,
        inspection_sheet: isInspection ? (detailReport.inspection_sheet || '') : '',
        decision,
        comment,
      }})
    });
    const result = await res.json();
    if (result.status !== 'success') throw new Error(result.message);
    showToast(result.message);
    setTimeout(() => window.location.reload(), 1200);
  } catch(e) {
    showToast('Gagal: ' + e.message, 'error');
    btn.disabled = false;
    btn.innerHTML = decision === 'confirmed'
      ? '<i class="fa-solid fa-check"></i> Konfirmasi Selesai'
      : '<i class="fa-solid fa-paper-plane"></i> Konfirmasi Penolakan';
  }
}

// ── Closing form wiring ──
function wireClosingForm(r, status) {
  const noteTa = document.getElementById('detailClosingNote');
  noteTa.value = getReportValue(r, ['catatan_closing','closing_note','catatan','catatan_closing_pic'], '');

  const isFollowup = status === 'FOLLOWUP';

  // FOLLOWUP: read-only — hide controls, show pending notice
  document.getElementById('closingPendingNotice').style.display = isFollowup ? '' : 'none';
  document.getElementById('detailStatusButtons').style.display  = isFollowup ? 'none' : '';
  document.getElementById('btnDetailSubmit').style.display      = isFollowup ? 'none' : '';
  document.getElementById('detailAfterPhoto')?.closest('label')?.style && (
    document.getElementById('detailAfterPhoto').closest('label').style.display = isFollowup ? 'none' : ''
  );
  noteTa.readOnly = isFollowup;

  if (isFollowup) return;

  // Status buttons — read-only, hanya indicator visual (status berubah otomatis via workflow)
  document.querySelectorAll('#detailStatusButtons .status-button').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.status === status);
    btn.disabled = true;
    btn.style.cursor = 'default';
  });

  // After photo upload
  document.getElementById('detailAfterPhoto')?.addEventListener('change', handleDetailPhoto);
}

function handleDetailPhoto(e) {
  const files = Array.from(e.target.files || []);
  detailAfterPhotos = [];
  const preview = document.getElementById('afterPhotoPreview');
  preview.innerHTML = '';

  files.forEach(async file => {
    const data = await compressPhotoFile(file);
    if (!data) return;
    detailAfterPhotos.push(data);
    const wrap = document.createElement('div');
    wrap.className = 'detail-gallery-img';
    wrap.innerHTML = `<img src="${data}" alt="preview">`;
    preview.appendChild(wrap);
  });
}

async function submitDetailClosing() {
  if (!detailReport) return;
  const note = document.getElementById('detailClosingNote')?.value.trim() || '';

  // "Submit Closing" = PIC menyatakan perbaikan selesai → ajukan closing (intent
  // CLOSED). Backend mengubahnya jadi FOLLOWUP + pending_review → pelapor
  // verifikasi akhir → auto CLOSED saat di-acc. Catatan + foto after wajib.
  if (!note) {
    showToast('Catatan Closing wajib diisi.', 'error');
    document.getElementById('detailClosingNote')?.focus();
    return;
  }

  const existingAfter = getReportValue(detailReport, ['upload_foto_perbaikan_pic','upload_foto_perbaikan','foto_perbaikan'], '');
  if (!detailAfterPhotos.length && !existingAfter) {
    showToast('Upload Foto Perbaikan (after) wajib untuk mengajukan closing.', 'error');
    return;
  }

  const btn = document.getElementById('btnDetailSubmit');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';

  try {
    const payload = {
      id: detailReport.id,
      inspection_sheet: detailReport.inspection_sheet || '',
      catatan_closing: note,
      tanggal_closing: new Date().toISOString(),
      status_perbaikan: 'CLOSED'
    };
    if (detailAfterPhotos.length) payload.upload_foto_perbaikan_pic = JSON.stringify(detailAfterPhotos);

    const isInspection = (detailReport.report_type || '').toUpperCase() === 'INSPECTION';
    const res  = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: isInspection ? 'updateInspectionReport' : 'updateHazardReport', data: payload })
    });

    const result = await res.json();
    if (result.status !== 'success') throw new Error(result.message || 'Gagal menyimpan.');

    detailReport.status_perbaikan  = detailStatus;
    detailReport.catatan_closing   = note;
    detailReport.tanggal_closing   = payload.tanggal_closing;

    showToast(result.closed ? 'Laporan ditutup.' : 'Closing terkirim, menunggu konfirmasi pelapor.');
    setTimeout(() => window.location.reload(), 1200);

  } catch (e) {
    showToast('Gagal: ' + e.message, 'error');
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Closing';
  }
}

// ── Timeline ──
function renderTimeline(r, status, isInspection, planStatus, closingStatus, rencana, tanggalR, rejComment) {
  const el = document.getElementById('detailTimeline');
  if (!el) return;

  const dateCreated = getReportValue(r, ['timestamp','tanggal_laporan','tgl_laporan','tanggal_inspeksi','tanggal_kejadian'], '');
  const pic         = getReportValue(r, ['nama_pic','pic','penanggung_jawab'], '');
  const dateClosing = getReportValue(r, ['tanggal_closing','closing_date','tgl_closing','tanggal_selesai'], '');
  const closingNote = getReportValue(r, ['catatan_closing','closing_note','catatan_closing_pic'], '');

  const items = [];

  items.push({
    dot: 'done', label: isInspection ? 'Inspeksi Dibuat' : 'Laporan Dibuat',
    date: fmt(dateCreated)
  });

  if (pic) {
    items.push({
      dot: 'done', label: 'PIC Ditugaskan',
      date: fmt(dateCreated),
      note: pic
    });
  }

  if (planStatus === 'pending_review') {
    items.push({ dot: 'progress', label: 'Rencana Dikirim — Menunggu Persetujuan Pelapor', date: '-', note: rencana });
  } else if (planStatus === 'rejected') {
    items.push({ dot: 'progress', label: 'Rencana Dikirim', date: '-', note: rencana });
    items.push({ dot: 'overdue', label: 'Rencana Ditolak Pelapor', date: '-', note: rejComment });
  } else if (planStatus === 'approved') {
    items.push({ dot: 'done', label: 'Rencana Disetujui Pelapor', date: fmt(tanggalR) || '-', note: rencana });
  }

  if (status === 'PROGRESS' || status === 'CLOSED' || status === 'FOLLOWUP') {
    items.push({ dot: status === 'CLOSED' ? 'done' : 'progress', label: 'Sedang Perbaikan (IN PROGRESS)', date: fmt(tanggalR) || '-' });
  }

  if (status === 'FOLLOWUP') {
    const rejectNote = closingStatus === 'rejected'
      ? getReportValue(r, ['closing_review_comment', 'CLOSING_REVIEW_COMMENT'], '') : '';
    items.push({ dot: 'progress', label: 'Closing Disubmit — Menunggu Konfirmasi Pelapor', date: '-', note: closingNote || '' });
    if (rejectNote) items.push({ dot: 'overdue', label: 'Closing Ditolak Pelapor', date: '-', note: rejectNote });
  } else if (status === 'CLOSED') {
    items.push({
      dot: 'closed', label: 'Laporan Ditutup',
      date: fmt(dateClosing) || '-',
      note: closingNote || ''
    });
  } else if (!planStatus) {
    items.push({ dot: 'pending', label: 'Menunggu Rencana dari PIC', date: '-' });
  } else if (planStatus !== 'approved') {
    items.push({ dot: 'pending', label: 'Menunggu Persetujuan', date: '-' });
  } else {
    items.push({ dot: 'pending', label: 'Menunggu Closing', date: '-' });
  }

  el.innerHTML = items.map(item => `
    <div class="timeline-item">
      <div class="timeline-dot timeline-dot--${item.dot}">
        <i class="fa-solid ${item.dot === 'done' ? 'fa-check' : item.dot === 'closed' ? 'fa-flag-checkered' : item.dot === 'progress' ? 'fa-rotate' : item.dot === 'overdue' ? 'fa-circle-xmark' : 'fa-clock'}"></i>
      </div>
      <div class="timeline-body">
        <div class="timeline-label">${escapeHTML(item.label)}</div>
        <div class="timeline-date">${escapeHTML(item.date)}</div>
        ${item.note ? `<div class="timeline-note">${escapeHTML(item.note)}</div>` : ''}
      </div>
    </div>
  `).join('');
}

// ── Helpers ──
// Lembar print (2026-10-06): kop, ringkasan tindak lanjut (foto & catatan closing yang
// di layar ada di dalam form — form disembunyikan saat print), riwayat PIC, tanda tangan.
function renderPrintSheet(r, isInspection, status, planStatus, rencana, tanggalR) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const v = (keys, d = '-') => getReportValue(r, keys, '') || d;
  const id = getReportId(r);
  const u = getCurrentUser() || {};
  const STATUS = { OPEN: 'Open', PROGRESS: 'In Progress', CLOSED: 'Closed', FOLLOWUP: 'Menunggu Konfirmasi Pelapor' };
  const PLAN = { pending_review: 'Menunggu review pelapor', approved: 'Disetujui pelapor', rejected: 'Ditolak pelapor' };
  const INS = { INS_CB: 'Conveyor Belt', INS_JA: 'Jalan Angkut', INS_MD: 'Mess dan Dapur', INS_KG: 'Kantor & Gudang', INS_SP: 'Settling Pond', INS_T: 'Tambang', INS_TB: 'Tangki BBM', INS_WS: 'Workshop' };
  const judul = isInspection ? `Laporan Inspeksi ${INS[r.inspection_sheet] || ''}`.trim() : 'Laporan Hazard (Bahaya)';
  const now = new Date().toLocaleString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const row = (k, val) => `<tr><th>${k}</th><td>${val}</td></tr>`;

  document.getElementById('printHeader').innerHTML = `
    <div class="ph-top">
      <img src="assets/Logo Hasnur.png" alt="" class="ph-logo">
      <div class="ph-title">
        <div class="ph-app">ONE-SAP · Safety Accountability Program</div>
        <div class="ph-judul">${esc(judul)}</div>
        <div class="ph-id">${esc(id)} · Status: <b>${esc(STATUS[status] || status)}</b>${r.batas_waktu && status !== 'CLOSED' && new Date(r.batas_waktu) < new Date() ? ' · <b style="color:#b91c1c">OVERDUE</b>' : ''}</div>
      </div>
      <div class="ph-logo"></div>
    </div>
    <table class="ph-meta">
      ${row('Perusahaan', esc(v(['perusahaan'])))}
      ${row('Pelapor', esc(`${v(['nama', 'pelapor'])} · ${v(['jabatan'], '')}`.replace(/ · $/, '')))}
    </table>`;

  const pic = [v(['jabatan_pic'], ''), v(['departemen_pic'], ''), v(['perusahaan_pic'], '')].filter(Boolean).join(', ');
  const afterImgs = getImages(r, ['upload_foto_perbaikan_pic', 'upload_foto_perbaikan', 'foto_perbaikan', 'foto_after', 'foto_after_url', 'after_photo']);
  const dispute = r.pic_dispute && typeof r.pic_dispute === 'object' ? r.pic_dispute : null;
  const histori = (dispute?.log || []).map((x) => x.type === 'AJUAN'
    ? `${esc(x.by_nama)} menyatakan bukan PIC — "${esc(x.alasan)}"`
    : x.type === 'DIGANTI' ? `PIC diganti ${esc(x.dari)} → <b>${esc(x.ke)}</b> oleh ${esc(x.by_nama)}, batas baru ${esc(x.batas)}`
    : `Pengajuan ditolak oleh ${esc(x.by_nama)} — ${esc(x.catatan)}`)
    .map((t, i) => `<li>${t} <span class="pf-muted">(${new Date(dispute.log[i].at).toLocaleDateString('id-ID')})</span></li>`).join('');

  document.getElementById('printFollowup').innerHTML = `
    <div class="pf-card">
      <div class="pf-head">Tindak Lanjut &amp; Closing</div>
      <table class="pf-table">
        ${row('PIC', `<b>${esc(v(['nama_pic', 'pic']))}</b>${pic ? ` — ${esc(pic)}` : ''}`)}
        ${row('Batas Waktu', esc(fmt(v(['batas_waktu', 'due_date'], '-'))))}
        ${row('Rencana Tindakan', esc(rencana || '-') + (tanggalR ? ` <span class="pf-muted">(target ${esc(fmt(tanggalR))})</span>` : ''))}
        ${row('Status Rencana', esc(PLAN[planStatus] || (rencana ? planStatus : 'Belum diisi PIC')))}
        ${row('Catatan Closing', esc(v(['catatan_closing', 'closing_note', 'catatan_closing_pic'])))}
        ${row('Tanggal Closing', esc(status === 'CLOSED' ? fmt(v(['tanggal_closing', 'closing_date', 'tgl_closing'], '-')) : '-'))}
        ${histori ? row('Riwayat PIC', `<ul class="pf-list">${histori}</ul>`) : ''}
      </table>
      <div class="pf-sub">Foto Perbaikan (After)</div>
      <div class="pf-photos">${afterImgs.length ? afterImgs.map((u) => `<img src="${esc(u)}" alt="">`).join('') : '<span class="pf-muted">Belum ada foto perbaikan.</span>'}</div>
    </div>`;

  // TTD pelapor ditaruh di kolom tanda tangan (gambar di kartu Pernyataan disembunyikan saat print).
  const sig = getReportValue(r, ['tanda_tangan', 'signature'], '');
  const sigSrc = sig ? (sig.startsWith('data:') ? sig : normalizeImageUrl(sig)) : '';
  // TTD PIC: tanda tangan terbarunya dari laporan yang pernah ia buat (server: pic_signature),
  // tampil setelah PIC mengirim closing. SHE: dianggap mengetahui begitu laporan CLOSED.
  const picSig = ['FOLLOWUP', 'CLOSED'].includes(status) && r.pic_signature
    ? (r.pic_signature.startsWith('data:') ? r.pic_signature : normalizeImageUrl(r.pic_signature)) : '';
  const tglClosed = fmt(v(['tanggal_closing', 'closing_date', 'tgl_closing'], ''));
  const sheCell = status === 'CLOSED'
    ? `<div class="pt-stamp">DIKETAHUI SHE<span>Laporan CLOSED${tglClosed && tglClosed !== '-' ? ` · ${esc(tglClosed)}` : ''}</span></div>`
    : '<span class="pf-muted">Menunggu laporan closed</span>';
  document.getElementById('printFooter').innerHTML = `
    <table class="pt-sign">
      <tr><th>Pelapor</th><th>PIC</th><th>Mengetahui (SHE)</th></tr>
      <tr class="pt-space"><td>${sigSrc ? `<img src="${esc(sigSrc)}" alt="" class="pt-sig">` : ''}</td><td>${picSig ? `<img src="${esc(picSig)}" alt="" class="pt-sig">` : ['FOLLOWUP', 'CLOSED'].includes(status) ? '<span class="pf-muted">Closing dikirim via ONE-SAP</span>' : ''}</td><td>${sheCell}</td></tr>
      <tr><td>${esc(v(['nama', 'pelapor'], ''))}</td><td>${esc(v(['nama_pic', 'pic'], ''))}</td><td>Safety Health Environment</td></tr>
    </table>
    <div class="pt-note">Dicetak dari ONE-SAP pada ${esc(now)}${u.nama ? ` oleh ${esc(u.nama)}` : ''} · sap-ebl.vercel.app/laporan-detail.html?id=${esc(id)}</div>`;
}

function set(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function fmt(val) {
  if (!val || val === '-') return '-';
  const d = new Date(val);
  if (isNaN(d)) return String(val);
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'long', year: 'numeric' });
}

function getImages(report, keys) {
  const raw = getReportValue(report, keys, '');
  if (!raw) return [];
  return String(raw).split(/[\n,;]+/).map(u => u.trim()).filter(Boolean).map(normalizeImageUrl);
}

function normalizeImageUrl(url) {
  const trimmed = String(url || '').trim();
  const fileMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w2000`;
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch) return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w2000`;
  return trimmed;
}

function getDashboardLocation(r) {
  const sub = getReportValue(r, ['sub_lokasi_bahaya', 'sub_lokasi_lainnya'], '');
  return [getReportValue(r, ['lokasi_bahaya','lokasi_inspeksi','lokasi','location'], ''), sub].filter(Boolean).join(' — ');
}

function getDashboardDescription(r) {
  return String(getReportValue(r, ['deskripsi_bahaya','temuan_inspeksi','deskripsi','description'], ''));
}

function getDashboardCategory(r) {
  return getReportValue(r, ['jenis_bahaya','jenis_inspeksi','kategori_hazard','kategori'], '-');
}

function renderGallery(containerId, urls) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!urls.length) {
    el.innerHTML = '<p class="gallery-empty">Tidak ada foto.</p>';
    return;
  }
  el.innerHTML = urls.map((url, i) => `
    <div class="detail-gallery-img" onclick="zoomPhoto('${url}')">
      <img src="${url}" alt="Foto ${i + 1}" loading="lazy">
    </div>
  `).join('');
}

function zoomPhoto(url) {
  const overlay = document.getElementById('photoZoomOverlay');
  const img     = document.getElementById('zoomedPhoto');
  if (overlay && img) { img.src = url; overlay.classList.add('active'); }
}

function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast ${type}`;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3000);
}
