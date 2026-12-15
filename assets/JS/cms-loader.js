(function () {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '').replace(/\.html$/, '');
  const slug = path || 'index';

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

      // Replace main content between </header> and <footer> when edited in CMS
      if (page.body_html) {
        const mainRoot = document.getElementById('cms-page-content');
        if (mainRoot) {
          mainRoot.innerHTML = page.body_html;
        }
      }
    })
    .catch(() => {});

  // 2. Load shared header/footer/settings from Supabase
  fetch('/api/cms/settings')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      const s = data && data.settings;
      if (!s) return;

      if (s.header?.logo) {
        const logo = document.querySelector('.header-logo');
        if (logo) logo.src = s.header.logo;
      }
      if (s.footer) {
        const fLogo = document.querySelector('footer img');
        if (fLogo && s.footer.logo) fLogo.src = s.footer.logo;
      }
    })
    .catch(() => {});
})();
