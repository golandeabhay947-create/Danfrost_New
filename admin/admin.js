(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString() : '—');

  const SECTION_TITLES = {
    dashboard: 'Dashboard Overview',
    pages: 'Page Management',
    media: 'Media / Image Library',
    products: 'Product Management',
    navigation: 'Header, Footer & Menu',
    enquiries: 'Enquiry / Lead Management',
    seo: 'SEO Management',
    users: 'User and Role Management',
    settings: 'Website Settings',
  };

  const SECTION_TEMPLATES = {
    hero: `<section class="cms-block" style="padding:48px 24px;background:#eef5fc;border-radius:10px;text-align:center;margin-bottom:24px;">
      <h1>Hero Headline</h1><p>Describe your solution or product highlight here.</p>
      <a href="/contact" style="display:inline-block;padding:10px 22px;background:#1769aa;color:#fff;border-radius:6px;text-decoration:none;margin-top:12px;">Get Enquiry</a>
    </section>`,
    text: `<section class="cms-block" style="padding:24px 0;margin-bottom:20px;">
      <h2>Section Heading</h2><p>Write your paragraph content here. Click anywhere to edit directly.</p>
    </section>`,
    'image-text': `<section class="cms-block" style="display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:center;padding:24px 0;margin-bottom:20px;">
      <img src="/images/danfrost_header_logo.png" alt="Danfrost" style="max-width:100%;border-radius:8px;">
      <div><h2>Feature Title</h2><p>Explain the product or service benefits alongside the image.</p></div>
    </section>`,
    products: `<section class="cms-block" style="padding:24px 0;margin-bottom:20px;">
      <h2>Featured Products</h2><p>Highlight your key equipment models and specifications here.</p>
    </section>`,
    faq: `<section class="cms-block" style="padding:24px;background:#f8fafc;border-radius:8px;margin-bottom:20px;">
      <h2>Frequently Asked Questions</h2>
      <p><strong>Q: What warranty is included?</strong><br>A: Standard manufacturer warranty and pan-India service support.</p>
    </section>`,
    testimonials: `<section class="cms-block" style="padding:24px;border-left:4px solid #1769aa;background:#f8fbff;margin-bottom:20px;">
      <blockquote>"Reliable commercial equipment and prompt after-sales support."</blockquote>
      <p><strong>— Satisfied Client</strong></p>
    </section>`,
    cta: `<section class="cms-block" style="padding:36px 24px;background:#172b4d;color:#fff;border-radius:10px;text-align:center;margin-bottom:20px;">
      <h2>Need a Custom Quote?</h2><p>Talk to our engineering team for pricing and specifications.</p>
      <a href="/contact" style="display:inline-block;padding:10px 22px;background:#1769aa;color:#fff;border-radius:6px;text-decoration:none;margin-top:10px;">Contact Us</a>
    </section>`,
  };

  const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
  const WARNING_BEFORE_MS = 2 * 60 * 1000;
  const SESSION_DRAFT_KEY = 'danfrost_unsaved_product_draft';
  const AUTH_SYNC_KEY = 'danfrost_auth_event';

  let state = {
    user: null,
    session: null,
    lastActivityAt: Date.now(),
    lastTouchSyncAt: Date.now(),
    unsavedProductChanges: false,
    activeProductSnapshot: null,
    section: 'dashboard',
    pages: [],
    products: [],
    media: [],
    enquiries: [],
    users: [],
    settings: {},
    editingPageId: null,
    selectedFrameEl: null,
    selectedFrameImg: null,
    pickerCb: null,
    recordSaveCb: null,
    editingEnquiryId: null,
  };

  const TOAST_ICONS = {
    success: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    warning: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
    loading: '<svg class="df-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>',
  };

  let lastToastKey = '';
  let lastToastAt = 0;

  function notify({ type = 'info', title = '', message = '', duration } = {}) {
    const container = $('toast-container');
    if (!container) return null;

    const key = `${type}|${title}|${message}`;
    const now = Date.now();
    if (key === lastToastKey && now - lastToastAt < 1200) return null;
    lastToastKey = key;
    lastToastAt = now;

    const defaultTitle = { success: 'Success', error: 'Error', warning: 'Warning', info: 'Information', loading: 'Working…' }[type] || 'Notice';
    const el = document.createElement('div');
    el.className = `df-toast ${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `
      <div class="df-toast-icon">${TOAST_ICONS[type] || TOAST_ICONS.info}</div>
      <div class="df-toast-body">
        <div class="df-toast-title">${esc(title || defaultTitle)}</div>
        <div class="df-toast-msg">${esc(message)}</div>
      </div>
      <button type="button" class="df-toast-close" aria-label="Close notification">×</button>
    `;
    const remove = () => el.remove();
    el.querySelector('.df-toast-close').addEventListener('click', remove);
    container.appendChild(el);

    const ms = duration !== undefined ? duration : (type === 'error' || type === 'loading' ? 0 : type === 'warning' ? 6000 : 4000);
    if (ms > 0) setTimeout(remove, ms);
    return el;
  }

  function toast(msg, type = 'success', title = '') {
    return notify({ type, title, message: msg });
  }

  function confirmDialog({ title = 'Confirm Action', message = '', recordName = '', confirmText = 'Confirm', danger = false } = {}) {
    return new Promise((resolve) => {
      const dlg = $('confirm-dialog');
      const iconEl = $('confirm-icon');
      iconEl.className = `confirm-icon ${danger ? 'danger' : ''}`;
      iconEl.innerHTML = danger ? TOAST_ICONS.warning : TOAST_ICONS.info;
      $('confirm-title').textContent = title;
      $('confirm-message').textContent = message;

      const badge = $('confirm-record-badge');
      if (recordName) {
        badge.textContent = recordName;
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }

      const input = $('confirm-prompt-input');
      input.hidden = true;
      input.required = false;

      const okBtn = $('confirm-ok');
      okBtn.textContent = confirmText;
      okBtn.className = `button ${danger ? 'button-danger' : 'button-primary'}`;
      okBtn.disabled = false;

      const cleanup = (result) => {
        dlg.close();
        $('confirm-cancel').onclick = null;
        $('confirm-form').onsubmit = null;
        dlg.oncancel = null;
        resolve(result);
      };

      $('confirm-cancel').onclick = () => cleanup(false);
      dlg.oncancel = (e) => { e.preventDefault(); cleanup(false); };
      $('confirm-form').onsubmit = (e) => {
        e.preventDefault();
        cleanup(true);
      };
      dlg.showModal();
    });
  }

  function promptDialog({ title = 'Enter Value', message = '', placeholder = '', defaultValue = '', confirmText = 'Continue' } = {}) {
    return new Promise((resolve) => {
      const dlg = $('confirm-dialog');
      const iconEl = $('confirm-icon');
      iconEl.className = 'confirm-icon';
      iconEl.innerHTML = TOAST_ICONS.info;
      $('confirm-title').textContent = title;
      $('confirm-message').textContent = message;
      $('confirm-record-badge').hidden = true;

      const input = $('confirm-prompt-input');
      input.hidden = false;
      input.required = true;
      input.placeholder = placeholder;
      input.value = defaultValue;

      const okBtn = $('confirm-ok');
      okBtn.textContent = confirmText;
      okBtn.className = 'button button-primary';
      okBtn.disabled = false;

      const cleanup = (result) => {
        dlg.close();
        $('confirm-cancel').onclick = null;
        $('confirm-form').onsubmit = null;
        dlg.oncancel = null;
        resolve(result);
      };

      $('confirm-cancel').onclick = () => cleanup(null);
      dlg.oncancel = (e) => { e.preventDefault(); cleanup(null); };
      $('confirm-form').onsubmit = (e) => {
        e.preventDefault();
        cleanup(input.value.trim());
      };
      dlg.showModal();
      setTimeout(() => input.focus(), 0);
    });
  }

  function saveUnsavedDraftForRecovery() {
    if (state.unsavedProductChanges && state.activeProductSnapshot) {
      try {
        sessionStorage.setItem(SESSION_DRAFT_KEY, JSON.stringify(state.activeProductSnapshot));
      } catch {}
    }
  }

  function broadcastAuthEvent(type) {
    try {
      localStorage.setItem(AUTH_SYNC_KEY, JSON.stringify({ type, ts: Date.now() }));
    } catch {}
  }

  const ADMIN_SOURCE_KEY = 'danfrost_admin_source';

  function setAdminSourceContext(section) {
    if (!section || !SECTION_TITLES[section]) return;
    try {
      localStorage.setItem(ADMIN_SOURCE_KEY, JSON.stringify({
        section,
        label: SECTION_TITLES[section],
        ts: Date.now(),
      }));
    } catch {}
  }

  function clearAdminSourceContext() {
    try {
      localStorage.removeItem(ADMIN_SOURCE_KEY);
      sessionStorage.removeItem(SESSION_DRAFT_KEY);
    } catch {}
  }

  function handleSessionExpired(reason = 'Your session has expired. Please log in again.', broadcast = true) {
    saveUnsavedDraftForRecovery();
    try { localStorage.removeItem(ADMIN_SOURCE_KEY); } catch {}
    state.unsavedProductChanges = false;
    state.user = null;
    state.session = null;
    if ($('session-warning-dialog')?.open) $('session-warning-dialog').close();
    if (broadcast) broadcastAuthEvent('expired');
    showLogin();
    notify({ type: 'warning', title: 'Session Expired', message: reason, duration: 7000 });
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && !url.includes('/api/admin/login') && !url.includes('/api/admin/logout')) {
        handleSessionExpired(data.error || 'Your session has expired. Please log in again.');
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    if (data.session) {
      state.session = data.session;
    }
    return data;
  }

  // ---------- AUTH & SESSION TIMERS ----------
  let sessionInterval = null;

  function stopSessionMonitor() {
    if (sessionInterval) {
      clearInterval(sessionInterval);
      sessionInterval = null;
    }
  }

  function startSessionMonitor() {
    stopSessionMonitor();
    state.lastActivityAt = Date.now();

    sessionInterval = setInterval(async () => {
      if (!state.user) return;
      const now = Date.now();
      const absExp = state.session?.absExp || (now + 8 * 60 * 60 * 1000);
      const inactiveMs = now - state.lastActivityAt;
      const remainingInactivity = INACTIVITY_TIMEOUT_MS - inactiveMs;
      const remainingAbs = absExp - now;

      if (remainingAbs <= 0 || remainingInactivity <= 0) {
        return handleSessionExpired('Your session expired. Please log in again.');
      }

      if (remainingInactivity <= WARNING_BEFORE_MS) {
        const secs = Math.max(0, Math.ceil(remainingInactivity / 1000));
        const mm = String(Math.floor(secs / 60)).padStart(2, '0');
        const ss = String(secs % 60).padStart(2, '0');
        $('sw-countdown').textContent = `${mm}:${ss}`;
        if (!$('session-warning-dialog').open) {
          $('session-warning-dialog').showModal();
        }
      } else if ($('session-warning-dialog').open) {
        $('session-warning-dialog').close();
      }
    }, 1000);
  }

  const recordMeaningfulActivity = () => {
    if (!state.user) return;
    // Do not auto-dismiss warning without explicit Stay Logged In click
    if ($('session-warning-dialog')?.open) return;
    const now = Date.now();
    state.lastActivityAt = now;
    if (now - state.lastTouchSyncAt > 60 * 1000) {
      state.lastTouchSyncAt = now;
      fetch('/api/admin/me?touch=1')
        .then((r) => (r.ok ? r.json() : r.status === 401 ? Promise.reject(new Error('expired')) : null))
        .then((d) => { if (d?.session) state.session = d.session; })
        .catch((err) => {
          if (err?.message === 'expired') handleSessionExpired();
        });
    }
  };

  ['mousedown', 'keydown', 'input', 'change'].forEach((evt) => {
    document.addEventListener(evt, recordMeaningfulActivity, { passive: true });
  });

  window.addEventListener('storage', (e) => {
    if (e.key === AUTH_SYNC_KEY && e.newValue && state.user) {
      try {
        const ev = JSON.parse(e.newValue);
        if (ev.type === 'logout' || ev.type === 'expired') {
          handleSessionExpired('You were signed out in another tab.', false);
        }
      } catch {}
    }
  });

  $('sw-stay').addEventListener('click', async () => {
    try {
      const data = await api('/api/admin/me?touch=1');
      state.lastActivityAt = Date.now();
      state.lastTouchSyncAt = Date.now();
      if (data.session) state.session = data.session;
      $('session-warning-dialog').close();
      toast('Session extended.', 'info', 'Session Active');
    } catch {
      // 401 handled by api()
    }
  });

  $('sw-logout').addEventListener('click', async () => {
    $('session-warning-dialog').close();
    await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    broadcastAuthEvent('logout');
    showLogin();
    toast('You have been logged out.', 'info', 'Signed Out');
  });

  function showLogin() {
    stopSessionMonitor();
    $('app').hidden = true;
    $('login-screen').hidden = false;
  }

  function showApp(user, session = null) {
    state.user = user;
    if (session) state.session = session;
    $('login-screen').hidden = true;
    $('app').hidden = false;
    $('user-name').textContent = user.username || user.name;
    $('user-avatar').textContent = (user.username || user.name || 'D')[0].toUpperCase();
    $('user-role').textContent = user.role === 'super_admin' ? 'Super Admin' : user.role;
    startSessionMonitor();

    const urlSection = new URLSearchParams(window.location.search).get('section');
    const initialSection = (urlSection && SECTION_TITLES[urlSection]) ? urlSection : 'dashboard';
    renderSection(initialSection);

    // Check if there was an unsaved product draft before session expiry
    try {
      const rawDraft = sessionStorage.getItem(SESSION_DRAFT_KEY);
      if (rawDraft) {
        const saved = JSON.parse(rawDraft);
        sessionStorage.removeItem(SESSION_DRAFT_KEY);
        if (saved && saved.productId) {
          confirmDialog({
            title: 'Restore Unsaved Product Edits?',
            message: 'Your previous session expired while editing a product. Would you like to restore your unsaved changes?',
            recordName: saved.draft?.name || 'Product Draft',
            confirmText: 'Restore Draft',
          }).then(async (ok) => {
            if (!ok) return;
            const [prodRes, setRes] = await Promise.all([api('/api/cms/products'), api('/api/cms/settings')]);
            state.products = prodRes.products || [];
            const cats = (setRes.settings?.categories || []).filter((c) => !/compressor|comprssor/i.test(c.title || c.slug || ''));
            renderProductEditor($('page-content'), saved.productId, cats, saved.draft);
          });
        }
      }
    } catch {}
  }

  $('toggle-password').addEventListener('click', () => {
    const pwd = $('password');
    const isHidden = pwd.type === 'password';
    pwd.type = isHidden ? 'text' : 'password';
    $('eye-icon-open').hidden = isHidden;
    $('eye-icon-closed').hidden = !isHidden;
    $('toggle-password').setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    $('toggle-password').title = isHidden ? 'Hide password' : 'Show password';
  });

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-error').textContent = '';
    $('login-submit').disabled = true;
    try {
      const data = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({
          username: $('username').value.trim(),
          password: $('password').value,
        }),
      });
      showApp(data.admin, data.session);
      toast(`Welcome back, ${data.admin.username || data.admin.name}!`, 'success', 'Signed In');
    } catch (err) {
      $('login-error').textContent = err.message;
    } finally {
      $('login-submit').disabled = false;
    }
  });

  let loggingOut = false;

  async function performSecureLogoutAndRedirect() {
    if (loggingOut) return;
    loggingOut = true;
    try {
      const res = await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to terminate server session.');
      }
      state.unsavedProductChanges = false;
      state.activeProductSnapshot = null;
      state.user = null;
      state.session = null;
      stopSessionMonitor();
      clearAdminSourceContext();
      broadcastAuthEvent('logout');
      window.location.replace('/');
    } catch (err) {
      loggingOut = false;
      notify({ type: 'error', title: 'Sign Out Failed', message: err.message });
    }
  }

  $('logout-button').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Sign Out?',
      message: 'Are you sure you want to sign out of the Danfrost CMS and return to the public website?',
      confirmText: 'Sign Out',
    });
    if (!ok) return;
    await performSecureLogoutAndRedirect();
  });

  $('view-website-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Exit Admin Mode?',
      message: 'You will be signed out of the admin panel and redirected to the website as a normal visitor.',
      confirmText: 'View Website',
    });
    if (!ok) return;
    await performSecureLogoutAndRedirect();
  });

  $('mobile-menu').addEventListener('click', () => {
    $('sidebar').classList.toggle('open');
  });

  // ---------- NAVIGATION ----------
  $('primary-nav').addEventListener('click', async (e) => {
    const btn = e.target.closest('.nav-item');
    if (!btn) return;
    if (state.unsavedProductChanges) {
      const ok = await confirmDialog({
        title: 'Discard Unsaved Changes?',
        message: 'You have unsaved product edits. Are you sure you want to leave without saving?',
        confirmText: 'Discard Changes',
        danger: true,
      });
      if (!ok) return;
    }
    state.unsavedProductChanges = false;
    state.activeProductSnapshot = null;
    $('sidebar').classList.remove('open');
    renderSection(btn.dataset.section);
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.unsavedProductChanges) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  async function renderSection(section) {
    state.section = section;
    setAdminSourceContext(section);
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.section === section));
    $('page-title').textContent = SECTION_TITLES[section] || 'CMS';
    const root = $('page-content');
    root.innerHTML = '<div class="empty-state">Loading…</div>';

    try {
      if (section === 'dashboard') await renderDashboard(root);
      else if (section === 'pages') await renderPages(root);
      else if (section === 'media') await renderMedia(root);
      else if (section === 'products') await renderProducts(root);
      else if (section === 'navigation') await renderNavigation(root);
      else if (section === 'enquiries') await renderEnquiries(root);
      else if (section === 'seo') await renderSeo(root);
      else if (section === 'users') await renderUsers(root);
      else if (section === 'settings') await renderSettings(root);
    } catch (err) {
      root.innerHTML = `<div class="empty-state"><strong>Error</strong>${esc(err.message)}</div>`;
    }
  }

  // ---------- 1. DASHBOARD ----------
  async function renderDashboard(root) {
    const data = await api('/api/cms/dashboard');
    const s = data.stats;
    root.innerHTML = `
      <div class="page-intro">
        <div>
          <h2>Good day, ${esc(state.user.username || state.user.name)}</h2>
          <p>Here is what is happening across your website.</p>
        </div>
      </div>
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-heading"><span>Total enquiries</span><span class="stat-icon">✉</span></div><strong class="stat-value">${s.totalEnquiries}</strong><p class="stat-caption">All website leads</p></div>
        <div class="stat-card"><div class="stat-heading"><span>New enquiries</span><span class="stat-icon">+</span></div><strong class="stat-value">${s.newEnquiries}</strong><p class="stat-caption">Awaiting review</p></div>
        <div class="stat-card"><div class="stat-heading"><span>Pending enquiries</span><span class="stat-icon">◷</span></div><strong class="stat-value">${s.pendingEnquiries}</strong><p class="stat-caption">Follow-up needed</p></div>
        <div class="stat-card"><div class="stat-heading"><span>Published pages</span><span class="stat-icon">▤</span></div><strong class="stat-value">${s.publishedPages}</strong><p class="stat-caption">Visible content pages</p></div>
        <div class="stat-card"><div class="stat-heading"><span>Total products</span><span class="stat-icon">◇</span></div><strong class="stat-value">${s.totalProducts}</strong><p class="stat-caption">In the product catalogue</p></div>
      </div>
      <div class="dashboard-grid">
        <div class="panel">
          <div class="panel-heading"><h3>Recently added products</h3></div>
          <div class="table-scroll">
            <table>
              <thead><tr><th>PRODUCT</th><th>STATUS</th></tr></thead>
              <tbody>
                ${(data.recentProducts || []).map((p) => `
                  <tr><td><strong>${esc(p.name)}</strong></td><td><span class="status ${esc(p.status)}">${esc(p.status)}</span></td></tr>
                `).join('') || '<tr><td colspan="2" class="empty-state">No products added yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="panel">
          <div class="panel-heading"><h3>Recent admin activity</h3></div>
          <div class="panel-body">
            ${(data.recentActivity || []).map((a) => `
              <div class="activity-row">
                <span class="activity-dot"></span>
                <div class="activity-copy"><strong>${esc(a.username)}</strong> ${esc(a.action)} ${a.target ? `<em>${esc(a.target)}</em>` : ''}</div>
                <span class="activity-time">${fmtDate(a.created_at)}</span>
              </div>
            `).join('') || '<div class="empty-state">No recent activity yet.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  // ---------- 2. PAGE MANAGEMENT + VISUAL IFRAME EDITOR ----------
  async function renderPages(root) {
    const data = await api('/api/cms/pages');
    state.pages = data.pages || [];
    root.innerHTML = `
      <div class="page-intro">
        <div><h2>Pages</h2><p>Manage page content, publishing status and search metadata.</p></div>
        <button class="button button-primary" id="btn-new-page">+ Add page</button>
      </div>
      <div class="table-panel">
        <div class="table-scroll">
          <table>
            <thead><tr><th>PAGE</th><th>URL SLUG</th><th>STATUS</th><th>LAST UPDATED</th><th style="text-align:right">ACTIONS</th></tr></thead>
            <tbody>
              ${state.pages.map((p) => `
                <tr>
                  <td><strong>${esc(p.title)}</strong></td>
                  <td>${esc(p.slug)}</td>
                  <td><span class="status ${esc(p.status)}">${esc(p.status)}</span></td>
                  <td>${fmtDate(p.updated_at)}</td>
                  <td>
                    <div class="table-actions">
                      <a class="small-button" href="/${p.slug === 'index' ? '' : esc(p.slug)}" target="_blank" rel="noopener">Preview</a>
                      <button class="small-button" data-edit-page="${p.id}">Edit</button>
                      <button class="small-button" data-clone-page="${p.id}">Clone</button>
                      <button class="small-button delete" data-del-page="${p.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $('btn-new-page').addEventListener('click', () => openPageEditor(null));
    root.querySelectorAll('[data-edit-page]').forEach((b) => b.addEventListener('click', () => openPageEditor(b.dataset.editPage)));
    root.querySelectorAll('[data-clone-page]').forEach((b) => b.addEventListener('click', async () => {
      const { page } = await api(`/api/cms/pages?id=${encodeURIComponent(b.dataset.clonePage)}`);
      const ok = await confirmDialog({
        title: 'Clone Page?',
        message: 'Create a draft copy of this page?',
        recordName: page.title,
        confirmText: 'Clone Page',
      });
      if (!ok) return;
      await api('/api/cms/pages', {
        method: 'POST',
        body: JSON.stringify({
          ...page,
          id: undefined,
          slug: `${page.slug}-copy-${Date.now().toString(36).slice(-4)}`,
          title: `${page.title} (Copy)`,
          status: 'draft',
          is_clone: true,
        }),
      });
      toast('Page cloned successfully.', 'success', 'Page Cloned');
      renderPages(root);
    }));
    root.querySelectorAll('[data-del-page]').forEach((b) => b.addEventListener('click', async () => {
      const pg = state.pages.find((x) => x.id === b.dataset.delPage);
      const ok = await confirmDialog({
        title: 'Delete Page?',
        message: 'Are you sure you want to delete this page? Its route will no longer be accessible. This action cannot be undone.',
        recordName: pg ? `${pg.title} (/${pg.slug})` : '',
        confirmText: 'Delete Page',
        danger: true,
      });
      if (!ok) return;
      await api(`/api/cms/pages?id=${encodeURIComponent(b.dataset.delPage)}`, { method: 'DELETE' });
      toast('Page deleted successfully.', 'success', 'Page Deleted');
      renderPages(root);
    }));
  }

  function loadIframeEditor(slug, bodyHtml) {
    const frame = $('page-editor-frame');
    state.selectedFrameEl = null;
    state.selectedFrameImg = null;

    const doc = frame.contentDocument || frame.contentWindow.document;
    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <base href="/">
  <link rel="stylesheet" href="/api/cms/page-styles?slug=${encodeURIComponent(slug || 'about')}">
  <link rel="stylesheet" href="/admin/page-editor.css">
</head>
<body>
  <div id="page-edit-content" class="cms-page-content" contenteditable="true">${bodyHtml || ''}</div>
</body>
</html>`);
    doc.close();

    const contentEl = doc.getElementById('page-edit-content');
    if (contentEl) {
      contentEl.addEventListener('click', (e) => {
        doc.querySelectorAll('.cms-editor-selected').forEach((el) => el.classList.remove('cms-editor-selected'));
        const img = e.target.closest('img');
        if (img) {
          state.selectedFrameImg = img;
          img.classList.add('cms-editor-selected');
        } else {
          state.selectedFrameImg = null;
        }
        const block = e.target.closest('#page-edit-content > *');
        if (block) {
          state.selectedFrameEl = block;
          block.classList.add('cms-editor-selected');
        }
      });
    }
  }

  async function openPageEditor(id) {
    $('page-dialog-error').textContent = '';
    let page = {
      id: null, title: '', slug: '', seo_title: '', status: 'draft',
      meta_description: '', canonical_url: '', robots: 'index, follow',
      og_title: '', og_image: '', og_description: '', og_image_alt: '',
      structured_data: '', body_html: SECTION_TEMPLATES.text,
    };

    if (id) {
      const res = await api(`/api/cms/pages?id=${encodeURIComponent(id)}`);
      page = res.page;
    }

    state.editingPageId = page.id;
    $('page-dialog-title').textContent = page.id ? page.title : 'New page';
    $('page-title-field').value = page.title || '';
    $('page-slug-field').value = page.slug || '';
    $('page-meta-title').value = page.seo_title || '';
    $('page-status-field').value = page.status || 'published';
    $('page-meta-description').value = page.meta_description || '';
    $('page-canonical-url').value = page.canonical_url || '';
    const defaultCanon = page.slug ? `https://danfrost.in/${page.slug === 'index' ? '' : page.slug}` : '';
    $('page-canonical-url').dataset.auto = (!page.canonical_url || page.canonical_url === defaultCanon) ? '1' : '0';
    $('page-robots').value = page.robots === 'noindex, nofollow' ? 'noindex, nofollow' : 'index, follow';
    $('page-og-title').value = page.og_title || '';
    $('page-og-image').value = page.og_image || '';
    mountVisualImageField($('page-og-image-visual'), {
      value: page.og_image || '',
      folder: 'SEO',
      onChange: (url) => { $('page-og-image').value = url; },
    });
    $('page-og-description').value = page.og_description || '';
    $('page-og-image-alt').value = page.og_image_alt || '';
    $('page-schema-json').value = page.structured_data || '';

    const prev = $('page-preview-link');
    if (page.slug) {
      prev.href = `/${page.slug === 'index' ? '' : page.slug}`;
      prev.hidden = false;
    } else {
      prev.hidden = true;
    }

    $('page-dialog').showModal();
    loadIframeEditor(page.slug || 'about', page.body_html || '');
  }

  $('page-dialog-close').addEventListener('click', () => $('page-dialog').close());
  $('page-dialog-cancel').addEventListener('click', () => $('page-dialog').close());
  $('page-slug-field').addEventListener('input', () => {
    const slug = $('page-slug-field').value.trim().toLowerCase();
    const canonInput = $('page-canonical-url');
    if (canonInput.dataset.auto !== '0') {
      canonInput.value = slug ? `https://danfrost.in/${slug === 'index' ? '' : slug}` : '';
    }
  });
  $('page-canonical-url').addEventListener('input', () => {
    $('page-canonical-url').dataset.auto = $('page-canonical-url').value.trim() ? '0' : '1';
  });

  // Toolbar actions inside iframe
  document.querySelectorAll('[data-format]').forEach((b) => {
    b.addEventListener('click', () => {
      const doc = $('page-editor-frame').contentDocument;
      doc.execCommand(b.dataset.format, false, null);
    });
  });

  document.querySelector('[data-page-link]').addEventListener('click', async () => {
    const url = await promptDialog({
      title: 'Insert Link',
      message: 'Enter the destination URL for the selected text:',
      placeholder: 'https://danfrost.in/contact',
      confirmText: 'Insert Link',
    });
    if (url) $('page-editor-frame').contentDocument.execCommand('createLink', false, url);
  });

  document.querySelector('[data-page-image]').addEventListener('click', () => {
    openPicker((url) => {
      if (state.selectedFrameImg) {
        state.selectedFrameImg.src = url;
      } else {
        $('page-editor-frame').contentDocument.execCommand('insertImage', false, url);
      }
    });
  });

  document.querySelector('[data-page-upload-image]').addEventListener('click', () => $('page-image-upload').click());
  $('page-image-upload').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    const { item } = await api('/api/cms/media', {
      method: 'POST',
      body: JSON.stringify({ filename: file.name, dataUrl, folder: 'Page content' }),
    });
    if (state.selectedFrameImg) {
      state.selectedFrameImg.src = item.url;
    } else {
      $('page-editor-frame').contentDocument.execCommand('insertImage', false, item.url);
    }
    toast('Image uploaded & inserted');
    e.target.value = '';
  });

  document.querySelector('[data-page-image-alt]').addEventListener('click', async () => {
    if (!state.selectedFrameImg) return toast('Click an image in the page first.', 'warning', 'No Image Selected');
    const alt = await promptDialog({
      title: 'Edit Image Alt Text',
      message: 'Describe this image for accessibility and SEO:',
      defaultValue: state.selectedFrameImg.alt || '',
      confirmText: 'Update Alt Text',
    });
    if (alt !== null) state.selectedFrameImg.alt = alt;
  });

  $('section-template').addEventListener('change', (e) => {
    const tpl = SECTION_TEMPLATES[e.target.value];
    if (!tpl) return;
    const doc = $('page-editor-frame').contentDocument;
    const container = doc.getElementById('page-edit-content');
    const wrap = doc.createElement('div');
    wrap.innerHTML = tpl;
    container.appendChild(wrap.firstElementChild);
    e.target.value = '';
  });

  document.querySelectorAll('[data-section-move]').forEach((b) => {
    b.addEventListener('click', () => {
      const el = state.selectedFrameEl;
      if (!el || !el.parentElement) return toast('Click a section first');
      if (b.dataset.sectionMove === 'up' && el.previousElementSibling) {
        el.parentElement.insertBefore(el, el.previousElementSibling);
      } else if (b.dataset.sectionMove === 'down' && el.nextElementSibling) {
        el.parentElement.insertBefore(el.nextElementSibling, el);
      }
    });
  });

  document.querySelector('[data-section-remove]').addEventListener('click', async () => {
    const el = state.selectedFrameEl;
    if (!el) return toast('Click a section first.', 'warning', 'No Section Selected');
    const ok = await confirmDialog({
      title: 'Delete Section?',
      message: 'Remove the selected section from this page?',
      confirmText: 'Delete Section',
      danger: true,
    });
    if (ok) {
      el.remove();
      state.selectedFrameEl = null;
    }
  });

  async function saveCurrentPage(openPreview = false) {
    $('page-dialog-error').textContent = '';
    const doc = $('page-editor-frame').contentDocument;
    doc.querySelectorAll('.cms-editor-selected').forEach((el) => el.classList.remove('cms-editor-selected'));
    const bodyHtml = doc.getElementById('page-edit-content')?.innerHTML || '';

    const payload = {
      id: state.editingPageId,
      title: $('page-title-field').value.trim(),
      slug: $('page-slug-field').value.trim(),
      seo_title: $('page-meta-title').value.trim(),
      status: $('page-status-field').value,
      meta_description: $('page-meta-description').value.trim(),
      canonical_url: $('page-canonical-url').value.trim(),
      robots: $('page-robots').value,
      og_title: $('page-og-title').value.trim(),
      og_image: $('page-og-image').value.trim(),
      og_description: $('page-og-description').value.trim(),
      og_image_alt: $('page-og-image-alt').value.trim(),
      structured_data: $('page-schema-json').value.trim(),
      body_html: bodyHtml,
    };

    const isNew = !state.editingPageId;
    const ok = await confirmDialog({
      title: isNew ? 'Create Page?' : 'Save Page Changes?',
      message: isNew
        ? 'Create this new page and save it to the website database?'
        : 'Save your updates to this page?',
      recordName: `${payload.title} (/${payload.slug})`,
      confirmText: isNew ? 'Create Page' : 'Save Page',
    });
    if (!ok) return;

    const saveBtn = $('page-save');
    const prevBtn = $('page-save-preview');
    saveBtn.disabled = true;
    prevBtn.disabled = true;
    try {
      const res = await api('/api/cms/pages', {
        method: state.editingPageId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      state.editingPageId = res.page.id;
      toast(isNew ? 'Page created successfully.' : 'Page updated successfully.', 'success', isNew ? 'Page Created' : 'Page Saved');
      if (openPreview) {
        const previewPath = `/${res.page.slug === 'index' ? '' : res.page.slug}`;
        $('page-preview-link').href = previewPath;
        $('page-preview-link').hidden = false;
        window.open(previewPath, '_blank');
      } else {
        $('page-dialog').close();
      }
      if (state.section === 'pages') renderSection('pages');
    } finally {
      saveBtn.disabled = false;
      prevBtn.disabled = false;
    }
  }

  $('page-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await saveCurrentPage(false); } catch (err) { $('page-dialog-error').textContent = err.message; }
  });
  $('page-save-preview').addEventListener('click', async () => {
    try { await saveCurrentPage(true); } catch (err) { $('page-dialog-error').textContent = err.message; }
  });

  // ---------- 3. MEDIA LIBRARY ----------
  function fileToDataUrl(file) {
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(file);
    });
  }

  function mountVisualImageField(container, { value = '', folder = 'Website images', onChange }) {
    let current = value || '';
    const render = () => {
      const filename = current ? current.split('/').pop().split('?')[0] : 'No image selected';
      container.innerHTML = `
        <div class="visual-img-box">
          <div class="visual-img-thumb">
            ${current ? `<img src="${esc(current)}" alt="Preview" onerror="this.parentElement.innerHTML='Unavailable'">` : 'No image'}
          </div>
          <div class="visual-img-controls">
            <div class="visual-img-name" title="${esc(current)}">${esc(filename)}</div>
            <div class="image-input-tools">
              <button type="button" class="small-button" data-vi-pick>Choose from Gallery</button>
              <button type="button" class="small-button" data-vi-up>Upload</button>
              ${current ? '<button type="button" class="small-button delete" data-vi-rem>Remove</button>' : ''}
              <input type="file" accept="image/*" hidden data-vi-file>
            </div>
          </div>
        </div>
      `;
      container.querySelector('[data-vi-pick]').addEventListener('click', () => {
        openPicker((url) => {
          current = url;
          onChange(current);
          render();
        });
      });
      container.querySelector('[data-vi-up]').addEventListener('click', () => {
        container.querySelector('[data-vi-file]').click();
      });
      container.querySelector('[data-vi-file]').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const dataUrl = await fileToDataUrl(file);
        const { item } = await api('/api/cms/media', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, dataUrl, folder }),
        });
        state.media = [];
        current = item.url;
        onChange(current);
        render();
        toast('Image uploaded');
      });
      const remBtn = container.querySelector('[data-vi-rem]');
      if (remBtn) {
        remBtn.addEventListener('click', () => {
          current = '';
          onChange('');
          render();
        });
      }
    };
    render();
  }

  async function openPicker(cb) {
    state.pickerCb = cb;
    const data = await api('/api/cms/media');
    state.media = data.media || [];
    const renderGrid = () => {
      const q = $('picker-search').value.toLowerCase();
      const items = state.media.filter((m) => !q || `${m.filename} ${m.folder}`.toLowerCase().includes(q));
      $('picker-grid').innerHTML = items.map((m) => `
        <div class="image-picker-card" role="button" tabindex="0" data-pick="${esc(m.url)}">
          <img src="${esc(m.url)}" alt="">
          <span>${esc(m.filename)}</span>
        </div>
      `).join('');
    };
    $('picker-search').value = '';
    renderGrid();
    $('picker-search').oninput = renderGrid;
    $('picker-dialog').showModal();
  }

  $('picker-close').addEventListener('click', () => $('picker-dialog').close());
  $('picker-cancel').addEventListener('click', () => $('picker-dialog').close());
  $('picker-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-pick]');
    if (!card) return;
    $('picker-dialog').close();
    if (state.pickerCb) state.pickerCb(card.dataset.pick);
  });

  async function renderMedia(root) {
    const data = await api('/api/cms/media');
    state.media = data.media || [];
    const folders = [...new Set(state.media.map((m) => m.folder).filter(Boolean))];

    root.innerHTML = `
      <div class="page-intro">
        <div><h2>Media library</h2><p>Manage existing site images and uploads. JPG, JPEG, PNG, WebP and GIF up to 5 MB; SVG up to 1 MB.</p></div>
      </div>
      <div class="panel media-upload-panel">
        <div class="panel-heading"><h3>Add images</h3></div>
        <div class="upload-row">
          <label class="media-input-field"><span>Choose one or more images</span><input type="file" id="media-files" accept="image/*" multiple></label>
          <label class="media-input-field"><span>Folder / collection</span><input type="text" id="media-folder" placeholder="e.g. Product catalogue"></label>
          <button class="button button-primary" id="btn-upload-media">Upload images</button>
        </div>
      </div>
      <div class="panel">
        <div class="panel-heading">
          <h3>Image library</h3>
          <div class="media-filters">
            <input type="search" id="media-q" placeholder="Search filename, alt text or folder">
            <select id="media-f"><option value="">All folders</option>${folders.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}</select>
          </div>
        </div>
        <div id="media-grid" class="media-grid"></div>
      </div>
    `;

    const draw = () => {
      const q = $('media-q').value.toLowerCase();
      const f = $('media-f').value;
      const list = state.media.filter((m) => (!f || m.folder === f) && (!q || `${m.filename} ${m.alt_text} ${m.folder}`.toLowerCase().includes(q)));
      $('media-grid').innerHTML = list.map((m) => {
        const usedBy = Array.isArray(m.used_by) ? m.used_by : [];
        const badge = usedBy.length
          ? `<span class="media-usage-badge in-use" title="${esc(usedBy.join(', '))}">In use (${usedBy.length})</span>`
          : '<span class="media-usage-badge unused">Unused</span>';
        return `
        <div class="media-card">
          <img src="${esc(m.url)}" alt="${esc(m.alt_text)}" onerror="this.alt='Unavailable'">
          <div class="media-caption">
            <strong title="${esc(m.filename)}">${esc(m.filename)}</strong>
            ${badge}
            <div class="media-details">${(m.size_bytes / 1024).toFixed(1)} KB • ${esc(m.folder || '')}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="small-button" data-copy="${esc(m.url)}">Copy URL</button>
              <button class="small-button delete" data-del="${esc(m.id)}">Delete</button>
            </div>
          </div>
        </div>
      `;
      }).join('');
    };
    draw();
    $('media-q').addEventListener('input', draw);
    $('media-f').addEventListener('change', draw);
    $('media-grid').addEventListener('click', async (e) => {
      const c = e.target.closest('[data-copy]');
      if (c) { await navigator.clipboard.writeText(c.dataset.copy); return toast('URL copied'); }
      const d = e.target.closest('[data-del]');
      if (d) {
        const item = state.media.find((x) => x.id === d.dataset.del);
        const ok = await confirmDialog({
          title: 'Delete Image?',
          message: 'Are you sure you want to permanently remove this image from the Media Library? This action cannot be undone.',
          recordName: item?.filename || 'Image',
          confirmText: 'Delete Image',
          danger: true,
        });
        if (!ok) return;
        try {
          await api(`/api/cms/media?id=${encodeURIComponent(d.dataset.del)}`, { method: 'DELETE' });
          state.media = [];
          toast('Image removed successfully.', 'success', 'Image Deleted');
          renderMedia(root);
        } catch (err) {
          notify({ type: 'warning', title: 'Cannot Delete Image', message: err.message, duration: 8000 });
        }
      }
    });
    $('btn-upload-media').addEventListener('click', async () => {
      const files = $('media-files').files;
      if (!files.length) return toast('Choose image files first');
      const folder = $('media-folder').value.trim() || 'Uploads';
      for (const file of files) {
        const dataUrl = await fileToDataUrl(file);
        await api('/api/cms/media', { method: 'POST', body: JSON.stringify({ filename: file.name, dataUrl, folder }) });
      }
      toast('Images uploaded!');
      renderMedia(root);
    });
  }

  // ---------- 4. PRODUCT MANAGEMENT ----------
  function openRecordDialog({ eyebrow, title, fieldsHtml, onSave }) {
    $('dialog-eyebrow').textContent = eyebrow;
    $('dialog-title').textContent = title;
    $('dialog-fields').innerHTML = fieldsHtml;
    $('dialog-error').textContent = '';
    state.recordSaveCb = onSave;
    $('record-dialog').showModal();
  }
  $('dialog-close').addEventListener('click', () => $('record-dialog').close());
  $('dialog-cancel').addEventListener('click', () => $('record-dialog').close());
  $('record-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await state.recordSaveCb();
      $('record-dialog').close();
    } catch (err) {
      $('dialog-error').textContent = err.message;
    }
  });

  async function renderProducts(root) {
    const [prodRes, setRes] = await Promise.all([api('/api/cms/products'), api('/api/cms/settings')]);
    state.products = prodRes.products || [];
    const rawCategories = Array.isArray(setRes.settings?.categories) ? setRes.settings.categories : [];
    const categories = rawCategories.filter((c) => !/compressor|comprssor/i.test(c.title || c.slug || ''));

    root.innerHTML = `
      <div class="page-intro">
        <div><h2>Products</h2><p>Manage product name, main category and optional subcategory, descriptions, features, images, price and visibility.</p></div>
        <button class="button button-primary" id="btn-add-prod">+ Add product</button>
      </div>
      <div class="product-search">
        <label class="field"><span>Search products</span><input id="prod-q" placeholder="Name, category, description..."></label>
      </div>
      <div class="table-panel">
        <div class="table-scroll">
          <table>
            <thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>PRICE</th><th>STATUS</th><th>LAST UPDATED</th><th style="text-align:right">ACTIONS</th></tr></thead>
            <tbody id="prod-tbody"></tbody>
          </table>
        </div>
      </div>
    `;

    const draw = () => {
      const q = $('prod-q').value.toLowerCase();
      const list = state.products.filter((p) => !q || `${p.name} ${p.main_category} ${p.subcategory} ${p.short_description}`.toLowerCase().includes(q));
      $('prod-tbody').innerHTML = list.map((p) => {
        const subSlug = (categories.find((c) => c.title === p.main_category)?.subcategories || []).find((s) => s.title === p.subcategory)?.slug;
        const previewHref = subSlug ? `/${subSlug}` : '/services';
        return `
        <tr>
          <td><strong>${esc(p.name)}</strong></td>
          <td>${esc([p.main_category, p.subcategory].filter(Boolean).join(' / ') || '—')}</td>
          <td>${esc(p.price || '—')}</td>
          <td><span class="status ${esc(p.status)}">${esc(p.status)}</span></td>
          <td>${fmtDate(p.updated_at)}</td>
          <td>
            <div class="table-actions">
              <a class="small-button" href="${esc(previewHref)}" target="_blank" rel="noopener">Preview</a>
              <button class="small-button" data-edit-p="${p.id}">Edit</button>
              <button class="small-button delete" data-del-p="${p.id}">Delete</button>
            </div>
          </td>
        </tr>
      `;
      }).join('') || '<tr><td colspan="6" class="empty-state">No products yet.</td></tr>';
    };
    draw();
    $('prod-q').addEventListener('input', draw);

    const mountBulletFeatureList = (container, { initialFeatures = [], defaultBlankCount = 3, onChange }) => {
      const items = initialFeatures.length ? [...initialFeatures] : Array(defaultBlankCount).fill('');

      const sync = () => {
        onChange(items.map((s) => s.trim()).filter(Boolean), [...items]);
      };

      const render = (focusIdx = null) => {
        container.innerHTML = `
          <div class="bullet-feature-list">
            ${items.map((val, idx) => `
              <div class="bullet-feature-row">
                <span class="bullet-dot" aria-hidden="true">•</span>
                <input type="text" class="bullet-feature-input" data-bf-idx="${idx}" value="${esc(val)}" placeholder="Enter product feature ${idx + 1}" aria-label="Feature ${idx + 1}">
                <button type="button" class="bullet-remove-btn" data-bf-del="${idx}" title="Remove feature" aria-label="Remove feature ${idx + 1}">×</button>
              </div>
            `).join('')}
          </div>
          <button type="button" class="small-button" data-bf-add>+ Add More Feature</button>
        `;

        container.querySelectorAll('[data-bf-idx]').forEach((inp) => {
          inp.addEventListener('input', (e) => {
            items[Number(e.target.dataset.bfIdx)] = e.target.value;
            sync();
          });
        });

        container.querySelectorAll('[data-bf-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.bfDel);
            items.splice(idx, 1);
            if (!items.length) items.push('');
            sync();
            render();
          });
        });

        container.querySelector('[data-bf-add]').addEventListener('click', () => {
          items.push('');
          sync();
          render(items.length - 1);
        });

        if (focusIdx !== null) {
          const target = container.querySelector(`[data-bf-idx="${focusIdx}"]`);
          if (target) target.focus();
        }
      };

      render();
    };

    const openProdModal = (p = null) => {
      const mainOptions = '<option value="">Select a main category</option>' +
        categories.map((c) => `<option value="${esc(c.title)}" ${p?.main_category === c.title ? 'selected' : ''}>${esc(c.title)}</option>`).join('');
      let modalFeatures = Array.isArray(p?.key_features) ? [...p.key_features] : [];

      openRecordDialog({
        eyebrow: p ? 'EDIT ITEM' : 'NEW ITEM',
        title: p ? 'Edit product' : 'Add product',
        fieldsHtml: `
          <label class="field"><span>Product name *</span><input id="f-pname" required value="${esc(p?.name || '')}"></label>
          <label class="field"><span>Main category *</span><select id="f-pcat" required>${mainOptions}</select></label>
          <label class="field"><span>Subcategory *</span><select id="f-psub" required></select></label>
          <label class="field"><span>Status</span><select id="f-pstatus"><option value="published" ${!p || p.status === 'published' ? 'selected' : ''}>Published</option><option value="draft" ${p?.status === 'draft' ? 'selected' : ''}>Draft / Unpublished</option></select></label>
          <label class="field full"><span>Short description</span><textarea id="f-pshort">${esc(p?.short_description || '')}</textarea></label>
          <label class="field full"><span>Detailed description</span><textarea id="f-pdet">${esc(p?.detailed_description || '')}</textarea></label>
          <div class="field full"><span>Key features</span><div id="f-pfeat-list"></div></div>
          <div class="field full"><span>Product images</span>
            <input type="hidden" id="f-pimgs" value="${esc(Array.isArray(p?.images) ? p.images.join('\n') : '')}">
            <div id="f-pimgs-visual"></div>
          </div>
          <label class="field"><span>Price (optional)</span><input id="f-pprice" value="${esc(p?.price || '')}"></label>
        `,
        onSave: async () => {
          const pname = $('f-pname').value.trim();
          const pcat = $('f-pcat').value;
          const psub = $('f-psub').value;
          if (!pname || !pcat || !psub) {
            throw new Error('Product name, main category, and subcategory are required.');
          }
          const ok = await confirmDialog({
            title: 'Add Product?',
            message: `Add "${pname}" under ${pcat} › ${psub}?`,
            recordName: pname,
            confirmText: 'Add Product',
          });
          if (!ok) return;

          const res = await api('/api/cms/products', {
            method: p ? 'PUT' : 'POST',
            body: JSON.stringify({
              id: p?.id,
              name: pname,
              main_category: pcat,
              subcategory: psub,
              status: $('f-pstatus').value,
              short_description: $('f-pshort').value.trim(),
              detailed_description: $('f-pdet').value.trim(),
              key_features: modalFeatures.map((s) => s.trim()).filter(Boolean),
              images: $('f-pimgs').value.split('\n').map((s) => s.trim()).filter(Boolean),
              price: $('f-pprice').value.trim(),
            }),
          });
          const validCat = categories.find((c) => c.title === pcat);
          const validSub = validCat && (validCat.subcategories || []).find((s) => s.title === psub);
          const previewHref = validSub?.slug ? `/${validSub.slug}` : '/services';
          toast('Product added successfully. Opening preview…', 'success', 'Product Added');
          window.open(`${previewHref}#${encodeURIComponent(res.product.slug)}`, '_blank');
          renderProducts(root);
        },
      });

      mountBulletFeatureList($('f-pfeat-list'), {
        initialFeatures: modalFeatures,
        defaultBlankCount: 3,
        onChange: (cleaned) => { modalFeatures = cleaned; },
      });

      const syncSubcats = (selectedSub = '') => {
        const mainVal = $('f-pcat').value;
        const cat = categories.find((c) => c.title === mainVal);
        const subs = cat ? cat.subcategories : [];
        if (!mainVal) {
          $('f-psub').innerHTML = '<option value="">Choose a main category first</option>';
        } else {
          $('f-psub').innerHTML = '<option value="">Select a subcategory</option>' +
            subs.map((s) => `<option value="${esc(s.title)}" ${selectedSub === s.title ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
        }
      };
      syncSubcats(p?.subcategory || '');
      $('f-pcat').addEventListener('change', () => syncSubcats(''));

      mountVisualImageField($('f-pimgs-visual'), {
        value: (Array.isArray(p?.images) && p.images[0]) || '',
        folder: 'Products',
        onChange: (url) => { $('f-pimgs').value = url; },
      });
    };

    $('btn-add-prod').addEventListener('click', () => openProdModal(null));
    $('prod-tbody').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-edit-p]');
      if (ed) return renderProductEditor(root, ed.dataset.editP, categories);
      const dl = e.target.closest('[data-del-p]');
      if (dl) {
        const prod = state.products.find((x) => x.id === dl.dataset.delP);
        const ok = await confirmDialog({
          title: 'Delete Product?',
          message: 'Are you sure you want to delete this product? It will be removed from the website. This action cannot be undone.',
          recordName: prod?.name || 'Product',
          confirmText: 'Delete Product',
          danger: true,
        });
        if (!ok) return;
        await api(`/api/cms/products?id=${encodeURIComponent(dl.dataset.delP)}`, { method: 'DELETE' });
        toast('Product deleted successfully.', 'success', 'Product Deleted');
        renderProducts(root);
      }
    });
  }

  function renderProductEditor(root, productId, categories = [], restoredDraft = null) {
    const product = state.products.find((x) => x.id === productId);
    if (!product) {
      toast('Product not found.', 'error');
      return renderProducts(root);
    }

    const draft = restoredDraft ? { ...restoredDraft } : {
      name: product.name || '',
      main_category: product.main_category || '',
      subcategory: product.subcategory || '',
      short_description: product.short_description || '',
      detailed_description: product.detailed_description || '',
      key_features: Array.isArray(product.key_features) ? [...product.key_features] : [],
      images: Array.isArray(product.images) ? [...product.images] : [],
      price: product.price || '',
      status: product.status || 'published',
    };
    let editingFeatureIdx = null;
    let addingFeature = false;
    state.unsavedProductChanges = Boolean(restoredDraft);
    const markDirty = () => {
      state.unsavedProductChanges = true;
      state.activeProductSnapshot = { productId, draft: JSON.parse(JSON.stringify(draft)) };
    };

    $('page-title').textContent = `Edit Product: ${draft.name}`;

    const renderPage = () => {
      const primaryImg = draft.images[0] || '';
      root.innerHTML = `
        <div class="page-intro">
          <div>
            <button type="button" class="small-button" id="pe-back" style="margin-bottom:8px;">← Back to Products</button>
            <h2>${esc(draft.name || 'Untitled Product')}</h2>
            <p>Update product details, classification, images, and individual features.</p>
          </div>
          <span class="status ${esc(draft.status)}">${esc(draft.status)}</span>
        </div>

        <div class="product-editor-card">
          <div class="product-editor-grid">
            <div>
              <div class="pe-section-header"><label>Product Image</label></div>
              <div class="pe-image-stage">
                ${primaryImg
                  ? `<img src="${esc(primaryImg)}" alt="${esc(draft.name)}" onerror="this.parentElement.innerHTML='<span class=muted>Image unavailable</span>'">`
                  : '<span class="muted">No image selected</span>'}
              </div>
              <div class="image-input-tools">
                <button type="button" class="button button-primary" id="pe-choose-img">Choose from Gallery</button>
                <button type="button" class="button button-light" id="pe-upload-img">Upload Image</button>
                <input type="file" id="pe-file-input" accept="image/*" hidden>
              </div>
              <div class="pe-gallery-strip" id="pe-gallery-strip">
                ${draft.images.map((imgUrl, idx) => `
                  <div class="pe-gallery-item ${idx === 0 ? 'active' : ''}" data-img-idx="${idx}" title="Click to set as main image">
                    <img src="${esc(imgUrl)}" alt="">
                    <button type="button" class="pe-gallery-remove" data-img-rem="${idx}" title="Remove image">×</button>
                  </div>
                `).join('')}
              </div>
            </div>

            <div>
              <div class="navigation-settings-fields" style="padding:0;margin-bottom:16px;">
                <label class="field"><span>Main Category *</span>
                  <select id="pe-cat" required>
                    <option value="">Select a main category</option>
                    ${categories.map((c) => `<option value="${esc(c.title)}" ${draft.main_category === c.title ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
                  </select>
                </label>
                <label class="field"><span>Subcategory *</span>
                  <select id="pe-sub" required></select>
                </label>
              </div>

              <div class="field" style="margin-bottom:16px;">
                <div class="pe-section-header">
                  <label for="pe-name">Product Name</label>
                  <button type="button" class="small-button" id="pe-edit-name-btn">Edit Name</button>
                </div>
                <input id="pe-name" type="text" value="${esc(draft.name)}" required>
              </div>

              <div class="navigation-settings-fields" style="padding:0;margin-bottom:16px;">
                <label class="field"><span>Main Category *</span>
                  <select id="pe-cat" required>
                    <option value="">Select a main category</option>
                    ${categories.map((c) => `<option value="${esc(c.title)}" ${draft.main_category === c.title ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
                  </select>
                </label>
                <label class="field"><span>Subcategory *</span>
                  <select id="pe-sub" required></select>
                </label>
              </div>

              <div class="field" style="margin-bottom:16px;">
                <div class="pe-section-header">
                  <label for="pe-desc">Product Description</label>
                  <button type="button" class="small-button" id="pe-edit-desc-btn">Edit Description</button>
                </div>
                <textarea id="pe-desc" rows="5">${esc(draft.detailed_description)}</textarea>
              </div>

              <div class="navigation-settings-fields" style="padding:0;margin-bottom:16px;">
                <label class="field"><span>Main Category *</span>
                  <select id="pe-cat" required>
                    <option value="">Select a main category</option>
                    ${categories.map((c) => `<option value="${esc(c.title)}" ${draft.main_category === c.title ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
                  </select>
                </label>
                <label class="field"><span>Subcategory *</span>
                  <select id="pe-sub" required></select>
                </label>
              </div>

              <div class="field" style="margin-bottom:16px;">
                <label for="pe-short">Short Description (optional)</label>
                <textarea id="pe-short" rows="2">${esc(draft.short_description)}</textarea>
              </div>

              <div style="margin-bottom:16px;">
                <div class="pe-section-header">
                  <h3>Key Features</h3>
                </div>
                <div id="pe-feature-list"></div>
              </div>

              <div class="navigation-settings-fields" style="padding:0;margin-top:12px;">
                <label class="field"><span>Price (optional)</span><input id="pe-price" value="${esc(draft.price)}"></label>
                <label class="field"><span>Status</span>
                  <select id="pe-status">
                    <option value="published" ${draft.status === 'published' ? 'selected' : ''}>Published</option>
                    <option value="draft" ${draft.status === 'draft' ? 'selected' : ''}>Draft / Unpublished</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div class="pe-footer-actions">
            <button type="button" class="button button-light" id="pe-cancel-btn">Cancel / Back</button>
            <button type="button" class="button button-primary" id="pe-save-preview-btn">Save &amp; Preview</button>
          </div>
        </div>
      `;

      const goBack = async () => {
        if (state.unsavedProductChanges) {
          const ok = await confirmDialog({
            title: 'Discard Unsaved Changes?',
            message: 'You have unsaved changes on this product. Are you sure you want to leave without saving?',
            recordName: draft.name,
            confirmText: 'Discard Changes',
            danger: true,
          });
          if (!ok) return;
        }
        state.unsavedProductChanges = false;
        state.activeProductSnapshot = null;
        renderSection('products');
      };

      $('pe-back').addEventListener('click', goBack);
      $('pe-cancel-btn').addEventListener('click', goBack);

      const syncSubcats = (selectedSub = '') => {
        const cat = categories.find((c) => c.title === draft.main_category);
        const subs = cat ? (cat.subcategories || []) : [];
        if (!draft.main_category) {
          $('pe-sub').innerHTML = '<option value="">Choose a main category first</option>';
        } else {
          $('pe-sub').innerHTML = '<option value="">Select a subcategory</option>' +
            subs.map((s) => `<option value="${esc(s.title)}" ${selectedSub === s.title ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
        }
      };
      syncSubcats(draft.subcategory);

      $('pe-cat').addEventListener('change', (e) => {
        draft.main_category = e.target.value;
        draft.subcategory = '';
        markDirty();
        syncSubcats('');
      });
      $('pe-sub').addEventListener('change', (e) => {
        draft.subcategory = e.target.value;
        markDirty();
      });

      $('pe-name').addEventListener('input', (e) => { draft.name = e.target.value; markDirty(); });
      $('pe-desc').addEventListener('input', (e) => { draft.detailed_description = e.target.value; markDirty(); });
      $('pe-short').addEventListener('input', (e) => { draft.short_description = e.target.value; markDirty(); });
      $('pe-price').addEventListener('input', (e) => { draft.price = e.target.value; markDirty(); });
      $('pe-status').addEventListener('change', (e) => { draft.status = e.target.value; markDirty(); });

      $('pe-edit-name-btn').addEventListener('click', () => { $('pe-name').focus(); $('pe-name').select(); });
      $('pe-edit-desc-btn').addEventListener('click', () => { $('pe-desc').focus(); });

      $('pe-choose-img').addEventListener('click', () => {
        openPicker((url) => {
          if (!draft.images.includes(url)) {
            draft.images.unshift(url);
          } else {
            draft.images = [url, ...draft.images.filter((u) => u !== url)];
          }
          markDirty();
          renderPage();
        });
      });

      $('pe-upload-img').addEventListener('click', () => $('pe-file-input').click());
      $('pe-file-input').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const dataUrl = await fileToDataUrl(file);
        const { item } = await api('/api/cms/media', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, dataUrl, folder: 'Products' }),
        });
        state.media = [];
        draft.images.unshift(item.url);
        markDirty();
        toast('Image uploaded');
        renderPage();
      });

      $('pe-gallery-strip').addEventListener('click', (e) => {
        const rem = e.target.closest('[data-img-rem]');
        if (rem) {
          e.stopPropagation();
          draft.images.splice(Number(rem.dataset.imgRem), 1);
          markDirty();
          return renderPage();
        }
        const item = e.target.closest('[data-img-idx]');
        if (item) {
          const idx = Number(item.dataset.imgIdx);
          if (idx > 0) {
            const [picked] = draft.images.splice(idx, 1);
            draft.images.unshift(picked);
            markDirty();
            renderPage();
          }
        }
      });

      mountBulletFeatureList($('pe-feature-list'), {
        initialFeatures: draft.key_features,
        defaultBlankCount: 3,
        onChange: (cleaned, rawItems) => {
          draft.key_features = rawItems;
          markDirty();
        },
      });

      $('pe-save-preview-btn').addEventListener('click', async () => {
        if (!draft.name.trim()) {
          notify({ type: 'warning', title: 'Validation Error', message: 'Product name is required.' });
          return $('pe-name').focus();
        }
        if (!draft.main_category) {
          notify({ type: 'warning', title: 'Validation Error', message: 'Main Category is required.' });
          return $('pe-cat').focus();
        }
        const validCat = categories.find((c) => c.title === draft.main_category);
        const validSub = validCat && (validCat.subcategories || []).find((s) => s.title === draft.subcategory);
        if (!draft.subcategory || !validSub) {
          notify({ type: 'warning', title: 'Validation Error', message: 'Please select a valid Subcategory for the selected Main Category.' });
          return $('pe-sub').focus();
        }
        if (addingFeature && $('pe-feat-new-input')?.value.trim()) {
          draft.key_features.push($('pe-feat-new-input').value.trim());
          addingFeature = false;
        }
        const cleanedFeatures = draft.key_features.map((f) => f.trim()).filter(Boolean);

        const catChanged = draft.main_category !== product.main_category || draft.subcategory !== product.subcategory;
        const ok = await confirmDialog({
          title: catChanged ? 'Update & Reassign Product?' : 'Save Product Changes?',
          message: catChanged
            ? `Save changes and move this product to ${draft.main_category} › ${draft.subcategory}?`
            : 'Save your updates to this product and open the preview page?',
          recordName: draft.name.trim(),
          confirmText: 'Save & Preview',
        });
        if (!ok) return;

        const saveBtn = $('pe-save-preview-btn');
        saveBtn.disabled = true;
        try {
          await api('/api/cms/products', {
            method: 'PUT',
            body: JSON.stringify({
              id: product.id,
              name: draft.name.trim(),
              main_category: draft.main_category,
              subcategory: draft.subcategory,
              status: draft.status,
              short_description: draft.short_description.trim(),
              detailed_description: draft.detailed_description.trim(),
              key_features: cleanedFeatures,
              images: draft.images,
              price: draft.price.trim(),
            }),
          });

          const nextPreviewHref = validSub?.slug ? `/${validSub.slug}` : '/services';
          state.unsavedProductChanges = false;
          state.activeProductSnapshot = null;
          toast('Product updated successfully.', 'success', 'Product Saved');
          window.open(`${nextPreviewHref}#${encodeURIComponent(product.slug)}`, '_blank');
          renderSection('products');
        } catch (err) {
          notify({ type: 'error', title: 'Unable to Save Product', message: err.message });
        } finally {
          saveBtn.disabled = false;
        }
      });
    };

    renderPage();
  }

  // ---------- 5. HEADER, FOOTER & MENU ----------
  async function renderNavigation(root) {
    const { settings } = await api('/api/cms/settings');
    const h = settings.header || {};
    const f = settings.footer || {};
    let menu = Array.isArray(settings.menu) ? settings.menu : [];
    let socials = Array.isArray(f.socials) ? f.socials : [];

    root.innerHTML = `
      <div class="page-intro">
        <div><h2>Header, footer and navigation</h2><p>Manage the shared website header, footer content, contact information, and menu links.</p></div>
        <button class="button button-primary" id="btn-save-nav">Save header and menu</button>
      </div>
      <div class="navigation-settings-form">
        <div class="panel">
          <div class="panel-heading"><h3>Header details</h3></div>
          <div class="navigation-settings-fields">
            <div class="field"><span>Header Logo</span><input type="hidden" id="nh-logo" value="${esc(h.logo || '')}"><div id="nh-logo-visual"></div></div>
            <label class="field"><span>Header phone number</span><input id="nh-phone" value="${esc(h.phone || '')}"></label>
            <label class="field"><span>WhatsApp number (country code included)</span><input id="nh-wa" value="${esc(h.whatsapp || '')}"></label>
            <label class="field"><span>Enquiry button label</span><input id="nh-enq-lbl" value="${esc(h.enquiryLabel || 'Get Enquiry')}"></label>
            <label class="field"><span>Enquiry button destination</span><input id="nh-enq-url" value="${esc(h.enquiryUrl || '/contact')}"></label>
          </div>
        </div>
        <div class="panel">
          <div class="panel-heading"><h3>Main menu</h3></div>
          <div id="menu-list" class="navigation-menu-items"></div>
          <button type="button" class="button button-light navigation-add-item" id="btn-add-menu">+ Add menu item</button>
        </div>
        <div class="panel">
          <div class="panel-heading"><h3>Footer brand and copyright</h3></div>
          <div class="navigation-settings-fields">
            <div class="field"><span>Footer Logo</span><input type="hidden" id="nf-logo" value="${esc(f.logo || '')}"><div id="nf-logo-visual"></div></div>
            <label class="field"><span>Copyright text</span><input id="nf-copy" value="${esc(f.copyright || '')}"></label>
            <label class="field full"><span>Footer description</span><textarea id="nf-desc">${esc(f.description || '')}</textarea></label>
          </div>
          <div class="panel-heading"><h3>Footer contact details</h3></div>
          <div class="navigation-settings-fields">
            <label class="field full"><span>Address</span><textarea id="nf-addr">${esc(f.address || '')}</textarea></label>
            <label class="field"><span>Phone number</span><input id="nf-phone" value="${esc(f.phone || '')}"></label>
            <label class="field"><span>Email address</span><input id="nf-email" value="${esc(f.email || '')}"></label>
          </div>
          <div class="panel-heading"><h3>Footer social links</h3></div>
          <div id="soc-list" class="footer-social-links"></div>
          <button type="button" class="button button-light navigation-add-item" id="btn-add-soc">Add social link</button>
        </div>
      </div>
    `;

    const drawMenu = () => {
      const renderItems = (arr, path = []) => arr.map((item, idx) => {
        const p = [...path, idx].join('.');
        return `
          <div class="navigation-menu-item">
            <div class="navigation-item-fields">
              <label class="field"><span>Menu label</span><input data-m="label" data-p="${p}" value="${esc(item.label)}"></label>
              <label class="field"><span>Destination URL</span><input data-m="url" data-p="${p}" value="${esc(item.url)}"></label>
              <label class="checkbox-field navigation-visibility"><input type="checkbox" data-mv="${p}" ${item.visible !== false ? 'checked' : ''}> Visible</label>
            </div>
            <div class="navigation-item-actions">
              <button type="button" class="small-button" data-ma="up" data-p="${p}">Move up</button>
              <button type="button" class="small-button" data-ma="down" data-p="${p}">Move down</button>
              <button type="button" class="small-button" data-ma="sub" data-p="${p}">Add submenu</button>
              <button type="button" class="small-button delete" data-ma="del" data-p="${p}">Remove</button>
            </div>
            ${Array.isArray(item.children) && item.children.length ? `<div class="navigation-children">${renderItems(item.children, [...path, idx])}</div>` : ''}
          </div>
        `;
      }).join('');
      $('menu-list').innerHTML = renderItems(menu);
    };

    const getListAt = (pathStr) => {
      const parts = pathStr.split('.').map(Number);
      const idx = parts.pop();
      let arr = menu;
      for (const i of parts) arr = arr[i].children;
      return { arr, idx };
    };

    const drawSocials = () => {
      $('soc-list').innerHTML = socials.map((s, i) => `
        <div class="footer-social-row">
          <div class="navigation-item-fields">
            <label class="field"><span>Social link label</span><input data-s="label" data-i="${i}" value="${esc(s.label)}"></label>
            <label class="field"><span>Destination URL</span><input data-s="url" data-i="${i}" value="${esc(s.url)}"></label>
          </div>
          <button type="button" class="small-button delete" data-sd="${i}">Remove social link</button>
        </div>
      `).join('');
    };

    drawMenu();
    drawSocials();

    mountVisualImageField($('nh-logo-visual'), {
      value: h.logo || '',
      folder: 'Website images',
      onChange: (u) => { $('nh-logo').value = u; },
    });
    mountVisualImageField($('nf-logo-visual'), {
      value: f.logo || '',
      folder: 'Website images',
      onChange: (u) => { $('nf-logo').value = u; },
    });
    $('btn-add-menu').addEventListener('click', () => { menu.push({ label: 'New link', url: '#', visible: true, children: [] }); drawMenu(); });
    $('btn-add-soc').addEventListener('click', () => { socials.push({ label: '', url: '' }); drawSocials(); });

    $('menu-list').addEventListener('input', (e) => {
      if (!e.target.dataset.m) return;
      const { arr, idx } = getListAt(e.target.dataset.p);
      arr[idx][e.target.dataset.m] = e.target.value;
    });
    $('menu-list').addEventListener('change', (e) => {
      if (!e.target.dataset.mv) return;
      const { arr, idx } = getListAt(e.target.dataset.mv);
      arr[idx].visible = e.target.checked;
    });
    $('menu-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ma]');
      if (!btn) return;
      const { arr, idx } = getListAt(btn.dataset.p);
      const act = btn.dataset.ma;
      if (act === 'up' && idx > 0) [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
      if (act === 'down' && idx < arr.length - 1) [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
      if (act === 'sub') { arr[idx].children = arr[idx].children || []; arr[idx].children.push({ label: 'Submenu item', url: '#', visible: true, children: [] }); }
      if (act === 'del') arr.splice(idx, 1);
      drawMenu();
    });

    $('soc-list').addEventListener('input', (e) => {
      if (e.target.dataset.s) socials[e.target.dataset.i][e.target.dataset.s] = e.target.value;
    });
    $('soc-list').addEventListener('click', (e) => {
      const d = e.target.closest('[data-sd]');
      if (d) { socials.splice(Number(d.dataset.sd), 1); drawSocials(); }
    });

    $('btn-save-nav').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Save Header, Footer & Menu?',
        message: 'Apply these navigation, header, and footer updates across the website?',
        confirmText: 'Save Changes',
      });
      if (!ok) return;
      const btn = $('btn-save-nav');
      btn.disabled = true;
      try {
        await Promise.all([
          api('/api/cms/settings', { method: 'PUT', body: JSON.stringify({ key: 'header', value: { logo: $('nh-logo').value, phone: $('nh-phone').value, whatsapp: $('nh-wa').value, enquiryLabel: $('nh-enq-lbl').value, enquiryUrl: $('nh-enq-url').value } }) }),
          api('/api/cms/settings', { method: 'PUT', body: JSON.stringify({ key: 'menu', value: menu }) }),
          api('/api/cms/settings', { method: 'PUT', body: JSON.stringify({ key: 'footer', value: { logo: $('nf-logo').value, description: $('nf-desc').value, copyright: $('nf-copy').value, address: $('nf-addr').value, phone: $('nf-phone').value, email: $('nf-email').value, socials } }) }),
        ]);
        toast('Changes saved successfully.', 'success', 'Navigation Updated');
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ---------- 6. ENQUIRIES ----------
  async function renderEnquiries(root) {
    const [enqRes, usrRes] = await Promise.all([api('/api/cms/enquiries'), api('/api/cms/users')]);
    state.enquiries = enqRes.enquiries || [];
    state.users = usrRes.users || [];

    root.innerHTML = `
      <div class="page-intro">
        <div><h2>Enquiries and leads</h2><p>Search and filter website leads, assign follow-ups, record internal notes, and export results.</p></div>
        <a class="button button-primary" href="/api/cms/enquiries?format=csv">Export CSV</a>
      </div>
      <div class="enquiry-filters">
        <label class="enquiry-filter enquiry-search"><span>Search</span><input id="eq-q" placeholder="Name, email, product, message..."></label>
        <label class="enquiry-filter"><span>Status</span><select id="eq-st"><option value="">All statuses</option><option>New</option><option>Pending</option><option>Resolved</option><option>Spam</option></select></label>
        <label class="enquiry-filter"><span>Spam</span><select id="eq-sp"><option value="all">All enquiries</option><option value="clean">Non-spam only</option><option value="spam">Spam only</option></select></label>
      </div>
      <div class="table-panel">
        <div class="table-scroll">
          <table class="enquiry-table">
            <thead><tr><th>CONTACT</th><th>PRODUCT</th><th>SOURCE</th><th>ASSIGNED TO</th><th>STATUS</th><th>RECEIVED</th><th style="text-align:right">ACTIONS</th></tr></thead>
            <tbody id="eq-tbody"></tbody>
          </table>
        </div>
      </div>
    `;

    const draw = () => {
      const q = $('eq-q').value.toLowerCase();
      const st = $('eq-st').value;
      const sp = $('eq-sp').value;
      const list = state.enquiries.filter((e) => {
        if (st && e.status !== st) return false;
        if (sp === 'clean' && e.is_spam) return false;
        if (sp === 'spam' && !e.is_spam) return false;
        if (q && !`${e.name} ${e.email} ${e.product} ${e.message}`.toLowerCase().includes(q)) return false;
        return true;
      });
      $('eq-tbody').innerHTML = list.map((e) => `
        <tr>
          <td><strong>${esc(e.name)}</strong><span class="enquiry-email">${esc(e.email || e.phone)}</span></td>
          <td>${esc(e.product || '—')}</td>
          <td><span class="enquiry-page-url">${esc(e.source || '/')}</span></td>
          <td>${esc(e.assigned_admin?.username || e.assigned_admin?.name || 'Unassigned')}</td>
          <td><span class="status ${esc((e.status || 'new').toLowerCase())}">${esc(e.status)}</span></td>
          <td>${fmtDate(e.created_at)}</td>
          <td>
            <div class="table-actions">
              <button class="small-button" data-eq-v="${e.id}">View</button>
              <button class="small-button" data-eq-sp="${e.id}">Mark spam</button>
              <button class="small-button delete" data-eq-dl="${e.id}">Delete</button>
            </div>
          </td>
        </tr>
      `).join('') || '<tr><td colspan="7" class="empty-state">No enquiries found.</td></tr>';
    };
    draw();
    ['eq-q', 'eq-st', 'eq-sp'].forEach((id) => $(id).addEventListener('input', draw));

    $('eq-tbody').addEventListener('click', async (e) => {
      const v = e.target.closest('[data-eq-v]');
      if (v) {
        const item = state.enquiries.find((x) => x.id === v.dataset.eqV);
        state.editingEnquiryId = item.id;
        $('enquiry-dialog-title').textContent = item.name;
        $('enquiry-detail-grid').innerHTML = `
          <div class="enquiry-detail-item"><span>Email</span><strong>${esc(item.email || '—')}</strong></div>
          <div class="enquiry-detail-item"><span>Phone</span><strong>${esc(item.phone || '—')}</strong></div>
          <div class="enquiry-detail-item"><span>Product</span><strong>${esc(item.product || '—')}</strong></div>
          <div class="enquiry-detail-item"><span>Source</span><strong>${esc(item.source || '/')}</strong></div>
          <div class="enquiry-detail-item" style="grid-column:1/-1;"><span>Message</span><strong>${esc(item.message || '—')}</strong></div>
        `;
        $('enq-modal-assigned').innerHTML = '<option value="">Unassigned</option>' + state.users.map((u) => `<option value="${u.id}">${esc(u.username || u.name)}</option>`).join('');
        $('enq-modal-status').value = item.status || 'New';
        $('enq-modal-assigned').value = item.assigned_to || '';
        $('enq-modal-notes').value = item.internal_notes || '';
        $('enquiry-dialog').showModal();
      }
      const sp = e.target.closest('[data-eq-sp]');
      if (sp) {
        const item = state.enquiries.find((x) => x.id === sp.dataset.eqSp);
        const ok = await confirmDialog({
          title: 'Mark Enquiry as Spam?',
          message: 'Move this enquiry to Spam?',
          recordName: item?.name || 'Enquiry',
          confirmText: 'Mark Spam',
          danger: true,
        });
        if (!ok) return;
        await api('/api/cms/enquiries', { method: 'PUT', body: JSON.stringify({ id: sp.dataset.eqSp, is_spam: true }) });
        toast('Enquiry marked as spam.', 'info');
        renderEnquiries(root);
      }
      const dl = e.target.closest('[data-eq-dl]');
      if (dl) {
        const item = state.enquiries.find((x) => x.id === dl.dataset.eqDl);
        const ok = await confirmDialog({
          title: 'Delete Enquiry?',
          message: 'Are you sure you want to permanently delete this enquiry? This action cannot be undone.',
          recordName: item?.name || 'Enquiry',
          confirmText: 'Delete Enquiry',
          danger: true,
        });
        if (!ok) return;
        await api(`/api/cms/enquiries?id=${encodeURIComponent(dl.dataset.eqDl)}`, { method: 'DELETE' });
        toast('Enquiry deleted successfully.');
        renderEnquiries(root);
      }
    });
  }

  $('enquiry-dialog-close').addEventListener('click', () => $('enquiry-dialog').close());
  $('enquiry-dialog-cancel').addEventListener('click', () => $('enquiry-dialog').close());
  $('enquiry-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/api/cms/enquiries', {
      method: 'PUT',
      body: JSON.stringify({
        id: state.editingEnquiryId,
        status: $('enq-modal-status').value,
        assigned_to: $('enq-modal-assigned').value || null,
        internal_notes: $('enq-modal-notes').value,
      }),
    });
    $('enquiry-dialog').close();
    toast('Enquiry updated');
    renderSection('enquiries');
  });

  // ---------- 7. SEO MANAGEMENT ----------
  async function renderSeo(root) {
    const data = await api('/api/cms/pages');
    state.pages = data.pages || [];
    root.innerHTML = `
      <div class="page-intro"><div><h2>SEO Management</h2><p>Manage SEO titles, meta descriptions, and search indexing across all pages.</p></div></div>
      <div class="table-panel">
        <div class="table-scroll">
          <table>
            <thead><tr><th>PAGE</th><th>SEO TITLE</th><th>META DESCRIPTION</th><th>INDEXING</th><th style="text-align:right">ACTION</th></tr></thead>
            <tbody>
              ${state.pages.map((p) => `
                <tr>
                  <td><strong>${esc(p.title)}</strong><div class="enquiry-email">/${esc(p.slug)}</div></td>
                  <td><input class="seo-t" data-id="${p.id}" value="${esc(p.seo_title || p.title)}" style="width:100%;padding:7px;border:1px solid #dfe5ec;border-radius:5px;"></td>
                  <td><input class="seo-d" data-id="${p.id}" value="${esc(p.meta_description || '')}" style="width:100%;padding:7px;border:1px solid #dfe5ec;border-radius:5px;"></td>
                  <td><select class="seo-r" data-id="${p.id}" style="padding:7px;border:1px solid #dfe5ec;border-radius:5px;"><option value="index, follow" ${p.robots !== 'noindex, nofollow' ? 'selected' : ''}>Index</option><option value="noindex, nofollow" ${p.robots === 'noindex, nofollow' ? 'selected' : ''}>Noindex</option></select></td>
                  <td style="text-align:right"><button class="small-button" data-save-seo="${p.id}">Save</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    root.querySelectorAll('[data-save-seo]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.saveSeo;
      const pg = state.pages.find((x) => x.id === id);
      const ok = await confirmDialog({
        title: 'Save SEO Metadata?',
        message: 'Update the SEO title, meta description, and indexing settings for this page?',
        recordName: pg ? `${pg.title} (/${pg.slug})` : 'Page',
        confirmText: 'Save SEO',
      });
      if (!ok) return;
      b.disabled = true;
      try {
        await api('/api/cms/pages', {
          method: 'PUT',
          body: JSON.stringify({
            id,
            seo_title: root.querySelector(`.seo-t[data-id="${id}"]`).value.trim(),
            meta_description: root.querySelector(`.seo-d[data-id="${id}"]`).value.trim(),
            robots: root.querySelector(`.seo-r[data-id="${id}"]`).value,
          }),
        });
        toast('SEO settings saved successfully.');
      } finally {
        b.disabled = false;
      }
    }));
  }

  // ---------- 8. USERS & ROLES ----------
  async function renderUsers(root) {
    const data = await api('/api/cms/users');
    state.users = data.users || [];
    root.innerHTML = `
      <div class="page-intro">
        <div><h2>Users and roles</h2><p>Super Admins manage everything, including users, permissions, settings, enquiries and media. Editors manage pages, products, navigation and SEO.</p></div>
        <button class="button button-primary" id="btn-add-user">+ Add user</button>
      </div>
      <div class="table-panel">
        <div class="table-scroll">
          <table>
            <thead><tr><th>NAME</th><th>USERNAME</th><th>EMAIL</th><th>ROLE</th><th>ACCESS</th><th style="text-align:right">ACTIONS</th></tr></thead>
            <tbody id="usr-tbody">
              ${state.users.map((u) => `
                <tr>
                  <td><strong>${esc(u.name)}</strong></td>
                  <td>${esc(u.username || '—')}</td>
                  <td>${esc(u.email)}</td>
                  <td><span class="status">${esc(u.role === 'super_admin' ? 'Super Admin' : u.role)}</span></td>
                  <td>${u.is_active ? 'Active' : 'Inactive'}</td>
                  <td>
                    <div class="table-actions">
                      <button class="small-button" data-edit-u="${u.id}">Edit</button>
                      ${u.id === state.user?.id ? '' : `<button class="small-button delete" data-del-u="${u.id}">Delete</button>`}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const openUserModal = (u = null) => {
      openRecordDialog({
        eyebrow: 'ACCESS CONTROL',
        title: u ? 'Edit user' : 'Add user',
        fieldsHtml: `
          <label class="field"><span>Full name</span><input id="f-uname" required value="${esc(u?.name || '')}"></label>
          <label class="field"><span>Username</span><input id="f-uuser" required value="${esc(u?.username || '')}"></label>
          <label class="field"><span>Email</span><input id="f-uemail" type="email" required value="${esc(u?.email || '')}"></label>
          <label class="field"><span>Role</span><select id="f-urole"><option value="super_admin" ${u?.role === 'super_admin' ? 'selected' : ''}>Super Admin</option><option value="admin" ${u?.role === 'admin' ? 'selected' : ''}>Admin</option><option value="editor" ${u?.role === 'editor' ? 'selected' : ''}>Editor</option><option value="viewer" ${u?.role === 'viewer' ? 'selected' : ''}>Read-only</option></select></label>
          <label class="field full"><span>Password ${u ? '(leave blank to keep current)' : '(min 6 chars)'}</span><input id="f-upass" type="password"></label>
          <label class="checkbox-field full"><input id="f-uact" type="checkbox" ${!u || u.is_active ? 'checked' : ''}> Active</label>
        `,
        onSave: async () => {
          const uname = $('f-uname').value.trim();
          const uuser = $('f-uuser').value.trim();
          const ok = await confirmDialog({
            title: u ? 'Update User?' : 'Create User?',
            message: u ? 'Save changes to this admin user account?' : 'Create this new admin user account?',
            recordName: `${uname} (${uuser})`,
            confirmText: u ? 'Save User' : 'Create User',
          });
          if (!ok) return;
          await api('/api/cms/users', {
            method: u ? 'PUT' : 'POST',
            body: JSON.stringify({
              id: u?.id,
              name: uname,
              username: uuser,
              email: $('f-uemail').value.trim(),
              role: $('f-urole').value,
              password: $('f-upass').value,
              is_active: $('f-uact').checked,
            }),
          });
          toast(u ? 'User updated successfully.' : 'User created successfully.');
          renderUsers(root);
        },
      });
    };

    $('btn-add-user').addEventListener('click', () => openUserModal(null));
    $('usr-tbody').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-edit-u]');
      if (ed) return openUserModal(state.users.find((x) => x.id === ed.dataset.editU));
      const dl = e.target.closest('[data-del-u]');
      if (dl) {
        const usr = state.users.find((x) => x.id === dl.dataset.delU);
        const ok = await confirmDialog({
          title: 'Delete User?',
          message: 'Are you sure you want to delete this user? They will immediately lose access to the CMS.',
          recordName: usr ? `${usr.name} (${usr.username})` : 'User',
          confirmText: 'Delete User',
          danger: true,
        });
        if (!ok) return;
        await api(`/api/cms/users?id=${encodeURIComponent(dl.dataset.delU)}`, { method: 'DELETE' });
        toast('User deleted successfully.');
        renderUsers(root);
      }
    });
  }

  // ---------- 9. WEBSITE SETTINGS ----------
  async function renderSettings(root) {
    const { settings } = await api('/api/cms/settings');
    const w = settings.website || {};
    root.innerHTML = `
      <div class="page-intro">
        <div><h2>Website Settings</h2><p>Global website name, notification email, and analytics configuration.</p></div>
        <button class="button button-primary" id="btn-save-set">Save settings</button>
      </div>
      <div class="panel">
        <div class="navigation-settings-fields">
          <label class="field"><span>Site name</span><input id="ws-name" value="${esc(w.siteName || 'Danfrost Private Limited')}"></label>
          <label class="field"><span>Default notification email</span><input id="ws-email" value="${esc(w.notifyEmail || 'rohtash@danfrost.in')}"></label>
          <label class="field full"><span>Google Analytics / Tag ID</span><input id="ws-ga" value="${esc(w.gaId || '')}" placeholder="G-XXXXXXXXXX"></label>
        </div>
      </div>
    `;
    $('btn-save-set').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Save Website Settings?',
        message: 'Save these global website settings?',
        confirmText: 'Save Settings',
      });
      if (!ok) return;
      const btn = $('btn-save-set');
      btn.disabled = true;
      try {
        await api('/api/cms/settings', {
          method: 'PUT',
          body: JSON.stringify({ key: 'website', value: { siteName: $('ws-name').value.trim(), notifyEmail: $('ws-email').value.trim(), gaId: $('ws-ga').value.trim() } }),
        });
        toast('Changes saved successfully.', 'success', 'Settings Saved');
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ---------- INIT ----------
  (async function init() {
    try {
      const res = await fetch('/api/admin/me');
      if (!res.ok) return showLogin();
      const data = await res.json();
      showApp(data.admin, data.session);
    } catch {
      showLogin();
    }
  })();
})();
