// Safety Talk — halaman kelola absensi per jadwal

// Kuis pengganti dikelola di SIMANTRA (2026-10-22, pindahan quiz-she); status kuis
// dibaca dari tabel kuis bersama lewat API ONE-SAP.
const QUIZ_ADMIN_URL = 'https://simantra-k3.vercel.app/kelola-kuis-st';

let _abSchedule  = null;
let _abKaryawan  = [];   // list karyawan
let _abStatus    = {};   // NIK → status kehadiran string
let _abQuizResult = {};  // NIK → { passed, score, certificateNo } dari quizsheebl.org
let _abFiltered  = [];
// Sesi quiz yang tertaut ke jadwal ini. Linkage otomatis: saat admin quiz-she
// pakai "Import dari Safety Talk", ID jadwal disalin jadi kode topik — jadi
// sesi dengan topicCode === ID jadwal adalah quiz untuk safety talk ini.
// Bisa lebih dari satu (mis. pre-test & post-test); lulus di salah satu = lulus.
let _quizSessionIds = [];
let _quizTopicLabel = '';

const STATUS_OPTIONS = [
  { value: 'HADIR',       label: 'Hadir',       color: '#16a34a', bg: '#dcfce7' },
  { value: 'CUTI',        label: 'Cuti',         color: '#003087', bg: '#e8eef8' },
  { value: 'DINAS_LUAR',  label: 'Dinas Luar',   color: '#003087', bg: '#e8eef8' },
  { value: 'SHIFT_MALAM', label: 'Shift Malam',  color: '#003087', bg: '#e8eef8' },
  { value: 'LIBUR',       label: 'Off',          color: '#003087', bg: '#e8eef8' },
  { value: 'SECURITY_JAGA',label:'Security Jaga', color: '#003087', bg: '#e8eef8' },
  { value: 'MANGKIR',     label: 'Mangkir',      color: '#dc2626', bg: '#fee2e2' },
];
// Status yang wajib quiz (bukan Hadir, bukan Mangkir)
const QUIZ_REQUIRED = new Set(['CUTI','DINAS_LUAR','SHIFT_MALAM','LIBUR','SECURITY_JAGA']);

function _getScheduleId() {
  return new URLSearchParams(window.location.search).get('id') || '';
}

async function initAbsensi() {
  const schedId = _getScheduleId();
  if (!schedId) { window.location.href = 'safety-talk.html'; return; }

  const tbody = document.getElementById('abTbody');
  tbody.innerHTML = '<tr><td colspan="9" class="um-loading">Memuat data...</td></tr>';

  try {
    const [schRes, abRes, karRes] = await Promise.all([
      fetch('/api?action=getSafetyTalkSchedules').then(r => r.json()),
      fetch(`/api?action=getSafetyTalkAbsensi&schedule_id=${encodeURIComponent(schedId)}`).then(r => r.json()),
      fetch('/api?action=masterKaryawan').then(r => r.json()),
    ]);

    const allSched = schRes.data || [];
    _abSchedule = allSched.find(s => String(s['ID'] || '') === schedId);
    if (!_abSchedule) { window.location.href = 'safety-talk.html'; return; }

    await _resolveQuizSessions(schedId);

    // Info card
    const infoCard = document.getElementById('stInfoCard');
    if (infoCard) {
      const tgl = _abSchedule['TANGGAL']
        ? new Date(_abSchedule['TANGGAL']).toLocaleDateString('id-ID', { weekday:'long', day:'numeric', month:'long', year:'numeric' })
        : '-';
      infoCard.style.display = '';
      infoCard.innerHTML = `
        <h2><i class="fa-solid fa-chalkboard-user"></i> ${escapeHTML(_abSchedule['JUDUL_MATERI'] || '-')}</h2>
        <div class="st-info-meta">
          <span><i class="fa-regular fa-calendar"></i> ${tgl}</span>
          ${_abSchedule['NAMA_PEMATERI'] ? `<span><i class="fa-solid fa-person-chalkboard"></i> ${escapeHTML(_abSchedule['NAMA_PEMATERI'])}</span>` : ''}
          ${_abSchedule['PERUSAHAAN_TARGET'] ? `<span><i class="fa-solid fa-building"></i> ${escapeHTML(_abSchedule['PERUSAHAAN_TARGET'])}</span>` : '<span><i class="fa-solid fa-building"></i> Semua Perusahaan</span>'}
          ${_quizSessionIds.length ? `<span style="color:rgba(255,255,255,.75);font-size:.78rem"><i class="fa-solid fa-clipboard-check"></i> Quiz tertaut${_quizTopicLabel ? ': ' + escapeHTML(_quizTopicLabel) : ''}</span>` : ''}
        </div>`;
    }

    // Peringatan bila belum ada quiz — admin perlu buat dulu di quiz-she
    const warnEl = document.getElementById('stQuizWarn');
    if (warnEl) {
      if (_quizSessionIds.length) { warnEl.style.display = 'none'; }
      else {
        warnEl.style.display = '';
        warnEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i>
          <span><b>Belum ada quiz untuk jadwal ini.</b> Karyawan berstatus Cuti / Dinas Luar / Shift Malam / Off / Security Jaga
          tidak bisa memenuhi capaian sampai quiz dibuat. Buat di
          <a href="${QUIZ_ADMIN_URL}/${encodeURIComponent(_getScheduleId())}" target="_blank" style="color:#b45309;font-weight:700;text-decoration:underline">SIMANTRA → Kuis Safety Talk</a>
          (isi soal lalu simpan — langsung terbit).</span>`;
      }
    }

    // Karyawan. Magang tak wajib SAP → tak perlu masuk daftar Safety Talk.
    // Deteksi sama dgn Capaian SAP: semua OBJ 0 (khas magang) atau jabatan magang.
    const isMagang = k => {
      const jab = String(k['JABATAN'] || '').toUpperCase();
      if (/MAGANG|INTERN|APPRENTICE|\bPKL\b|PRAKERIN|SISWA|MAHASISWA/.test(jab)) return true;
      return ['OBJ HR','OBJ INS','OBJ SBO','OBJ PC','OBJ_ST','OBJ ST']
        .every(key => !(parseInt(k[key], 10) || 0));
    };
    const allKar = Array.isArray(karRes) ? karRes : (karRes.data || []);
    const targetCo = String(_abSchedule['PERUSAHAAN_TARGET'] || '').trim();
    _abKaryawan = allKar.filter(k => stTargetCocok(targetCo, k['PERUSAHAAN'])).filter(k => String(k['ROLE'] || '').toUpperCase().replace(/\s+/g,'_') !== 'DELETED')
     .filter(k => !isMagang(k))
     .sort((a, b) => String(a['NAMA'] || '').localeCompare(String(b['NAMA'] || '')));

    // Status dari data tersimpan
    _abStatus = {};
    (abRes.data || []).forEach(r => {
      const nik = String(r['NIK'] || '').trim();
      if (nik) _abStatus[nik] = String(r['STATUS_KEHADIRAN'] || 'HADIR').toUpperCase();
    });

    await _loadRoster();
    renderTable();

    // Auto-cek quiz (background, setelah tabel tampil)
    if (_quizSessionIds.length) _fetchQuizStatuses();

  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="9" style="color:#ef4444;text-align:center;padding:20px">Gagal memuat: ${e.message}</td></tr>`;
  }
}

// ── Resolusi sesi quiz untuk jadwal ini ─────────────────────────────────────
// Sesi quiz-she yang topicCode-nya sama dengan ID jadwal Safety Talk = quiz
// untuk jadwal ini (ditetapkan quiz-she saat "Import dari Safety Talk").
async function _resolveQuizSessions(schedId) {
  try {
    const data = await (await fetch('/api?action=getKuisStTerbit')).json();
    _quizSessionIds = (data.data || []).includes(schedId) ? [schedId] : [];
    _quizTopicLabel = '';
  } catch {
    _quizSessionIds = [];
    _quizTopicLabel = '';
  }
}

// ── Fetch quiz statuses ─────────────────────────────────────────────────────
// Hasil lulus per NIK untuk jadwal ini — satu request ke tabel kuis bersama
// (2026-10-22; dulu satu request ke quiz-she per karyawan per sesi).
let _quizHasilMap = null;
async function _quizHasil(refresh) {
  if (!_quizHasilMap || refresh) {
    try {
      const j = await (await fetch(`/api?action=getKuisStHasil&schedule_id=${encodeURIComponent(_getScheduleId())}`)).json();
      _quizHasilMap = j.data || {};
    } catch { _quizHasilMap = {}; }
  }
  return _quizHasilMap;
}

async function _checkOneNik(nik) {
  return (await _quizHasil())[nik] || { passed: false };
}

async function _fetchQuizStatuses() {
  const toCheck = _abKaryawan.filter(k =>
    QUIZ_REQUIRED.has(_abStatus[String(k['NIK'] || '').trim()] || '')
  );
  if (!toCheck.length) return;
  const hasil = await _quizHasil(true);
  for (const k of toCheck) {
    const nik = String(k['NIK'] || '').trim();
    _abQuizResult[nik] = hasil[nik] || { passed: false };
    _updateQuizCell(nik);
  }
  updateSummary();
}

function _updateQuizCell(nik) {
  const cell = document.getElementById(`quiz-${nik}`);
  if (!cell) return;
  const status = _abStatus[nik] || '';
  cell.innerHTML = _quizCellHtml(nik, status);
}

function _quizCellHtml(nik, status) {
  if (!_quizSessionIds.length) return '<span class="ab-quiz-na" title="Belum ada quiz untuk jadwal ini">—</span>';
  if (status === 'HADIR') return '<span class="ab-quiz-na">—</span>';
  if (status === 'MANGKIR') return '<span class="ab-quiz-locked" title="Mangkir boleh mengerjakan kuis, tapi tidak menambah capaian"><i class="fa-solid fa-ban"></i> Tidak dihitung</span>';
  if (!QUIZ_REQUIRED.has(status)) return '<span class="ab-quiz-na">—</span>';

  const r = _abQuizResult[nik];
  if (!r) return '<span class="ab-quiz-loading"><i class="fa-solid fa-spinner fa-spin"></i></span>';
  if (r.passed) return `<span class="ab-quiz-lulus" title="Sertifikat: ${escapeHTML(r.certificateNo||'')}"><i class="fa-solid fa-circle-check"></i> Lulus ${r.score ? '('+r.score+'%)' : ''}</span>`;
  return '<span class="ab-quiz-belum"><i class="fa-solid fa-circle-xmark"></i> Belum</span>';
}

// ── Render ──────────────────────────────────────────────────────────────────
function filterTable() { renderTable(); }

function renderTable() {
  const q  = (document.getElementById('abSearch')?.value || '').toLowerCase().trim();
  const sf = document.getElementById('abFilterStatus')?.value || '';
  _abFiltered = _abKaryawan.filter(k => {
    if (q && !String(k['NAMA'] || '').toLowerCase().includes(q)) return false;
    if (sf && (_abStatus[String(k['NIK']||'').trim()] || '') !== sf) return false;
    return true;
  });

  updateSummary();

  const tbody = document.getElementById('abTbody');
  if (!_abFiltered.length) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:20px;color:#94a3b8">Tidak ada karyawan</td></tr>';
    return;
  }

  tbody.innerHTML = _abFiltered.map(k => {
    const nik    = String(k['NIK'] || '').trim();
    const status = _abStatus[nik] || '';

    const radioButtons = STATUS_OPTIONS.map(o => `
      <label class="ab-radio-label ${status === o.value ? 'ab-radio-selected' : ''}" style="${status === o.value ? `background:${o.bg};color:${o.color};border-color:${o.color}` : ''}">
        <input type="radio" name="status-${escapeHTML(nik)}" value="${o.value}"
          ${status === o.value ? 'checked' : ''} onclick="onStatusChange(this)">
        ${o.label}
      </label>`).join('');

    const rowCls = status ? `ab-row-${status.toLowerCase()}` : '';
    return `<tr class="${rowCls}" id="row-${escapeHTML(nik)}">
      <td><b>${escapeHTML(k['NAMA'] || '-')}</b><br><span style="font-size:.72rem;color:#94a3b8">${escapeHTML(nik)}</span>${_rosterHintHtml(nik, status)}</td>
      <td style="font-size:.8rem">${escapeHTML(k['DEPARTEMEN'] || '')}</td>
      <td style="font-size:.8rem">${escapeHTML(k['JABATAN'] || '')}</td>
      <td class="ab-radio-group">${radioButtons}</td>
      <td id="quiz-${escapeHTML(nik)}" class="ab-quiz-cell">${_quizCellHtml(nik, status)}</td>
    </tr>`;
  }).join('');
}

function onStatusChange(radio) {
  const nik    = radio.name.replace(/^status-/, '');
  // Klik ulang pill yang sudah aktif = batalkan (radio bawaan tidak bisa
  // di-uncheck, jadi pakai onclick + bandingkan dengan status tersimpan).
  const status = _abStatus[nik] === radio.value ? "" : radio.value;
  if (!status) radio.checked = false;
  _abStatus[nik] = status;

  // Update row class
  const row = document.getElementById(`row-${nik}`);
  if (row) {
    row.className = status ? `ab-row-${status.toLowerCase()}` : '';
    // Update label styling
    row.querySelectorAll('.ab-radio-label').forEach(lbl => {
      const inp = lbl.querySelector('input[type=radio]');
      const opt = STATUS_OPTIONS.find(o => o.value === inp?.value);
      if (inp?.checked && opt) {
        lbl.className = 'ab-radio-label ab-radio-selected';
        lbl.style.cssText = `background:${opt.bg};color:${opt.color};border-color:${opt.color}`;
      } else {
        lbl.className = 'ab-radio-label';
        lbl.style.cssText = '';
      }
    });
  }

  // Refresh quiz cell
  const cell = document.getElementById(`quiz-${nik}`);
  if (cell) {
    cell.innerHTML = _quizCellHtml(nik, status);
    // Jika status baru wajib quiz dan belum pernah dicek, fetch sekarang
    if (QUIZ_REQUIRED.has(status) && _quizSessionIds.length && !_abQuizResult[nik]) {
      _fetchOneDirect(nik);
    }
  }
  updateSummary();
}

async function _fetchOneDirect(nik) {
  _abQuizResult[nik] = await _checkOneNik(nik);
  _updateQuizCell(nik);
  updateSummary();
}

function updateSummary() {
  // Hitung jumlah per status kehadiran + yang belum diberi status
  // ("Belum Teridentifikasi") + rekap quiz (lulus/belum).
  const cnt = {}; STATUS_OPTIONS.forEach(s => { cnt[s.value] = 0; });
  let quizLulus = 0, quizBelum = 0, belumId = 0;
  _abKaryawan.forEach(k => {
    const nik = String(k['NIK'] || '').trim();
    const st  = _abStatus[nik] || '';
    if (!st) { belumId++; return; }
    if (cnt[st] !== undefined) cnt[st]++;
    if (QUIZ_REQUIRED.has(st)) {
      if (_abQuizResult[nik]?.passed) quizLulus++; else quizBelum++;
    }
  });
  const el = document.getElementById('abSummary');
  if (!el) return;
  const chip = (label, val, color, bg, icon) =>
    `<span class="ab-chip" style="background:${bg};color:${color}">${icon ? `<i class="fa-solid ${icon}"></i> ` : ''}${label}: <b>${val}</b></span>`;
  let html = STATUS_OPTIONS.map(s => chip(s.label, cnt[s.value], s.color, s.bg)).join('');
  html += chip('Belum Teridentifikasi', belumId, '#475569', '#e2e8f0', 'fa-circle-question');
  html += chip('Quiz Lulus', quizLulus, '#003087', '#e8eef8', 'fa-clipboard-check');
  html += chip('Belum Quiz', quizBelum, '#b45309', '#fef3c7', 'fa-clock');
  html += `<span style="font-size:.78rem;color:#94a3b8;margin-left:4px;align-self:center">dari <b>${_abKaryawan.length}</b></span>`;
  el.innerHTML = html;
}

// ── Referensi roster (2026-10-12) ───────────────────────────────────────────
// Keterangan per karyawan pada tanggal sesi: roster harian (CSV per bulan, diupload
// Super Admin, lib/roster.js) + Jadwal Cuti SISTER MINER. HANYA REFERENSI — tidak pernah
// mengubah status kehadiran; admin tetap memilih sendiri (permintaan user 2026-10-12).
const ROSTER_KODE = {
  D: { status: 'HADIR', label: 'Shift Pagi' },
  N: { status: 'SHIFT_MALAM', label: 'Shift Malam' },
  OFF: { status: 'LIBUR', label: 'Off' },
  DL: { status: 'DINAS_LUAR', label: 'Dinas Luar' },
  SJ: { status: 'SECURITY_JAGA', label: 'Security Jaga' },
  FB: { status: 'CUTI', label: 'Cuti (FB)' },
};
let _abRoster = { roster: {}, cuti: {} };

function _tglSesi() {
  const t = String(_abSchedule?.['TANGGAL'] || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const d = new Date(t);
  return isNaN(d) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);
}

async function _loadRoster() {
  const tgl = _tglSesi();
  if (!tgl) return;
  try {
    const j = await (await fetch(`/api?action=getRosterTanggal&tanggal=${tgl}`)).json();
    if (j.status === 'success') _abRoster = j.data;
  } catch {}
  _renderRosterBar();
}

// Roster harian lebih detail (D/N/OFF/DL/SJ/C) → diutamakan; Jadwal Cuti SISTER MINER
// hanya cadangan bila roster tanggal itu kosong. Murni referensi — tidak mengisi status.
function _saranRoster(nik) {
  const k = ROSTER_KODE[_abRoster.roster?.[nik]];
  if (k) return { status: k.status, label: k.label };
  const c = _abRoster.cuti?.[nik];
  if (!c) return null;
  const akhir = new Date(c.akhir + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  return { status: 'CUTI', label: `Cuti s/d ${akhir} (Jadwal Cuti)` };
}

function _rosterHintHtml(nik, status) {
  const s = _saranRoster(nik);
  if (!s) return '';
  const beda = status && status !== s.status;
  return `<div style="margin-top:3px;font-size:.72rem;font-weight:600;color:${beda ? '#b45309' : '#475569'}" title="${beda ? 'Berbeda dengan roster' : 'Sesuai roster'}">
    <i class="fa-regular fa-calendar-check"></i> Roster: ${escapeHTML(s.label)}${beda ? ' <i class="fa-solid fa-triangle-exclamation"></i>' : ''}</div>`;
}

function _renderRosterBar() {
  const bar = document.getElementById('abRosterBar');
  if (!bar) return;
  const ada = _abKaryawan.filter(k => _saranRoster(String(k['NIK'] || '').trim())).length;
  const isSuper = String(getCurrentUser()?.role || '').toUpperCase().replace(/\s+/g, '_') === 'SUPER_ADMIN';
  bar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;margin:8px 0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:.8rem;color:#334155';
  bar.innerHTML = `
    <span><i class="fa-regular fa-calendar-check"></i> Roster tanggal ini: <b>${ada}</b> dari ${_abKaryawan.length} karyawan punya keterangan${ada ? '' : ' (belum ada roster diupload untuk tanggal ini)'}.</span>
    <button type="button" class="qf-btn" onclick="unduhTemplateRoster()"><i class="fa-solid fa-download"></i> Template roster bulan ini</button>
    ${isSuper ? '<button type="button" class="qf-btn" onclick="document.getElementById(\'abRosterFile\').click()"><i class="fa-solid fa-upload"></i> Upload roster (CSV)</button>' : ''}
    <span style="flex-basis:100%;font-size:.75rem;color:#64748b">Hanya referensi, status tetap dipilih manual. Kode: D = Shift Pagi · N = Shift Malam · OFF = Off · DL = Dinas Luar · SJ = Security Jaga · FB = Cuti. Bila roster kosong, cuti diambil dari Jadwal Cuti SISTER MINER.</span>`;
}

// Template CSV: daftar karyawan jadwal ini × semua tanggal di bulan sesi (format lib/roster.js).
function unduhTemplateRoster() {
  const tgl = _tglSesi() || new Date().toISOString().slice(0, 10);
  const [y, m] = tgl.split('-').map(Number);
  const hari = new Date(y, m, 0).getDate();
  const tanggal = Array.from({ length: hari }, (_, i) => `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`);
  const q = v => /[",;\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
  const baris = [['NIK', 'NAMA', ...tanggal].join(','),
    ..._abKaryawan.map(k => [q(String(k['NIK'] || '')), q(String(k['NAMA'] || '')), ...tanggal.map(() => '')].join(','))];
  const blob = new Blob(['﻿' + baris.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Roster ${new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function uploadRoster(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const csv = await file.text();
    const res = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'importRoster', data: { csv } }),
    });
    const j = await res.json();
    if (!res.ok || j.status === 'error') {
      const det = (j.errors || []).slice(0, 5).join('\n');
      alert(`${j.message || 'Gagal upload roster.'}${det ? '\n\n' + det : ''}`);
      return;
    }
    if (typeof showToast === 'function') showToast(j.message);
    await _loadRoster();
    renderTable();
  } catch (e) {
    alert('Gagal upload roster: ' + e.message);
  }
}

// ── Save ────────────────────────────────────────────────────────────────────
async function saveAbsensi() {
  const btn = document.getElementById('saveBtn');
  const msg = document.getElementById('saveMsg');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
  msg.style.display = 'none';

  const absensi = _abKaryawan
    .filter(k => !!_abStatus[String(k['NIK'] || '').trim()])
    .map(k => {
      const nik = String(k['NIK'] || '').trim();
      const st  = _abStatus[nik] || 'HADIR';
      const qr  = _abQuizResult[nik];
      return {
        nik, nama: String(k['NAMA'] || ''),
        perusahaan: String(k['PERUSAHAAN'] || ''),
        departemen: String(k['DEPARTEMEN'] || ''),
        jabatan:    String(k['JABATAN'] || ''),
        status_kehadiran: st,
        quiz_done: QUIZ_REQUIRED.has(st) && qr?.passed ? true : false,
      };
    });

  try {
    const res = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'saveSafetyTalkAbsensi', data: { schedule_id: _getScheduleId(), absensi } }),
    });
    const json = await res.json();
    if (!res.ok || json.status === 'error') throw new Error(json.message || 'Gagal menyimpan.');
    msg.textContent = `✓ ${json.message}`;
    msg.style.display = 'inline';
    if (typeof showToast === 'function') showToast(`Absensi disimpan. ${json.message}`);
    setTimeout(() => { msg.style.display = 'none'; }, 5000);
  } catch (e) {
    if (typeof showToast === 'function') showToast(e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Absensi';
  }
}

// ── Salin rekap kehadiran ke WhatsApp (jumlah saja, tanpa nama) ──────────────
function salinRekapWA() {
  // Hitung per status dari SEMUA karyawan yang sudah diberi status
  const cnt = {};
  STATUS_OPTIONS.forEach(o => { cnt[o.value] = 0; });
  let diabsen = 0, quizLulus = 0, quizBelum = 0;
  _abKaryawan.forEach(k => {
    const nik = String(k['NIK'] || '').trim();
    const st  = _abStatus[nik] || '';
    if (!st) return;
    diabsen++;
    if (cnt[st] !== undefined) cnt[st]++;
    if (QUIZ_REQUIRED.has(st)) { if (_abQuizResult[nik]?.passed) quizLulus++; else quizBelum++; }
  });
  const terpenuhi = cnt.HADIR + quizLulus;
  const pct = diabsen > 0 ? Math.round(terpenuhi / diabsen * 100) : 0;
  const belumId = _abKaryawan.length - diabsen; // belum diberi status kehadiran

  const tgl = _abSchedule?.['TANGGAL']
    ? new Date(_abSchedule['TANGGAL']).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : '-';
  const co = _abSchedule?.['PERUSAHAAN_TARGET'] || 'Semua Perusahaan';
  const lokasi = [_abSchedule?.['TEMPAT'], _abSchedule?.['SITE']].filter(Boolean).join(', ');
  const waktu = _abSchedule?.['WAKTU'] ? ` · ${_abSchedule['WAKTU']}` : '';

  // Baris per status yang jumlahnya > 0 (label ikut yang tampil, mis. Off)
  const baris = STATUS_OPTIONS
    .filter(o => cnt[o.value] > 0)
    .map(o => `- ${o.label}: ${cnt[o.value]}`)
    .join('\n');

  const teks =
`📋 *Rekap Kehadiran Safety Talk*
${_abSchedule?.['JUDUL_MATERI'] || '-'}
🗓️ ${tgl}${waktu}
${lokasi ? `📍 ${lokasi}\n` : ''}🏢 ${co}

Total karyawan: ${_abKaryawan.length} orang
Sudah diabsen: ${diabsen} orang
${baris || '- (belum ada yang diabsen)'}
${belumId > 0 ? `- Belum Teridentifikasi: ${belumId}\n` : ''}
📝 Wajib quiz: ${quizLulus + quizBelum} (lulus ${quizLulus}, belum ${quizBelum})
✅ Kepatuhan: ${terpenuhi}/${diabsen} (${pct}%)

_Hadir + yang lulus quiz = capaian terpenuhi._`;

  const done = () => { if (typeof showToast === 'function') showToast('Rekap kehadiran disalin!'); };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(teks).then(done).catch(() => _fallbackCopy(teks, done));
  } else { _fallbackCopy(teks, done); }
}

function _fallbackCopy(teks, done) {
  const ta = document.createElement('textarea');
  ta.value = teks; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch {}
  document.body.removeChild(ta);
}

function escapeHTML(s) {
  return String(s || '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
}

// ── Scan QR kartu SISTER MINER → HADIR (2026-12-16, admin saja) ─────────────
// Kode "SMK1:…" didekripsi server (action scanQrAbsensi → SISTER MINER). Tiap scan
// menandai HADIR lalu simpan otomatis 3 dtk setelah scan terakhir (tak hilang bila lupa Simpan).
let _qr = null, _qrLast = '', _qrLastAt = 0, _qrSaveT = null, _qrJumlah = 0;

function _qrPesan(teks, warna) {
  const el = document.getElementById('abQrMsg');
  el.textContent = teks; el.style.color = warna;
}

async function bukaScanQr() {
  if (typeof Html5Qrcode === 'undefined') { alert('Pemindai belum termuat, periksa koneksi lalu coba lagi.'); return; }
  document.getElementById('abQrModal').style.display = 'flex';
  _qrJumlah = 0; document.getElementById('abQrCount').textContent = '';
  _qrPesan('Arahkan kamera ke QR kartu.', '#334155');
  _qr = new Html5Qrcode('abQrReader', { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], useBarCodeDetectorIfSupported: true, verbose: false });
  try {
    // ponytail: tanpa qrbox, seluruh bingkai dipindai (sama dgn scanner SISTER MINER); zoom/senter belum, tambah bila kartu susah terbaca
    await _qr.start({ facingMode: 'environment' }, { fps: 20, videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }, _onQr, () => {});
  } catch (e) {
    _qrPesan('Kamera tidak bisa dibuka: ' + (e.message || e), '#b91c1c');
  }
}

async function tutupScanQr() {
  document.getElementById('abQrModal').style.display = 'none';
  if (_qr) { try { await _qr.stop(); } catch {} try { _qr.clear(); } catch {} _qr = null; }
  if (_qrSaveT) { clearTimeout(_qrSaveT); _qrSaveT = null; saveAbsensi(); }
}

async function _onQr(kode) {
  const now = Date.now();
  if (kode === _qrLast && now - _qrLastAt < 4000) return; // kartu yang sama masih di depan kamera
  _qrLast = kode; _qrLastAt = now;
  if (!kode.startsWith('SMK1:')) { _qrPesan('Bukan QR kartu SISTER MINER.', '#b91c1c'); return; }
  _qrPesan('Memeriksa...', '#334155');
  try {
    const res = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'scanQrAbsensi', data: { kode } }),
    });
    const j = await res.json();
    if (!res.ok || j.status === 'error') throw new Error(j.message || 'Gagal membaca kartu.');
    const nik = String(j.data.nik || '').trim();
    const k = _abKaryawan.find(x => String(x['NIK'] || '').trim() === nik);
    if (!k) { _qrPesan(`${j.data.nama} (${nik}) tidak ada di daftar karyawan sesi ini.`, '#b45309'); return; }
    if (navigator.vibrate) navigator.vibrate(120);
    if (_abStatus[nik] === 'HADIR') { _qrPesan(`${k['NAMA']} sudah tercatat HADIR.`, '#15803d'); return; }
    _abStatus[nik] = 'HADIR';
    _qrJumlah++;
    document.getElementById('abQrCount').textContent = `${_qrJumlah} karyawan ditandai hadir lewat scan.`;
    _qrPesan(`HADIR: ${k['NAMA']}`, '#15803d');
    renderTable();
    clearTimeout(_qrSaveT);
    _qrSaveT = setTimeout(() => { _qrSaveT = null; saveAbsensi(); }, 3000);
  } catch (e) {
    _qrPesan(e.message, '#b91c1c');
  }
}
