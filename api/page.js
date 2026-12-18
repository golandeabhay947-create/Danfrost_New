const { getSupabaseAdmin } = require('./_lib/supabase');
const { verifyAdminSession } = require('./_lib/auth');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function render404(res, slug) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page Not Found | Danfrost</title>
  <link rel="stylesheet" href="/assets/css/header.css">
  <style>
    body { margin: 0; font-family: Inter, "Segoe UI", Arial, sans-serif; color: #1e293b; background: #f8fafc; }
    .not-found { max-width: 640px; margin: 90px auto; padding: 40px 28px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; text-align: center; }
    .not-found h1 { font-size: 42px; margin: 0 0 8px; color: #172b4d; }
    .not-found p { color: #64748b; margin: 0 0 22px; }
    .not-found a { display: inline-block; padding: 10px 20px; background: #1769aa; color: #fff; border-radius: 6px; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <div class="not-found">
    <h1>404</h1>
    <p>The page <strong>/${esc(slug)}</strong> could not be found or is not published yet.</p>
    <a href="/">Back to Home</a>
  </div>
</body>
</html>`);
}

function renderMenuItems(items = []) {
  return items
    .filter((m) => m && m.visible !== false)
    .map((m) => {
      const hasKids = Array.isArray(m.children) && m.children.some((c) => c && c.visible !== false);
      return `<li${hasKids ? ' class="has-dropdown"' : ''}>
        <a href="${esc(m.url || '#')}">${esc(m.label)}</a>
        ${hasKids ? `<ul class="sub-menu">${renderMenuItems(m.children)}</ul>` : ''}
      </li>`;
    })
    .join('');
}

module.exports = async function handler(req, res) {
  const rawSlug = String(req.query?.slug || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  const slug = rawSlug || 'index';

  try {
    const supabase = getSupabaseAdmin();
    const isAdmin = Boolean(await verifyAdminSession(req, null, { touch: false }));

    const [{ data: page, error }, { data: settingsRows }] = await Promise.all([
      supabase.from('pages').select('*').eq('slug', slug).maybeSingle(),
      supabase.from('site_settings').select('key, value').in('key', ['header', 'footer', 'menu']),
    ]);

    if (error) {
      res.statusCode = 500;
      return res.end('Server error');
    }

    if (!page || (page.status !== 'published' && !isAdmin)) {
      return render404(res, slug);
    }

    const settings = {};
    for (const row of settingsRows || []) settings[row.key] = row.value;
    const h = settings.header || {};
    const f = settings.footer || {};
    const menu = Array.isArray(settings.menu) ? settings.menu : [];

    const seoTitle = page.seo_title || page.title || 'Danfrost';
    const metaDesc = page.meta_description || '';
    const canonical = page.canonical_url || '';
    const robots = page.robots || 'index, follow';

    const draftBanner = page.status !== 'published'
      ? `<div style="background:#fff8df;border-bottom:1px solid #f1d78d;color:#70591b;padding:8px 16px;text-align:center;font-size:13px;">
          <strong>Draft Preview:</strong> This page is currently a draft and is only visible to signed-in admins.
        </div>`
      : '';

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(seoTitle)}</title>
  ${metaDesc ? `<meta name="description" content="${esc(metaDesc)}">` : ''}
  <meta name="robots" content="${esc(robots)}">
  ${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
  ${page.og_title ? `<meta property="og:title" content="${esc(page.og_title)}">` : ''}
  ${page.og_description ? `<meta property="og:description" content="${esc(page.og_description)}">` : ''}
  ${page.og_image ? `<meta property="og:image" content="${esc(page.og_image)}">` : ''}
  ${page.og_image_alt ? `<meta property="og:image:alt" content="${esc(page.og_image_alt)}">` : ''}
  ${page.structured_data ? `<script type="application/ld+json">${String(page.structured_data).replace(/<\/script/gi, '<\\/script')}</script>` : ''}
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/header.css">
  <link rel="stylesheet" href="/assets/css/responsive.css">
  <script src="/assets/JS/cms-loader.js" defer></script>
  <style>
    body { margin: 0; font-family: Inter, "Segoe UI", Arial, sans-serif; color: #1f2937; background: #fff; }
    #cms-page-content { max-width: 1180px; margin: 0 auto; padding: 36px 20px; min-height: 55vh; }
    #cms-page-content img { max-width: 100%; height: auto; }
  </style>
</head>
<body>
  ${draftBanner}
  <header class="main-header">
    <div class="header-inner">
      <div class="site-branding">
        <a href="/" class="custom-logo-link">
          <img src="${esc(h.logo || '/images/danfrost_header_logo.png')}" alt="Danfrost Logo" class="header-logo">
        </a>
      </div>
      <nav class="site-navigation" aria-label="Main menu">
        <ul class="menu">
          ${renderMenuItems(menu)}
        </ul>
      </nav>
    </div>
  </header>

  <main id="cms-page-content">${page.body_html || ''}</main>

  <footer class="main-footer" style="background:#0f2444;color:#cbd5e1;padding:40px 20px;margin-top:40px;">
    <div style="max-width:1180px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:24px;">
      <div>
        <img src="${esc(f.logo || '/images/Danfrost-footer-logo.png')}" alt="Danfrost" style="max-height:48px;background:#fff;padding:4px 8px;border-radius:6px;">
        <p style="margin-top:12px;font-size:13px;line-height:1.6;">${esc(f.description || '')}</p>
      </div>
      <div>
        <h4 style="color:#fff;margin-top:0;">Contact</h4>
        <p style="font-size:13px;line-height:1.6;">${esc(f.address || '')}</p>
        ${f.phone ? `<p style="font-size:13px;">Phone: ${esc(f.phone)}</p>` : ''}
        ${f.email ? `<p style="font-size:13px;">Email: ${esc(f.email)}</p>` : ''}
      </div>
    </div>
    <div style="max-width:1180px;margin:24px auto 0;padding-top:16px;border-top:1px solid rgba(255,255,255,0.1);font-size:12px;">
      ${esc(f.copyright || '© 2025 Danfrost Private Limited. All Rights Reserved.')}
    </div>
  </footer>
</body>
</html>`;

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(html);
  } catch (err) {
    res.statusCode = 500;
    return res.end(err.message || 'Server error');
  }
};
