(function () {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '').replace(/\.html$/, '');
  const slug = path || 'index';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 1. Load dynamic page content & SEO metadata from Supabase
  fetch(`/api/cms/pages?slug=${encodeURIComponent(slug)}&public=1`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      const page = data && data.page;
      if (!page) return;

      if (page.seo_title || page.title) {
        document.title = page.seo_title || page.title;
      }
      if (page.meta_description) {
        let meta = document.querySelector('meta[name="description"]');
        if (!meta) {
          meta = document.createElement('meta');
          meta.name = 'description';
          document.head.appendChild(meta);
        }
        meta.content = page.meta_description;
      }

      const mainRoot = document.getElementById('cms-page-content');
      if (mainRoot && page.body_html) {
        mainRoot.innerHTML = page.body_html;
      }
    })
    .catch(() => {});

  // 2. Load shared header/footer/settings & sync product sections on category pages
  Promise.all([
    fetch('/api/cms/settings').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    document.querySelectorAll('.product-section').length
      ? fetch('/api/cms/products?public=1').then((r) => (r.ok ? r.json() : null)).catch(() => null)
      : Promise.resolve(null),
  ]).then(([setRes, prodRes]) => {
    const s = setRes && setRes.settings;
    if (s) {
      if (s.header?.logo) {
        const logo = document.querySelector('.header-logo');
        if (logo) logo.src = s.header.logo;
      }
      if (s.footer) {
        const fLogo = document.querySelector('footer img');
        if (fLogo && s.footer.logo) fLogo.src = s.footer.logo;
      }
    }

    const sections = Array.from(document.querySelectorAll('.product-section'));
    const products = prodRes && Array.isArray(prodRes.products) ? prodRes.products : [];
    const categories = (s && Array.isArray(s.categories)) ? s.categories : [];

    if (sections.length && products.length) {
      // Find matching subcategory title(s) for this page slug
      const matchingSubs = new Set();
      for (const cat of categories) {
        for (const sub of cat.subcategories || []) {
          if (sub.slug === slug) matchingSubs.add(sub.title);
        }
      }

      const pageProducts = products.filter((p) => {
        if (matchingSubs.size) return matchingSubs.has(p.subcategory);
        return p.slug && p.slug.startsWith(`${slug}-`);
      });

      const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const matchedIds = new Set();

      sections.forEach((sec) => {
        const h2 = sec.querySelector('.product-content h2');
        const currentTitle = h2 ? h2.textContent.trim() : '';
        const match = pageProducts.find((p) => norm(p.name) === norm(currentTitle) || (p.slug && sec.id === p.slug));
        if (!match) {
          // Hide static product if it was moved to another subcategory or deleted in CMS
          sec.style.display = 'none';
          return;
        }
        matchedIds.add(match.id);
        sec.id = match.slug;

        if (h2) h2.textContent = match.name;
        const imgEl = sec.querySelector('.product-image img');
        if (imgEl && Array.isArray(match.images) && match.images[0]) {
          imgEl.src = match.images[0];
          imgEl.alt = match.name;
        }
        const pEl = sec.querySelector('.product-content > p');
        if (pEl && (match.detailed_description || match.short_description)) {
          pEl.textContent = match.detailed_description || match.short_description;
        }
        const ulEl = sec.querySelector('.product-content ul');
        if (ulEl && Array.isArray(match.key_features) && match.key_features.length) {
          ulEl.innerHTML = match.key_features.map((f) => `<li>${esc(f)}</li>`).join('');
        }
      });

      // Append any newly added CMS products for this subcategory
      const extra = pageProducts.filter((p) => !matchedIds.has(p.id));
      const lastSection = sections[sections.length - 1];
      if (extra.length && lastSection && lastSection.parentNode) {
        for (const prod of extra) {
          const sec = document.createElement('section');
          sec.className = 'product-section';
          sec.id = prod.slug;
          const img = (Array.isArray(prod.images) && prod.images[0]) || '/images/danfrost_header_logo.png';
          const feats = Array.isArray(prod.key_features) ? prod.key_features : [];
          sec.innerHTML = `
            <div class="product-container">
              <div class="product-image"><img src="${esc(img)}" alt="${esc(prod.name)}"></div>
              <div class="product-content">
                <h2>${esc(prod.name)}</h2>
                <p>${esc(prod.detailed_description || prod.short_description || '')}</p>
                ${feats.length ? `<h3>Key Features</h3><ul>${feats.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
                <div class="product-actions">
                  <button onclick="window.open('https://wa.me/919811308829?text=Hello,%20I%E2%80%99m%20interested%20in%20${encodeURIComponent(prod.name)}.%20Please%20share%20details.', '_blank')" class="btn-whatsapp">WhatsApp</button>
                  <button onclick="window.location.href='/contact'" class="btn-contact">Contact Us</button>
                </div>
              </div>
            </div>
          `;
          lastSection.parentNode.insertBefore(sec, lastSection.nextSibling);
        }
      }

      if (window.location.hash) {
        const target = document.getElementById(window.location.hash.slice(1));
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  });

  // 3. Global Admin-Only Navigation Bar (verified via /api/admin/me, never flashes for normal visitors)
  const VALID_SECTIONS = {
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

  function removeAdminBar() {
    document.body.classList.remove('df-admin-mode');
    const existing = document.getElementById('danfrost-admin-controls');
    if (existing) existing.remove();
  }

  fetch('/api/admin/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data || !data.ok || !data.admin) return;
      if (document.getElementById('danfrost-admin-controls')) return;

      const headerInner = document.querySelector('.main-header .header-inner');
      if (!headerInner) return;

      let sourceSection = null;
      let sourceLabel = null;
      try {
        const raw = localStorage.getItem('danfrost_admin_source');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.section && VALID_SECTIONS[parsed.section] && parsed.section !== 'dashboard') {
            sourceSection = parsed.section;
            sourceLabel = VALID_SECTIONS[parsed.section];
          }
        }
      } catch {}

      document.body.classList.add('df-admin-mode');

      const style = document.createElement('style');
      style.textContent = `
        body.df-admin-mode .main-header .header-inner {
          max-width: 100% !important;
          flex-wrap: nowrap !important;
          padding: 8px 24px !important;
          gap: 12px;
        }
        body.df-admin-mode .main-header .site-navigation {
          margin-left: auto !important;
          flex-shrink: 1;
          min-width: 0;
        }
        body.df-admin-mode .main-header .menu {
          gap: 16px !important;
        }
        body.df-admin-mode .main-header .menu > li > a {
          padding: 8px 10px !important;
        }
        #danfrost-admin-controls {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 4px;
          margin-left: 16px;
          padding: 6px 10px 7px;
          background: #f4f9ff;
          border: 1px dashed #9cc8e8;
          border-radius: 9px;
          flex-shrink: 0;
          position: relative;
          font-family: Inter, "Segoe UI", Arial, sans-serif;
        }
        #danfrost-admin-controls .df-am-pill {
          font-size: 9.5px;
          font-weight: 700;
          letter-spacing: 0.07em;
          text-transform: uppercase;
          color: #0078B8;
          line-height: 1;
          white-space: nowrap;
        }
        #danfrost-admin-controls .df-am-inline {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        #danfrost-admin-controls .df-am-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 30px;
          padding: 0 11px;
          border-radius: 6px;
          text-decoration: none;
          font-weight: 600;
          font-size: 11.5px;
          white-space: nowrap;
          transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease;
        }
        #danfrost-admin-controls .df-am-btn.primary {
          background: #0078B8;
          color: #fff;
          border: 1px solid #0078B8;
        }
        #danfrost-admin-controls .df-am-btn.primary:hover {
          background: #005f91;
          border-color: #005f91;
        }
        #danfrost-admin-controls .df-am-btn.secondary {
          background: #fff;
          color: #0078B8;
          border: 1px solid #6db3db;
        }
        #danfrost-admin-controls .df-am-btn.secondary:hover {
          background: #e8f4fc;
          border-color: #0078B8;
        }
        #danfrost-admin-controls .df-am-dropdown-wrap {
          display: none;
          position: relative;
        }
        #danfrost-admin-controls .df-am-toggle {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 34px;
          padding: 0 11px;
          border-radius: 6px;
          border: 1px solid #172b4d;
          background: #172b4d;
          color: #fff;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
        }
        #danfrost-admin-controls .df-am-menu {
          position: absolute;
          top: calc(100% + 6px);
          right: 0;
          min-width: 230px;
          background: #fff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
          padding: 6px;
          display: none;
          flex-direction: column;
          gap: 4px;
          z-index: 2000;
        }
        #danfrost-admin-controls .df-am-menu.open { display: flex; }
        #danfrost-admin-controls .df-am-menu a {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 10px;
          border-radius: 6px;
          text-decoration: none;
          color: #172b4d;
          font-size: 12.5px;
          font-weight: 600;
        }
        #danfrost-admin-controls .df-am-menu a:hover { background: #edf5fc; color: #1769aa; }
        @media (max-width: 1180px) {
          #danfrost-admin-controls { padding: 0; border: 0; background: transparent; }
          #danfrost-admin-controls .df-am-inline,
          #danfrost-admin-controls .df-am-pill { display: none; }
          #danfrost-admin-controls .df-am-dropdown-wrap { display: block; }
        }
        @media (max-width: 992px) {
          #danfrost-admin-controls { margin-left: auto; margin-right: 10px; order: 2; }
          .menu-toggle { order: 3; }
        }
      `;
      document.head.appendChild(style);

      const dashIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>';
      const backIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';

      const controls = document.createElement('div');
      controls.id = 'danfrost-admin-controls';
      controls.setAttribute('role', 'region');
      controls.setAttribute('aria-label', 'Admin Navigation');
      controls.innerHTML = `
        <span class="df-am-pill">ADMIN MODE</span>
        <div class="df-am-inline">
          <a class="df-am-btn primary" href="/admin">${dashIcon}<span>Back to Dashboard</span></a>
          ${sourceSection ? `<a class="df-am-btn secondary" href="/admin?section=${encodeURIComponent(sourceSection)}">${backIcon}<span>${esc(sourceLabel)}</span></a>` : ''}
        </div>
        <div class="df-am-dropdown-wrap">
          <button type="button" class="df-am-toggle" aria-expanded="false">${dashIcon}<span>Admin Mode ▾</span></button>
          <div class="df-am-menu">
            <a href="/admin">${dashIcon}<span>Back to Dashboard</span></a>
            ${sourceSection ? `<a href="/admin?section=${encodeURIComponent(sourceSection)}">${backIcon}<span>${esc(sourceLabel)}</span></a>` : ''}
          </div>
        </div>
      `;

      headerInner.appendChild(controls);

      const toggleBtn = controls.querySelector('.df-am-toggle');
      const menuEl = controls.querySelector('.df-am-menu');
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = menuEl.classList.toggle('open');
        toggleBtn.setAttribute('aria-expanded', String(isOpen));
      });
      document.addEventListener('click', () => {
        menuEl.classList.remove('open');
        toggleBtn.setAttribute('aria-expanded', 'false');
      });
    })
    .catch(() => {});

  window.addEventListener('storage', (e) => {
    if (e.key === 'danfrost_auth_event' && e.newValue) {
      try {
        const ev = JSON.parse(e.newValue);
        if (ev.type === 'logout' || ev.type === 'expired') {
          removeAdminBar();
        }
      } catch {}
    }
  });
})();
