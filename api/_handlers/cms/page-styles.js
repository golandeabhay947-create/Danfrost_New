const fs = require('fs');
const path = require('path');
const { requireAdmin } = require('../../_lib/auth');

/**
 * Extracts <style> blocks and <link rel="stylesheet"> hrefs from <slug>.html
 * so the CMS iframe page editor renders the real website page styling.
 */
module.exports = async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const slug = String(req.query?.slug || '').replace(/[^a-z0-9-_]/gi, '');
  if (!slug) {
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    return res.status(200).end('');
  }

  const rootDir = path.resolve(__dirname, '../../..');
  const htmlPath = path.join(rootDir, `${slug}.html`);
  if (!htmlPath.startsWith(rootDir) || !fs.existsSync(htmlPath)) {
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    return res.status(200).end('');
  }

  const html = fs.readFileSync(htmlPath, 'utf8');
  const chunks = [];

  // Collect external local stylesheets referenced by the page
  const linkMatches = html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi);
  for (const m of linkMatches) {
    const href = m[1];
    if (href.startsWith('http://') || href.startsWith('https://')) continue;
    const cleanRel = href.replace(/^\.?\//, '');
    const cssPath = path.join(rootDir, cleanRel);
    if (cssPath.startsWith(rootDir) && fs.existsSync(cssPath)) {
      chunks.push(fs.readFileSync(cssPath, 'utf8'));
    }
  }

  // Collect inline <style> blocks
  const styleMatches = html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi);
  for (const m of styleMatches) {
    if (m[1].trim()) chunks.push(m[1]);
  }

  res.setHeader('Content-Type', 'text/css; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).end(chunks.join('\n\n'));
};
