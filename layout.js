// Shared sidebar layout — loaded after auth.js on all app pages

(function () {
  const PAGE_MAP = {
    'index-home.html':   'beranda',
    'index.html':        'hazard',
    'inspection.html':   'inspeksi',
    'inspection-form.html': 'inspeksi',
    'dashboard.html':    'dashboard',
    'admin.html':        'admin-user',
    'laporan-admin.html':'laporan',
    'eskalasi.html':     'eskalasi',
    'kelola-master.html':'kelola-master',
    'deteksi-dini.html': 'deteksi-dini',
    'laporan-detail.html':'laporan-detail',
    'tugas-saya.html':   'tugas-saya',
    'capaian-sap.html':  'capaian-sap',
    'sbo.html':          'sbo',
    'sbo-form.html':     'sbo',
    'pc.html':                  'pc',
    'pc-form.html':             'pc',
    'safety-talk.html':         'safety_talk',
    'safety-talk-absensi.html': 'safety_talk',
  };

  const PAGE_TITLES = {
    'beranda':        'Beranda',
    'hazard':         'Hazard Report',
    'inspeksi':       'Inspeksi',
    'dashboard':      'Dashboard',
    'admin-user':     'Manajemen User',
    'laporan':        'Manajemen Laporan',
    'eskalasi':       'Monitoring Eskalasi',
    'kelola-master':  'Kelola Master',
    'deteksi-dini':   'Deteksi Dini',
    'laporan-detail': 'Detail Laporan',
    'tugas-saya':     'Tugas Saya',
    'capaian-sap':    'Capaian SAP',
    'sbo':            'Safe Behavior Observation',
    'safety_talk':    'Safety Talk',
  };

  function getActivePage() {
    const file = window.location.pathname.split('/').pop() || 'index-home.html';
    return PAGE_MAP[file] || '';
  }

  function navItem(href, iconClass, label, key, active) {
    return `<a href="${href}" class="sidebar-nav-item${active === key ? ' active' : ''}" title="${label}">
      <i class="fa-solid ${iconClass}"></i>
      <span>${label}</span>
    </a>`;
  }

  function renderSidebar() {
    const el = document.getElementById('appSidebar');
    if (!el) return;

    const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const role = String(user?.role || '').toUpperCase().replace(/\s+/g, '_');
    const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
    const pantau = !!user?.pantau; // akun perusahaan: hanya memantau (server menolak semua perubahan)
    const active = getActivePage();

    const initials = user?.nama
      ? String(user.nama).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()
      : 'U';

    const safe = v => String(v ?? '').replace(/[&<>"']/g, c =>
      ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[c]));

    el.innerHTML = `
      <a href="index-home.html" class="sidebar-brand">
        <img src="assets/Logo EBL.png" alt="Logo" class="sidebar-logo">
        <div>
          <div class="sidebar-brand-name">ONE-SAP</div>
          <div class="sidebar-brand-sub">Safety Accountability Program</div>
        </div>
      </a>

      <nav class="sidebar-nav">
        ${navItem('index-home.html', 'fa-house',              'Beranda',       'beranda',   active)}
        ${pantau ? '' : navItem('tugas-saya.html', 'fa-clipboard-check', 'Tugas Saya', 'tugas-saya', active)}
        ${navItem('index.html',      'fa-triangle-exclamation','Hazard Report','hazard',    active)}
        ${navItem('inspection.html', 'fa-list-check',          'Inspeksi',      'inspeksi',  active)}
        ${navItem('dashboard.html',   'fa-chart-simple',  'Dashboard',   'dashboard',   active)}
        ${navItem('sbo.html',       'fa-eye',            'SBO',         'sbo',         active)}
        ${navItem('pc.html',        'fa-comments',       'Personal Contact', 'pc',     active)}
        ${navItem('capaian-sap.html','fa-trophy',         'Capaian SAP', 'capaian-sap', active)}
      </nav>

      ${isAdmin ? `
      <div class="sidebar-section-label">Admin Management</div>
      <nav class="sidebar-nav">
        ${pantau ? '' : navItem('admin.html', 'fa-users-gear',  'Manajemen User',    'admin-user',  active)}
        ${navItem('laporan-admin.html', 'fa-file-lines',        'Manajemen Laporan', 'laporan',     active)}
        ${navItem('eskalasi.html',      'fa-circle-exclamation','Eskalasi',          'eskalasi',    active)}
        ${navItem('deteksi-dini.html',  'fa-satellite-dish',    'Deteksi Dini',      'deteksi-dini', active)}
        ${navItem('safety-talk.html',   'fa-chalkboard-user',   'Safety Talk',        'safety_talk', active)}
        ${role === 'SUPER_ADMIN' && !pantau ? navItem('kelola-master.html', 'fa-sitemap', 'Kelola Master', 'kelola-master', active) : ''}
      </nav>` : ''}

      <div class="sidebar-spacer"></div>

      <div class="sidebar-user-card">
        <div class="sidebar-user-top">
          <div class="sidebar-user-avatar">${safe(initials)}</div>
          <div class="sidebar-user-info">
            <div class="sidebar-user-name">${safe(user?.nama || 'User')}</div>
            <div class="sidebar-user-role">${safe(pantau ? 'AKUN PERUSAHAAN · PANTAU' : (role || 'USER'))}</div>
          </div>
        </div>
        <!-- U12 (2026-10-12): tiap ikon kini berlabel (dulu ikon saja) -->
        <div class="sidebar-user-actions">
          <a href="manual/one-sap.pdf" target="_blank" rel="noopener noreferrer" class="sidebar-logout-btn" title="Manual Book (Panduan Penggunaan)">
            <i class="fa-solid fa-circle-question"></i><span class="sb-act-lbl">Panduan</span>
          </a>
          ${window.innerWidth > 768 ? `<div class="sb-act-bell" title="Notifikasi">
            <div id="notificationBell" class="sidebar-notif-bell"></div>
            <span class="sb-act-lbl">Notifikasi</span>
          </div>` : `<!-- HP: lonceng ada di topbar; tombol ini menutup sidebar lalu membuka daftar notifikasinya -->
          <button class="sidebar-logout-btn" title="Notifikasi" onclick="event.stopPropagation();document.getElementById('appSidebar')?.classList.remove('open');document.getElementById('sidebarOverlay')?.classList.remove('active');document.getElementById('notificationButton')?.click()">
            <i class="fa-solid fa-bell"></i><span class="sb-act-lbl">Notifikasi</span>
          </button>`}
          <button class="sidebar-logout-btn push-notif-btn" onclick="togglePushNotification()" title="Aktifkan push notification">
            <i class="fa-solid fa-bell-slash"></i><span class="sb-act-lbl">Notif HP</span>
          </button>
          <button class="sidebar-logout-btn" onclick="openMySignatureModal()" title="Tanda Tangan Saya">
            <i class="fa-solid fa-signature"></i><span class="sb-act-lbl">TTD Saya</span>
          </button>
          <button class="sidebar-logout-btn" onclick="openChangePasswordModal()" title="Ganti Password" style="position:relative">
            <i class="fa-solid fa-key"></i><span class="sb-act-lbl">Password</span>
            ${window.__onesapForcePw ? '<span class="pw-force-dot"></span>' : ''}
          </button>
          <button class="sidebar-logout-btn" onclick="confirmLogout()" title="Logout">
            <i class="fa-solid fa-arrow-right-from-bracket"></i><span class="sb-act-lbl">Keluar</span>
          </button>
        </div>
      </div>`;

    // Update mobile topbar title
    const titleEl = document.getElementById('appTopbarTitle');
    if (titleEl) titleEl.textContent = PAGE_TITLES[active] || 'ONE-SAP';
  }

  function renderMobileNav() {
    const el = document.getElementById('mobileBottomNav');
    if (!el) return;

    const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const role = String(user?.role || '').toUpperCase().replace(/\s+/g, '_');
    const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
    const active = getActivePage();

    function mbnLink(href, icon, label, key) {
      return `<a href="${href}" class="mbn-item${active===key?' mbn-active':''}">
        <i class="fa-solid ${icon}"></i><span>${label}</span>
      </a>`;
    }

    // Lapor & Inspeksi dipindah ke launcher 5-modul di beranda (tak lagi di
    // bottom nav agar tak dobel). Bottom nav = navigasi/pemantauan.
    el.innerHTML = `
      ${mbnLink('index-home.html','fa-house','Beranda','beranda')}
      ${user?.pantau ? '' : mbnLink('tugas-saya.html','fa-clipboard-check','Tugas','tugas-saya')}
      ${mbnLink('dashboard.html','fa-chart-simple','Dashboard','dashboard')}
      ${mbnLink('capaian-sap.html','fa-trophy','Capaian','capaian-sap')}
      <a href="#" class="mbn-item" onclick="openMobileProfileSheet();return false;">
        <i class="fa-solid fa-user"></i><span>Profil</span>
      </a>
    `;
  }

  // Toggle sidebar (mobile)
  window.toggleSidebar = function () {
    const sidebar = document.getElementById('appSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    const isOpen = sidebar?.classList.toggle('open');
    overlay?.classList.toggle('active', isOpen);
  };

  // Close sidebar when clicking overlay
  function injectAdminStrip() {
    const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const role = String(user?.role || '').toUpperCase().replace(/\s+/g, '_');
    if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return;
    const topbar = document.querySelector('.app-topbar');
    if (!topbar || topbar.previousElementSibling?.classList.contains('app-admin-strip')) return;
    const strip = document.createElement('div');
    strip.className = 'app-admin-strip';
    strip.innerHTML = user.pantau
      ? '<i class="fa-solid fa-eye"></i> Akun perusahaan · mode pantau (hanya melihat)'
      : '<i class="fa-solid fa-shield-halved"></i> Admin';
    topbar.parentNode.insertBefore(strip, topbar);
  }

  window.openMobileProfileSheet = function () {
    let sheet = document.getElementById('__mobileProfileSheet');
    if (!sheet) {
      const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
      const role = String(user?.role || '').toUpperCase();
      const initials = user?.nama
        ? String(user.nama).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()
        : 'U';
      const safe = v => String(v ?? '').replace(/[&<>"']/g, c =>
        ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[c]));

      sheet = document.createElement('div');
      sheet.id = '__mobileProfileSheet';
      sheet.className = 'profile-sheet-overlay';
      sheet.innerHTML = `
        <div class="profile-sheet">
          <div class="profile-sheet-handle"></div>
          <div class="profile-sheet-avatar">${safe(initials)}</div>
          <div class="profile-sheet-name">${safe(user?.nama || 'User')}</div>
          <div class="profile-sheet-role">${safe(role || 'USER')}</div>
          <div class="profile-sheet-actions">
            <button class="btn-secondary" onclick="document.getElementById('__mobileProfileSheet').style.display='none'; openMySignatureModal()">
              <i class="fa-solid fa-signature"></i> Tanda Tangan Saya
            </button>
            <button class="btn-secondary" onclick="document.getElementById('__mobileProfileSheet').style.display='none'; openChangePasswordModal()" style="position:relative">
              <i class="fa-solid fa-key"></i> Ganti Password
              ${window.__onesapForcePw ? '<span class="pw-force-dot" style="top:6px;right:6px"></span>' : ''}
            </button>
            <button class="btn-danger" onclick="document.getElementById('__mobileProfileSheet').style.display='none'; confirmLogout()">
              <i class="fa-solid fa-arrow-right-from-bracket"></i> Logout
            </button>
          </div>
        </div>`;
      sheet.addEventListener('click', e => { if (e.target === sheet) sheet.style.display = 'none'; });
      document.body.appendChild(sheet);
    }
    sheet.style.display = 'flex';
  };

  // Tabel → kartu di HP (U7): beri data-label pada tiap sel dari teks header kolom.
  function labelTabelKartu() {
    document.querySelectorAll('table.tbl-kartu').forEach((t) => {
      const head = t.querySelector('thead tr');
      if (!head) return;
      // buang ikon sortir/filter (⇅ ▲ ▼ dsb.) dari teks header
      const labels = [...head.children].map((th) => th.textContent.replace(/[^\p{L}\p{N}%&()./\s-]/gu, '').replace(/\s+/g, ' ').trim());
      t.querySelectorAll('tbody tr').forEach((tr) => {
        [...tr.children].forEach((td, i) => { if (td.dataset.label === undefined) td.dataset.label = td.colSpan > 1 ? '' : (labels[i] || ''); });
      });
    });
  }
  let _ltkJadwal = 0;
  new MutationObserver(() => { cancelAnimationFrame(_ltkJadwal); _ltkJadwal = requestAnimationFrame(labelTabelKartu); })
    .observe(document.documentElement, { childList: true, subtree: true });

  function closeSidebar() {
    document.getElementById('appSidebar')?.classList.remove('open');
    document.getElementById('sidebarOverlay')?.classList.remove('active');
  }

  // Tombol Manual Book (ikon ?) di topbar kanan — buka PDF panduan di tab baru.
  function injectManualButton() {
    const topbar = document.querySelector('.app-topbar');
    if (!topbar || topbar.querySelector('.topbar-help-btn')) return;
    if (!document.getElementById('topbarHelpStyle')) {
      const st = document.createElement('style');
      st.id = 'topbarHelpStyle';
      st.textContent = '.topbar-help-btn{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;color:#64748b;font-size:1.2rem;text-decoration:none;flex-shrink:0;transition:background .15s,color .15s}.topbar-help-btn:hover{background:#eef2ff;color:#4338ca}';
      document.head.appendChild(st);
    }
    const a = document.createElement('a');
    a.href = 'manual/one-sap.pdf';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'topbar-help-btn';
    a.title = 'Manual Book (Panduan Penggunaan)';
    a.setAttribute('aria-label', 'Manual Book');
    a.innerHTML = '<i class="fa-solid fa-circle-question"></i>';
    const bell = topbar.querySelector('#notificationBell');
    if (bell) topbar.insertBefore(a, bell);
    else topbar.appendChild(a);
  }

  function injectIosInstallBanner() {
    const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
    if (!isIOS || window.navigator.standalone === true) return;
    if (localStorage.getItem('ios_install_dismissed')) return;
    const el = document.createElement('div');
    el.id = 'iosInstallBanner';
    el.className = 'ios-install-banner';
    el.innerHTML = `
      <div class="ios-install-banner-content">
        <i class="fa-solid fa-arrow-up-from-bracket ios-install-icon"></i>
        <div class="ios-install-text">
          <strong>Aktifkan Notifikasi Push</strong>
          <span>Tap <i class="fa-solid fa-arrow-up-from-bracket"></i> → "Add to Home Screen"</span>
        </div>
      </div>
      <button class="ios-install-close" onclick="dismissIosInstallBanner()" aria-label="Tutup">
        <i class="fa-solid fa-xmark"></i>
      </button>`;
    document.body.appendChild(el);
  }

  window.dismissIosInstallBanner = function () {
    document.getElementById('iosInstallBanner')?.remove();
    localStorage.setItem('ios_install_dismissed', '1');
  };

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('sidebarOverlay')?.addEventListener('click', closeSidebar);

    // Swipe kiri untuk tutup sidebar
    let _touchStartX = 0;
    document.addEventListener('touchstart', e => { _touchStartX = e.touches[0].clientX; }, { passive: true });
    document.addEventListener('touchend', e => {
      const sidebar = document.getElementById('appSidebar');
      if (!sidebar?.classList.contains('open')) return;
      if (_touchStartX - e.changedTouches[0].clientX > 72) closeSidebar();
    }, { passive: true });

    renderSidebar();
    renderMobileNav();
    injectAdminStrip();
    injectManualButton();
    injectIosInstallBanner();
    if (typeof initNotificationBell === 'function') initNotificationBell();
    if (typeof initPushNotifications === 'function') initPushNotifications();
    if (typeof refreshNotifications === 'function') {
      refreshNotifications().catch(() => {});
      // Auto-refresh tiap 15 menit saat tab aktif + sekali saat tab dibuka lagi bila sudah ≥15 menit.
      // Dulu tiap 5 menit = sama dgn batas tidur database Neon → satu tab yang dibiarkan terbuka
      // menjaga DB menyala seharian (biaya komputasi, 2026-12-23).
      const JEDA = 15 * 60 * 1000;
      let terakhir = Date.now();
      const segarkan = () => {
        if (document.visibilityState !== 'visible' || Date.now() - terakhir < JEDA) return;
        terakhir = Date.now();
        if (typeof invalidateReportsCache === 'function') invalidateReportsCache();
        refreshNotifications().then(reports => {
          document.dispatchEvent(new CustomEvent('reportsRefreshed', { detail: reports }));
        }).catch(() => {});
      };
      setInterval(segarkan, 60 * 1000); // hanya cek jam lokal; ke server bila sudah ≥15 menit
      document.addEventListener('visibilitychange', segarkan);
    }
  });
})();
