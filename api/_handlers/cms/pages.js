const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, verifyAdminSession, logActivity, readJsonBody } = require('../../_lib/auth');

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set(['api', 'admin', 'assets', 'images']);

function validateSlug(raw) {
  const slug = String(raw || '').trim().toLowerCase();
  if (!slug || !SLUG_REGEX.test(slug)) {
    return { error: 'URL slug must contain only lowercase letters, numbers, and hyphens (e.g. my-new-page).' };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { error: `The slug "${slug}" is reserved and cannot be used.` };
  }
  return { slug };
}

module.exports = async function handler(req, res) {
  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const slug = req.query?.slug ? String(req.query.slug).trim() : '';
      const id = req.query?.id ? String(req.query.id).trim() : '';

      // Public read for a specific page by slug (allows authorized admins to preview drafts)
      if (slug && req.query?.public === '1') {
        const isAdmin = Boolean(await verifyAdminSession(req, null, { touch: false }));
        let q = supabase
          .from('pages')
          .select('id, slug, title, status, meta_description, seo_title, canonical_url, robots, og_title, og_description, og_image, og_image_alt, structured_data, body_html, updated_at')
          .eq('slug', slug);

        if (!isAdmin) {
          q = q.eq('status', 'published');
        }

        const { data: page, error } = await q.maybeSingle();
        if (error) return res.status(500).json({ error: error.message });
        if (!page) return res.status(404).json({ error: 'Page not found' });
        return res.status(200).json({ page });
      }

      const admin = await requireAdmin(req, res);
      if (!admin) return;

      if (id || slug) {
        let q = supabase.from('pages').select('*');
        q = id ? q.eq('id', id) : q.eq('slug', slug);
        const { data: page, error } = await q.maybeSingle();
        if (error) return res.status(500).json({ error: error.message });
        if (!page) return res.status(404).json({ error: 'Page not found' });
        return res.status(200).json({ page });
      }

      const { data: pages, error } = await supabase
        .from('pages')
        .select('id, slug, title, status, seo_title, meta_description, canonical_url, robots, og_title, og_description, og_image, og_image_alt, updated_at')
        .order('slug', { ascending: true });

      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ pages: pages || [] });
    }

    const admin = await requireAdmin(req, res, ['super_admin', 'admin', 'editor']);
    if (!admin) return;

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      if (!title) {
        return res.status(400).json({ error: 'Page title is required.' });
      }

      const { slug, error: slugErr } = validateSlug(body.slug);
      if (slugErr) return res.status(400).json({ error: slugErr });

      const { data: dup } = await supabase.from('pages').select('id').eq('slug', slug).maybeSingle();
      if (dup) {
        return res.status(409).json({ error: `A page with URL slug "${slug}" already exists.` });
      }

      const { data, error } = await supabase
        .from('pages')
        .insert({
          slug,
          title,
          status: body.status === 'draft' ? 'draft' : 'published',
          seo_title: body.seo_title || title,
          meta_description: body.meta_description || '',
          canonical_url: body.canonical_url || `https://danfrost.in/${slug === 'index' ? '' : slug}`,
          robots: body.robots || 'index, follow',
          og_title: body.og_title || '',
          og_description: body.og_description || '',
          og_image: body.og_image || '',
          og_image_alt: body.og_image_alt || '',
          structured_data: body.structured_data || '',
          body_html: body.body_html || `<section class="page-section"><div class="container"><h1>${title}</h1><p>Edit this page content in the CMS.</p></div></section>`,
          updated_by: admin.sub,
          updated_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, body.is_clone ? 'cloned page' : 'created page', slug);
      return res.status(201).json({ page: data });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      if (!body.id) return res.status(400).json({ error: 'Page id is required.' });

      if (body.slug !== undefined) {
        const { slug, error: slugErr } = validateSlug(body.slug);
        if (slugErr) return res.status(400).json({ error: slugErr });
        const { data: dup } = await supabase
          .from('pages')
          .select('id')
          .eq('slug', slug)
          .neq('id', body.id)
          .maybeSingle();
        if (dup) {
          return res.status(409).json({ error: `A page with URL slug "${slug}" already exists.` });
        }
        body.slug = slug;
      }

      const updates = {
        updated_by: admin.sub,
        updated_at: new Date().toISOString(),
      };
      const fields = [
        'slug', 'title', 'status', 'seo_title', 'meta_description',
        'canonical_url', 'robots', 'og_title', 'og_description',
        'og_image', 'og_image_alt', 'structured_data', 'body_html',
      ];
      for (const f of fields) {
        if (body[f] !== undefined) updates[f] = body[f];
      }

      const { data, error } = await supabase
        .from('pages')
        .update(updates)
        .eq('id', body.id)
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'updated page', data.slug);
      return res.status(200).json({ page: data });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || (await readJsonBody(req))?.id;
      if (!id) return res.status(400).json({ error: 'Page id is required.' });

      const { data: existing } = await supabase.from('pages').select('slug').eq('id', id).maybeSingle();
      const { error } = await supabase.from('pages').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });

      await logActivity(supabase, admin, 'deleted page', existing?.slug || id);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
