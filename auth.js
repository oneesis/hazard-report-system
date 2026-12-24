let deferredPrompt = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const installBtn = document.getElementById("btnInstallPwa");
  if (installBtn) {
    installBtn.style.display = "flex";
  }
});

function installPwaApp() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  deferredPrompt.userChoice.then((choiceResult) => {
    if (choiceResult.outcome === "accepted") {
      console.log("User accepted the install prompt");
    }
    deferredPrompt = null;
    const installBtn = document.getElementById("btnInstallPwa");
    if (installBtn) installBtn.style.display = "none";
  });
}

// ===== SESSION & TOKEN =====

// ── Safe storage helpers — iOS Safari private mode throws SecurityError ──────
// localStorage/sessionStorage throw on access in private mode; these wrappers
// prevent the entire auth.js from crashing silently on iPhone private tabs.
function _lsGet(k)   { try { return localStorage.getItem(k);   } catch { return null; } }
function _lsSet(k,v) { try { localStorage.setItem(k, v);       } catch {} }
function _lsRm(k)    { try { localStorage.removeItem(k);       } catch {} }
function _ssGet(k)   { try { return sessionStorage.getItem(k); } catch { return null; } }
function _ssSet(k,v) { try { sessionStorage.setItem(k, v);    } catch {} }
function _ssRm(k)    { try { sessionStorage.removeItem(k);    } catch {} }

function saveUserSession(user, token){
  _lsSet("hazard_user", JSON.stringify(user));
  if (token) _lsSet("hazard_token", token);
}
function getCurrentUser(){
  const d = _lsGet("hazard_user");
  try { return d ? JSON.parse(d) : null; } catch { return null; }
}
function getAuthToken(){ return _lsGet("hazard_token") || ""; }

function isTokenExpired(token){
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;
    // JWT menggunakan base64url (- dan _ gantikan + dan /).
    // atob() hanya terima base64 standar → harus di-patch dulu.
    // Ini penyebab token selalu dianggap expired di iOS Safari.
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64));
    return payload.exp && (payload.exp * 1000) < Date.now();
  } catch { return true; }
}

function requireLogin(){
  const token = getAuthToken();
  if (!getCurrentUser() || !token || isTokenExpired(token)) {
    _lsRm("hazard_user");
    _lsRm("hazard_token");
    // Belum login → langsung SSO ONEESIS, lalu kembali ke halaman ini. login.html tetap ada (manual).
    window.location.href = "/sso/mulai?next=" + encodeURIComponent(location.pathname + location.search);
    return;
  }
  // Gate email: hanya bila server menandai email_required (layanan email aktif
  // & user belum verifikasi). Jangan redirect kalau SEDANG di halaman itu.
  const u = getCurrentUser();
  const onEmailPage = /email-daftar\.html$/.test(location.pathname);
  if (u && u.email_required === true && !onEmailPage) {
    window.location.href = "email-daftar.html";
  }
}

function logout(){
  // Invalidasi token di server (fire-and-forget)
  const token = _lsGet('hazard_token');
  if (token) {
    fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({ action: 'logout' })
    }).catch(() => {});
  }
  _lsRm("hazard_user");
  _lsRm("hazard_token");
  window.location.href = "https://oneesis.vercel.app/logout"; // tutup juga sesi ONEESIS
}

// Global toast — works on any page; pages with their own showToast will override this.
function showToast(msg, type = 'success') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = 'toast ' + type;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3500);
}

// Generic confirm modal using .cm-* classes from layout.css
function openConfirmModal(msg, onOk, opts) {
  let m = document.getElementById('__genericConfirmModal');
  if (!m) {
    m = document.createElement('div');
    m.id = '__genericConfirmModal';
    m.className = 'cm-overlay';
    m.innerHTML = `<div class="cm-box">
      <div class="cm-icon cm-icon--warning"><i class="fa-solid fa-triangle-exclamation"></i></div>
      <p class="cm-title" id="__gcmTitle"></p>
      <div class="cm-actions">
        <button class="btn-secondary" id="__gcmCancel">Batal</button>
        <button class="btn-danger"    id="__gcmOk">Ya, Lanjutkan</button>
      </div></div>`;
    m.addEventListener('click', e => { if (e.target === m) m.style.display = 'none'; });
    document.body.appendChild(m);
    document.getElementById('__gcmCancel').addEventListener('click', () => { m.style.display = 'none'; });
  }
  document.getElementById('__gcmTitle').textContent = msg;
  if (opts?.okLabel) document.getElementById('__gcmOk').textContent = opts.okLabel;
  document.getElementById('__gcmOk').onclick = () => { m.style.display = 'none'; onOk(); };
  m.style.display = 'flex';
}

function confirmLogout() {
  let m = document.getElementById('logoutConfirmModal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'logoutConfirmModal';
    m.className = 'cm-overlay';
    m.innerHTML = `
      <div class="cm-box">
        <div class="cm-icon cm-icon--warning">
          <i class="fa-solid fa-arrow-right-from-bracket"></i>
        </div>
        <h3 class="cm-title">Keluar dari Aplikasi?</h3>
        <p class="cm-text">Sesi Anda akan diakhiri dan Anda perlu login kembali.</p>
        <div class="cm-actions">
          <button class="btn-secondary" onclick="document.getElementById('logoutConfirmModal').style.display='none'">Batal</button>
          <button class="btn-danger" onclick="logout()">Ya, Keluar</button>
        </div>
      </div>`;
    m.addEventListener('click', e => { if (e.target === m) m.style.display = 'none'; });
    document.body.appendChild(m);
  }
  m.style.display = 'flex';
}

// ===== FETCH INTERCEPTOR =====
// Semua request ke /api otomatis diberi header Authorization.
// Respons 401 (token invalid/expired) -> otomatis logout.
// Dengan ini dashboard.js / script.js / inspection-form.js tidak perlu diubah.
(function () {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async function (input, init = {}) {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    const isApiCall = url === "/api" || url.startsWith("/api?") || url.startsWith("/api/");
    const isLoginCall = init && typeof init.body === "string" && init.body.indexOf('"action":"login"') !== -1;

    if (isApiCall && !isLoginCall) {
      const token = getAuthToken();
      init.headers = Object.assign({}, init.headers, token ? { "Authorization": "Bearer " + token } : {});
    }

    const response = await originalFetch(input, init);

    if (isApiCall && !isLoginCall && response.status === 401) {
      logout();
    }
    // Ada perubahan dikirim (POST) → cache daftar laporan dikosongkan supaya data baru
    // langsung tampil (U10: cache kini tidak di-refresh tiap pindah halaman).
    if (isApiCall && !isLoginCall && response.ok && String(init.method || 'GET').toUpperCase() === 'POST'
        && typeof invalidateReportsCache === 'function') {
      try { invalidateReportsCache(); } catch {}
    }
    return response;
  };
})();
function isAdmin(){const u=getCurrentUser();return u&&String(u.role||"").toUpperCase()==="ADMIN";}
function isUserRole(){const u=getCurrentUser();return u&&String(u.role||"").toUpperCase()==="USER";}
function isAdminOrAbove(role){const r=String(role||"").toUpperCase().replace(/\s+/g,"_");return r==="ADMIN"||r==="SUPER_ADMIN";}
function isSuperAdminRole(role){return String(role||"").toUpperCase().replace(/\s+/g,"_")==="SUPER_ADMIN";}
function escapeHTML(value){
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    '"':"&quot;",
    "'":"&#039;"
  }[char]));
}
function getUserInitials(name){
  const parts=String(name||"U").trim().split(/\s+/).filter(Boolean);
  return parts.slice(0,2).map(part=>part[0]).join("").toUpperCase()||"U";
}
function renderUserProfile() {
  const user = getCurrentUser();
  const container = document.getElementById("userProfile");

  if (!user || !container) return;

  const userName = escapeHTML(user.nama || "-");
  const userTitle = escapeHTML(user.jabatan || "-");
  const userCompany = escapeHTML(user.perusahaan || "-");
  const userRole = escapeHTML(String(user.role || "USER").toUpperCase());
  const userInitials = escapeHTML(getUserInitials(user.nama));

  const installStyle = deferredPrompt ? "display: flex;" : "display: none;";

  // Di app-layout, info user sudah ada di sidebar — dropdown cukup tombol aksi
  const inAppLayout = !!document.querySelector('.app-layout');

  container.innerHTML = `
    <button class="user-menu-button" type="button" onclick="toggleUserMenu()" aria-haspopup="true" aria-expanded="false" aria-controls="userMenuDropdown">
      <span class="user-avatar" aria-hidden="true">${userInitials}</span>
      <span class="user-menu-label">${userName}</span>
      <i class="fa-solid fa-chevron-down user-menu-chevron" aria-hidden="true"></i>
    </button>

    <div id="userMenuDropdown" class="user-menu-dropdown" role="menu">
      ${!inAppLayout ? `
        <div class="user-name">${userName}</div>
        <div class="user-role-badge">${userRole}</div>
        <div class="user-title">${userTitle}</div>
        <div class="user-company">${userCompany}</div>
        <div class="user-divider"></div>
      ` : ''}

      <button id="btnInstallPwa" class="btn-install-pwa" type="button" onclick="installPwaApp()" role="menuitem" style="${installStyle}">
        <i class="fa-solid fa-download" aria-hidden="true"></i>
        <span>Instal Aplikasi</span>
      </button>

      <button class="btn-change-password" type="button" onclick="openChangePasswordModal()" role="menuitem">
        <i class="fa-solid fa-key" aria-hidden="true"></i>
        <span>Ganti Password</span>
      </button>

      <button class="btn-logout" type="button" onclick="confirmLogout()" role="menuitem">
        <i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
        <span>Logout</span>
      </button>
    </div>
  `;
}

function toggleUserMenu() {
  if (typeof closeNotificationMenu === "function") {
    closeNotificationMenu();
  }
  const menu = document.getElementById("userProfile");
  if (menu) {
    const isOpen = menu.classList.toggle("open");
    const button = menu.querySelector(".user-menu-button");
    button?.setAttribute("aria-expanded", String(isOpen));
  }
}

function closeUserMenu() {
  const menu = document.getElementById("userProfile");
  if (!menu) return;
  menu.classList.remove("open");
  menu.querySelector(".user-menu-button")?.setAttribute("aria-expanded", "false");
}

document.addEventListener("click", function (e) {
  const menu = document.getElementById("userProfile");
  if (menu && !menu.contains(e.target)) {
    closeUserMenu();
  }
});

document.addEventListener("keydown", function (e) {
  if (e.key === "Escape") {
    closeUserMenu();
  }
});

// ===== GANTI PASSWORD =====
function _cpToggleVis(inputId, btn) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  btn.innerHTML = show ? '<i class="fa-solid fa-eye-slash"></i>' : '<i class="fa-solid fa-eye"></i>';
}

function openChangePasswordModal() {
  closeUserMenu();
  let modal = document.getElementById('changePasswordModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'changePasswordModal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:999999;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.65);box-sizing:border-box;font-family:Inter,system-ui,sans-serif;';
    modal.addEventListener('click', e => { if (e.target === modal) closeChangePasswordModal(); });

    const S = {
      box:   'position:relative;background:#fff;border-radius:20px;width:min(440px,100%);box-shadow:0 32px 80px rgba(0,0,0,.35);overflow:hidden;',
      hdr:   'display:flex;align-items:center;gap:14px;padding:22px 22px 18px;border-bottom:1px solid #e8edf5;',
      icon:  'width:44px;height:44px;border-radius:12px;background:#eff6ff;color:#1d4ed8;display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0;',
      titWrap:'flex:1;min-width:0;',
      tit:   'margin:0;font-size:1.05rem;font-weight:700;color:#0f172a;',
      sub:   'margin:3px 0 0;font-size:.78rem;color:#64748b;',
      close: 'background:none;border:none;color:#94a3b8;font-size:1.1rem;cursor:pointer;padding:6px 8px;border-radius:8px;line-height:1;flex-shrink:0;',
      body:  'padding:22px;',
      field: 'margin-bottom:16px;',
      lbl:   'display:block;font-size:.78rem;font-weight:600;margin-bottom:7px;color:#475569;',
      wrap:  'position:relative;display:flex;align-items:center;',
      inp:   'flex:1;padding:11px 44px 11px 13px;border:1.5px solid #e2e8f0;border-radius:10px;font-size:.9rem;color:#0f172a;background:#fff;box-sizing:border-box;width:100%;font-family:inherit;outline:none;transition:border-color .2s;',
      eye:   'position:absolute;right:11px;background:none;border:none;color:#94a3b8;cursor:pointer;padding:4px;font-size:.88rem;line-height:1;',
      msg:   'font-size:.8rem;color:#ef4444;min-height:18px;margin:0 0 14px;',
      acts:  'display:flex;gap:10px;justify-content:flex-end;margin-top:6px;',
      cancel:'padding:10px 20px;border:1.5px solid #e2e8f0;background:#fff;border-radius:10px;cursor:pointer;font-weight:600;font-size:.85rem;color:#475569;font-family:inherit;',
      save:  'display:flex;align-items:center;gap:7px;padding:10px 22px;background:#F2A900;color:#00205B;border:none;border-radius:10px;cursor:pointer;font-weight:700;font-size:.85rem;font-family:inherit;',
    };

    const field = (id, lbl, ph, ac) => `
      <div style="${S.field}">
        <label for="${id}" style="${S.lbl}">${lbl}</label>
        <div style="${S.wrap}">
          <input type="password" id="${id}" placeholder="${ph}" autocomplete="${ac}"
            style="${S.inp}"
            onfocus="this.style.borderColor='#3b82f6';this.style.boxShadow='0 0 0 3px rgba(59,130,246,.12)'"
            onblur="this.style.borderColor='#e2e8f0';this.style.boxShadow='none'">
          <button type="button" style="${S.eye}" onclick="_cpToggleVis('${id}',this)" aria-label="Tampilkan password">
            <i class="fa-solid fa-eye"></i>
          </button>
        </div>
      </div>`;

    modal.innerHTML = `
      <div style="${S.box}" role="dialog" aria-modal="true" aria-labelledby="cpTitle">
        <div style="${S.hdr}">
          <span style="${S.icon}"><i class="fa-solid fa-lock"></i></span>
          <div style="${S.titWrap}">
            <h3 id="cpTitle" style="${S.tit}">Ganti Password</h3>
            <p style="${S.sub}">Password baru minimal 8 karakter</p>
          </div>
          <button style="${S.close}" onclick="closeChangePasswordModal()" aria-label="Tutup"
            onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='none'">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
        <div style="${S.body}">
          ${field('cpOld',    'Password Saat Ini',        'Masukkan password saat ini', 'current-password')}
          ${field('cpNew',    'Password Baru',            'Minimal 8 karakter',         'new-password')}
          ${field('cpConfirm','Konfirmasi Password Baru', 'Ulangi password baru',       'new-password')}
          <p id="cpMsg" style="${S.msg}"></p>
          <div style="${S.acts}">
            <button type="button" style="${S.cancel}" onclick="closeChangePasswordModal()"
              onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#fff'">Batal</button>
            <button type="button" id="cpSubmitBtn" style="${S.save}" onclick="submitChangePassword()"
              onmouseover="this.style.background='#d99500'" onmouseout="this.style.background='#F2A900'">
              <i class="fa-solid fa-floppy-disk"></i> Simpan
            </button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);
  }
  document.getElementById('cpOld').value = '';
  document.getElementById('cpNew').value = '';
  document.getElementById('cpConfirm').value = '';
  const msg = document.getElementById('cpMsg');
  msg.textContent = '';
  msg.style.color = '#ef4444';
  modal.style.display = 'flex';
  setTimeout(() => document.getElementById('cpOld')?.focus(), 100);
}

function closeChangePasswordModal() {
  const modal = document.getElementById('changePasswordModal');
  if (modal) modal.style.display = 'none';
}

async function submitChangePassword() {
  const oldPw  = document.getElementById('cpOld').value.trim();
  const newPw  = document.getElementById('cpNew').value.trim();
  const confirm = document.getElementById('cpConfirm').value.trim();
  const msg = document.getElementById('cpMsg');

  msg.className = 'cp-msg';
  if (!oldPw || !newPw || !confirm) { msg.textContent = 'Semua kolom wajib diisi.'; return; }
  if (newPw.length < 8) { msg.textContent = 'Password baru minimal 8 karakter.'; return; }
  if (newPw !== confirm) { msg.textContent = 'Konfirmasi password tidak cocok.'; return; }

  const btn = document.getElementById('cpSubmitBtn');
  btn.disabled = true;
  btn.style.opacity = '.6';
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';

  try {
    const res = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'changePassword', data: { old_password: oldPw, new_password: newPw } })
    });
    const result = await res.json();
    if (result.status !== 'success') throw new Error(result.message);
    window.__onesapForcePw = false;
    document.getElementById('forcePwBanner')?.remove();
    document.querySelectorAll('.pw-force-dot').forEach(el => el.remove());
    msg.style.color = '#16a34a';
    msg.textContent = 'Password berhasil diubah! Silakan login ulang.';
    setTimeout(() => { logout(); }, 2000);
  } catch (err) {
    msg.textContent = err.message || 'Gagal mengubah password.';
  } finally {
    btn.disabled = false;
    btn.style.opacity = '1';
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan';
  }
}

// Force password change jika login dengan password lemah/default
document.addEventListener('DOMContentLoaded', () => {
  if (_ssGet('onesap_force_pw')) {
    window.__onesapForcePw = true;
    _ssRm('onesap_force_pw');
    const banner = document.createElement('div');
    banner.id = 'forcePwBanner';
    banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#dc2626;color:#fff;' +
      'padding:10px 16px;font-size:.85rem;font-weight:600;text-align:center;';
    banner.innerHTML = '⚠️ Password kamu terlalu lemah atau masih default. Wajib ganti sekarang. Klik ikon kunci di sidebar.';
    document.body.prepend(banner);
    setTimeout(() => {
      if (typeof openChangePasswordModal === 'function') openChangePasswordModal();
    }, 500);
  }
});

// Register Service Worker for PWA offline capability
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .then((reg) => {
        console.log("Service Worker registered successfully:", reg.scope);
        // Force update check on load to detect new version immediately
        reg.update();
      })
      .catch((err) => console.warn("Service Worker registration failed:", err));
  });

  // Reload page when new service worker takes control (via skipWaiting).
  // JANGAN reload di login.html — SW controllerchange di login page menyebabkan
  // reload loop: SW aktif → reload → iOS autofill re-fill → reload lagi → dst.
  // Guard 15 detik: iOS Safari me-restart SW saat memory rendah / balik dari background,
  // yang memicu controllerchange bukan karena update versi — jangan reload dalam kasus itu.
  const _swPageLoadTs = Date.now();
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!refreshing && !window.location.pathname.endsWith('login.html') && Date.now() - _swPageLoadTs > 15_000) {
      refreshing = true;
      window.location.reload();
    }
  });
}

// ── Loading submit SERAGAM untuk semua form (Hazard, Inspeksi, SBO, PC, dll).
// Pakai: SubmitLoading.show('Mengirim Hazard Report', 'Mengunggah foto…');
//        SubmitLoading.hide();
// Membuat DOM + CSS sendiri saat pertama dipakai → tak perlu markup per halaman.
window.SubmitLoading = (() => {
  let el = null;
  function ensure() {
    if (el) return el;
    const st = document.createElement('style');
    st.textContent = `
      .sl-overlay{position:fixed;inset:0;z-index:10000;display:none;align-items:center;justify-content:center;
        background:rgba(15,23,42,.55);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);padding:20px}
      .sl-overlay.show{display:flex}
      .sl-card{background:#fff;border-radius:18px;padding:32px 28px 26px;width:min(320px,90vw);text-align:center;
        box-shadow:0 24px 64px rgba(0,0,0,.3);font-family:inherit}
      .sl-spin{width:56px;height:56px;margin:0 auto 18px;border-radius:50%;border:5px solid #e2e8f0;
        border-top-color:#00205B;animation:slSpin .9s linear infinite}
      .sl-title{font-size:1.02rem;font-weight:800;color:#00205B;margin-bottom:6px}
      .sl-sub{font-size:.84rem;color:#64748b;line-height:1.5;margin-bottom:18px}
      .sl-bar{height:5px;border-radius:99px;background:#eef2f7;overflow:hidden;position:relative}
      .sl-bar span{position:absolute;top:0;bottom:0;width:40%;border-radius:99px;background:#F2A900;
        animation:slBar 1.3s ease-in-out infinite}
      @keyframes slSpin{to{transform:rotate(360deg)}}
      @keyframes slBar{0%{left:-40%}100%{left:100%}}`;
    document.head.appendChild(st);
    el = document.createElement('div');
    el.className = 'sl-overlay';
    el.setAttribute('role', 'alert');
    el.setAttribute('aria-live', 'assertive');
    el.innerHTML = '<div class="sl-card"><div class="sl-spin"></div><div class="sl-title"></div>'
      + '<div class="sl-sub"></div><div class="sl-bar"><span></span></div></div>';
    document.body.appendChild(el);
    return el;
  }
  return {
    // true selama overlay tampil — fungsi submit memakainya sebagai pengunci anti-dobel.
    get active() { return !!(el && el.classList.contains('show')); },
    show(title, sub) {
      const o = ensure();
      o.querySelector('.sl-title').textContent = title || 'Mengirim…';
      o.querySelector('.sl-sub').textContent = sub || 'Mohon tunggu, jangan tutup halaman ini.';
      o.classList.add('show');
    },
    hide() { if (el) el.classList.remove('show'); },
  };
})();

// ── Layar HASIL submit SERAGAM (sukses / tersimpan offline) untuk semua form.
// SubmitResult.show({ offline, title, message, id, actions:[{label, href, icon}] })
// actions[0] = tombol utama; selalu ada tautan kecil "Kembali ke Beranda".
window.SubmitResult = (() => {
  let el = null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  function ensure() {
    if (el) return el;
    const st = document.createElement('style');
    st.textContent = `
      .sr-overlay{position:fixed;inset:0;z-index:10001;display:none;align-items:center;justify-content:center;
        background:rgba(15,23,42,.55);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);padding:20px}
      .sr-overlay.show{display:flex}
      .sr-card{background:#fff;border-radius:18px;padding:30px 24px 22px;width:min(340px,92vw);text-align:center;
        box-shadow:0 24px 64px rgba(0,0,0,.3);animation:srPop .25s ease}
      .sr-icon{width:64px;height:64px;border-radius:50%;margin:0 auto 16px;display:flex;align-items:center;justify-content:center;font-size:1.7rem}
      .sr-icon.ok{background:#dcfce7;color:#16a34a}.sr-icon.off{background:#fef3c7;color:#b45309}
      .sr-title{font-size:1.1rem;font-weight:800;color:#00205B;margin-bottom:6px}
      .sr-id{display:inline-block;font:700 .78rem ui-monospace,monospace;color:#475569;background:#f1f5f9;
        padding:4px 10px;border-radius:8px;margin-bottom:10px;word-break:break-all}
      .sr-msg{font-size:.86rem;color:#64748b;line-height:1.5;margin-bottom:20px}
      .sr-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:12px;border-radius:12px;
        font-weight:700;font-size:.9rem;text-decoration:none;margin-bottom:8px;box-sizing:border-box}
      .sr-btn.pri{background:#00205B;color:#fff}.sr-btn.sec{background:#f1f5f9;color:#334155}
      .sr-home{display:inline-block;margin-top:6px;font-size:.8rem;color:#64748b;text-decoration:none}
      @keyframes srPop{from{transform:scale(.94);opacity:0}to{transform:none;opacity:1}}`;
    document.head.appendChild(st);
    el = document.createElement('div');
    el.className = 'sr-overlay';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
    return el;
  }
  return {
    show({ offline = false, title, message, id, actions = [] } = {}) {
      if (window.SubmitLoading) SubmitLoading.hide();
      const o = ensure();
      o.innerHTML = `<div class="sr-card">
        <div class="sr-icon ${offline ? 'off' : 'ok'}"><i class="fa-solid ${offline ? 'fa-cloud-arrow-up' : 'fa-check'}"></i></div>
        <div class="sr-title">${esc(title || (offline ? 'Tersimpan di HP' : 'Berhasil Terkirim'))}</div>
        ${id ? `<div class="sr-id">${esc(id)}</div>` : ''}
        <div class="sr-msg">${esc(message || '')}</div>
        ${actions.map((a, i) => `<a href="${esc(a.href)}" class="sr-btn ${i ? 'sec' : 'pri'}">${a.icon ? `<i class="fa-solid ${esc(a.icon)}"></i>` : ''}${esc(a.label)}</a>`).join('')}
        <a href="index-home.html" class="sr-home">Kembali ke Beranda</a>
      </div>`;
      o.classList.add('show');
    },
    // Varian standar "tersimpan offline" (sama utk semua modul).
    offline(modul) {
      this.show({ offline: true, title: 'Tersimpan di HP',
        message: `Belum ada jaringan. ${modul} akan dikirim otomatis begitu online — tidak perlu isi ulang.`,
        actions: [{ label: 'Kembali ke Beranda', href: 'index-home.html', icon: 'fa-house' }] });
    },
  };
})();

// ── Tanda "Draft tersimpan HH:MM" di bar tombol form (Hazard/Inspeksi/SBO/PC).
// Dipanggil fungsi auto-save draft tiap form setelah menulis localStorage.
// 2026-10-15: simpan draf form tanpa gagal diam-diam. Kuota localStorage (±5 MB) bisa penuh oleh
// foto base64 + cache laporan → dulu draf gagal tersimpan & "Lanjutkan draft" mulai dari langkah 1.
// Urutan: simpan penuh → bila penuh, buang cache laporan (bisa diambil ulang) → bila masih penuh,
// simpan tanpa foto (langkah & isian tetap aman). Mengembalikan 'penuh' | 'tanpa-foto' | 'gagal'.
window.DraftStore = {
  set(key, data, fotoKeys = []) {
    const tulis = (d) => { try { localStorage.setItem(key, JSON.stringify(d)); return true; } catch { return false; } };
    if (tulis(data)) return 'penuh';
    try { Object.keys(localStorage).filter((k) => k.startsWith('_rpts_v1_')).forEach((k) => localStorage.removeItem(k)); } catch {}
    if (tulis(data)) return 'penuh';
    const ringan = { ...data, _fotoTidakTersimpan: true };
    fotoKeys.forEach((k) => { ringan[k] = ''; });
    if (tulis(ringan)) {
      if (!window.__drafFotoDiberitahu && typeof showToast === 'function') {
        window.__drafFotoDiberitahu = true;
        showToast('Memori HP penuh: draf disimpan tanpa foto. Isian & langkah aman — pilih ulang foto sebelum mengirim.', 'error');
      }
      return 'tanpa-foto';
    }
    return 'gagal';
  },
};

window.DraftStatus = {
  mark() {
    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    document.querySelectorAll('.form-nav, .button-group').forEach(bar => {
      let s = bar.querySelector('.draft-status');
      if (!s) { s = document.createElement('div'); s.className = 'draft-status'; s.setAttribute('aria-live', 'polite'); bar.prepend(s); }
      s.innerHTML = `<i class="fa-solid fa-circle-check"></i> Draft tersimpan ${t}`;
    });
  },
};

// Tanda tangan diperkecil sebelum disimpan ke database (2026-12-24): PNG kanvas HP
// (layar ×3) ±47 KB → ±5 KB. Lebar maks 400 px, rasio tetap (tata letak cetak tak berubah).
function kecilkanTtd(dataUrl, maxW = 400) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxW / img.width);
      if (k === 1) return resolve(dataUrl);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// Baca File foto → dataURL JPEG terkompres (maks 1024px, q0.7).
// Foto HP mentah (3–8MB) bikin body JSON kegedean → server balas
// "Request Entity Too Large" (bukan JSON) → "Unexpected token 'R'".
function compressPhotoFile(file, max = 1024, quality = 0.7) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onerror = () => resolve(null);
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(fr.result);
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// Kode unik per laporan (anti-dobel, 2026-10-06). Dibuat sekali, dipakai ulang bila
// pengiriman diulang (timeout, reload, antrean offline) → server mengembalikan
// laporan yang sudah tersimpan, bukan membuat baru. Dibuang saat draft dihapus.
const SubmitRef = {
  get(key) {
    const k = 'onesap_ref_' + key;
    try {
      let v = localStorage.getItem(k);
      if (!v) { v = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)); localStorage.setItem(k, v); }
      return v;
    } catch { return ''; }
  },
  clear(key) { try { localStorage.removeItem('onesap_ref_' + key); } catch {} },
};

// Fitur 2.4 (2026-10-07): saran isian awal form — tanggal hari ini (jam HP, bukan UTC),
// shift sesuai jam, dan tombol "lokasi terakhir". Semua tetap bisa diganti pelapor.
// ponytail: jam pergantian shift tetap di sini — nanti dipindah ke pengaturan Super Admin.
// 2026-10-15: karyawan magang (jabatan MAGANG) tidak bisa jadi PIC — tidak ditampilkan di daftar PIC.
const isMagang = (k) => /MAGANG/i.test(String(k?.JABATAN || ''));

const FormDefaults = {
  SHIFT1_MULAI: 7,  // 07.00–18.59 = Shift 1
  SHIFT2_MULAI: 19, // 19.00–06.59 = Shift 2
  today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  shiftNow() {
    const h = new Date().getHours();
    return h >= this.SHIFT1_MULAI && h < this.SHIFT2_MULAI ? 'Shift 1' : 'Shift 2';
  },
  fillShift(id) {
    const el = document.getElementById(id);
    if (!el || el.value) return;
    el.value = this.shiftNow();
    el.dispatchEvent(new Event('change', { bubbles: true }));
  },
  _lokKey: (k) => 'onesap_lokasi_terakhir_' + k,
  rememberLokasi(k, v) {
    v = String(v || '').trim();
    if (!v) return;
    try {
      const list = JSON.parse(localStorage.getItem(this._lokKey(k)) || '[]').filter((x) => x !== v);
      localStorage.setItem(this._lokKey(k), JSON.stringify([v, ...list].slice(0, 4)));
    } catch {}
  },
  // Tombol lokasi terakhir di bawah field; onPick(v) mengisi field-nya.
  lokasiChips(k, fieldEl, onPick) {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(this._lokKey(k)) || '[]'); } catch {}
    const group = fieldEl?.closest('.form-group');
    if (!group || !list.length) return;
    group.querySelector('.lokasi-chips')?.remove();
    const wrap = document.createElement('div');
    wrap.className = 'lokasi-chips';
    wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center';
    wrap.innerHTML = '<span style="font-size:.75rem;color:#64748b">Terakhir:</span>';
    list.forEach((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = v;
      b.style.cssText = 'border:1px solid #cbd5e1;background:#f8fafc;border-radius:999px;padding:4px 10px;font-size:.78rem;color:#0f172a;cursor:pointer';
      b.addEventListener('click', () => onPick(v));
      wrap.appendChild(b);
    });
    group.appendChild(wrap);
  },
};

// ── Tanda Tangan Saya (2026-10-08) ───────────────────────────────────────────
// Lihat / gambar ulang / hapus tanda tangan tersimpan. TTD ini dipakai otomatis di
// form Hazard & Inspeksi, dan sebagai TTD PIC saat laporan dicetak (dibekukan saat
// PIC mengirim closing). Backend: getMySignature / saveMySignature / hapusMySignature.
function openMySignatureModal() {
  if (typeof closeUserMenu === 'function') closeUserMenu();
  let modal = document.getElementById('mySignatureModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'mySignatureModal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:999999;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.65);box-sizing:border-box;font-family:Inter,system-ui,sans-serif;';
    modal.addEventListener('click', e => { if (e.target === modal) modal.style.display = 'none'; });
    const btn = 'display:inline-flex;align-items:center;gap:7px;padding:10px 16px;border-radius:10px;cursor:pointer;font-weight:700;font-size:.85rem;font-family:inherit;';
    modal.innerHTML = `
      <div style="position:relative;background:#fff;border-radius:20px;width:min(480px,100%);box-shadow:0 32px 80px rgba(0,0,0,.35);overflow:hidden;">
        <div style="display:flex;align-items:center;gap:14px;padding:20px 22px 16px;border-bottom:1px solid #e8edf5;">
          <div style="width:44px;height:44px;border-radius:12px;background:#eff6ff;color:#1d4ed8;display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0;"><i class="fa-solid fa-signature"></i></div>
          <div style="flex:1;min-width:0;">
            <h3 style="margin:0;font-size:1.05rem;font-weight:700;color:#0f172a;">Tanda Tangan Saya</h3>
            <p style="margin:3px 0 0;font-size:.78rem;color:#64748b;">Dipakai otomatis di form laporan dan sebagai TTD PIC saat laporan dicetak.</p>
          </div>
          <button type="button" data-act="tutup" aria-label="Tutup" style="background:none;border:none;color:#94a3b8;font-size:1.1rem;cursor:pointer;padding:6px 8px;"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div style="padding:20px 22px;">
          <div id="msgPreview" style="height:190px;border:1.5px dashed #cbd5e1;border-radius:12px;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#64748b;font-size:.85rem;text-align:center;padding:8px;box-sizing:border-box;"></div>
          <canvas id="msgCanvas" style="display:none;width:100%;height:190px;border:1.5px solid #3b82f6;border-radius:12px;background:#fff;touch-action:none;cursor:crosshair;"></canvas>
          <p id="msgInfo" style="font-size:.8rem;color:#64748b;min-height:18px;margin:10px 0 14px;"></p>
          <div id="msgActsLihat" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
            <button type="button" data-act="hapus" style="${btn}border:1.5px solid #fecaca;background:#fff;color:#b91c1c;"><i class="fa-solid fa-trash"></i> Hapus</button>
            <button type="button" data-act="gambar" style="${btn}border:none;background:#F2A900;color:#00205B;"><i class="fa-solid fa-pen"></i> <span id="msgGambarLbl">Gambar ulang</span></button>
          </div>
          <div id="msgActsGambar" style="display:none;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
            <button type="button" data-act="bersih" style="${btn}border:1.5px solid #e2e8f0;background:#fff;color:#475569;"><i class="fa-solid fa-eraser"></i> Bersihkan</button>
            <button type="button" data-act="batal" style="${btn}border:1.5px solid #e2e8f0;background:#fff;color:#475569;">Batal</button>
            <button type="button" data-act="simpan" style="${btn}border:none;background:#F2A900;color:#00205B;"><i class="fa-solid fa-floppy-disk"></i> Simpan</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);

    const cv = modal.querySelector('#msgCanvas');
    const ctx = cv.getContext('2d');
    let drawing = false, drew = false, last = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', (e) => { drawing = true; drew = true; last = pos(e); cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, Math.PI * 2); ctx.fill(); });
    cv.addEventListener('pointermove', (e) => { if (!drawing) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; });
    ['pointerup', 'pointercancel'].forEach((ev) => cv.addEventListener(ev, () => { drawing = false; }));

    const $ = (id) => modal.querySelector('#' + id);
    const info = (t, err) => { $('msgInfo').textContent = t || ''; $('msgInfo').style.color = err ? '#b91c1c' : '#64748b'; };
    const api = async (action, body) => {
      const opt = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data: body }) };
      const res = await fetch(body === undefined ? '/api?action=' + action : '/api', opt);
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.status === 'error') throw new Error(j.message || 'Gagal.');
      return j;
    };
    const modeLihat = (img) => {
      cv.style.display = 'none'; $('msgPreview').style.display = 'flex';
      $('msgActsGambar').style.display = 'none'; $('msgActsLihat').style.display = 'flex';
      $('msgPreview').innerHTML = img
        ? `<img src="${img}" alt="Tanda tangan" style="max-width:100%;max-height:100%;object-fit:contain;">`
        : 'Belum ada tanda tangan tersimpan.<br>Tekan "Buat tanda tangan" untuk membuatnya.';
      modal.querySelector('[data-act="hapus"]').style.display = img ? '' : 'none';
      $('msgGambarLbl').textContent = img ? 'Gambar ulang' : 'Buat tanda tangan';
    };
    const modeGambar = () => {
      $('msgPreview').style.display = 'none'; cv.style.display = 'block';
      $('msgActsLihat').style.display = 'none'; $('msgActsGambar').style.display = 'flex';
      const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0f172a'; ctx.fillStyle = '#0f172a';
      drew = false; info('Tanda tangan di kotak di atas.');
    };
    modal._load = async () => {
      modeLihat(''); $('msgPreview').textContent = 'Memuat...'; info('');
      try { modeLihat((await api('getMySignature')).data || ''); } catch (e) { info(e.message, true); }
    };
    modal.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'tutup') modal.style.display = 'none';
      if (act === 'gambar') modeGambar();
      if (act === 'bersih') modeGambar();
      if (act === 'batal') modal._load();
      if (act === 'simpan') {
        if (!drew) return info('Tanda tangan masih kosong.', true);
        info('Menyimpan...');
        try { await api('saveMySignature', { tanda_tangan: await kecilkanTtd(cv.toDataURL('image/png')) }); await modal._load(); info('Tanda tangan tersimpan.'); }
        catch (err) { info(err.message, true); }
      }
      if (act === 'hapus') {
        if (!confirm('Hapus tanda tangan tersimpan? Form berikutnya akan meminta tanda tangan baru.')) return;
        try { await api('hapusMySignature', {}); await modal._load(); info('Tanda tangan dihapus.'); }
        catch (err) { info(err.message, true); }
      }
    });
  }
  modal.style.display = 'flex';
  modal._load();
}

// 2026-10-15: dropdown bisa-dicari (Choices.js) di HP — saat dibuka, kolom cari difokus otomatis
// sehingga keyboard muncul & menutupi daftar. Kini kolom cari "baca saja" saat dropdown dibuka;
// keyboard baru muncul bila pengguna mengetuk kolom cari itu. Berlaku untuk semua form.
(function () {
  if (!window.matchMedia || !matchMedia('(pointer: coarse)').matches) return;
  document.addEventListener('pointerdown', (e) => {
    const box = e.target.closest && e.target.closest('.choices');
    if (!box) return;
    const cari = box.querySelector('.choices__input--cloned');
    if (!cari) return;
    if (e.target === cari) cari.readOnly = false;   // ketuk kolom cari → boleh mengetik
    else if (!box.classList.contains('is-open')) cari.readOnly = true; // buka dropdown → tanpa keyboard
  }, true);
})();

// Akun perusahaan (SSO ONEESIS) = mode pantau: tak bisa melakukan yang dilakukan karyawan/admin
// (buat laporan, PIC, closing, ingatkan PIC, jadwal Safety Talk, dst.). Server sudah menolak semua
// perubahan (aksesPantau di api/index.js); blok ini hanya merapikan tampilan.
(function modePantau() {
  const u = getCurrentUser();
  if (!u || !u.pantau) return;
  const HALAMAN_TERLARANG = /^(index|inspection|inspection-form|sbo-form|pc-form|admin|kelola-master|safety-talk-absensi|email-daftar)\.html$/;
  const hal = location.pathname.split('/').pop() || 'index.html';
  if (HALAMAN_TERLARANG.test(hal)) { location.replace('index-home.html'); return; }
  const css = document.createElement('style');
  css.textContent = [
    // tautan ke formulir & halaman kelola
    'a[href^="index.html"]', 'a[href^="inspection"]', 'a[href^="sbo-form"]', 'a[href^="pc-form"]',
    'a[href^="admin.html"]', 'a[href^="kelola-master"]', 'a[href^="safety-talk-absensi"]',
    // beranda: modul Inspeksi (isinya formulir) & Safety Talk pribadi, draf
    '.mod-btn[data-mod="ins"]', '.mod-btn[data-mod="st"]', '#hazardDraftSection',
    // detail laporan: rencana, review, closing, pengingat WA, sanggah PIC, perpanjangan, koreksi risiko
    '#planForm', '#reviewForm', '#closingReviewForm', '#closingForm', '#dfWaResendBtn',
    '#picDisputeBox button', '#perpanjanganBox button', '.koreksi-risiko',
    // eskalasi, manajemen laporan, deteksi dini, safety talk
    '.btn-wa-reminder', '#lmBulkBar', '.lm-pilih', '.dd-pw-btn',
    '[onclick^="openCreateModal"]', '[onclick^="editJadwal"]', '[onclick^="selesaikan"]', '[onclick^="aktifkan"]', '[onclick^="hapusJadwal"]',
    // akun: password dikelola di ONEESIS
    '[onclick^="openChangePasswordModal"]',
  ].join(',') + '{display:none!important}';
  document.head.appendChild(css);
})();
