const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, verifyAdminRequest, logActivity, readJsonBody } = require('../../_lib/auth');

function toSlug(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

module.exports = async function handler(req, res) {
  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const isPublic = req.query?.public === '1';
      if (!isPublic) {
        const admin = requireAdmin(req, res);
        if (!admin) return;
      }

      let q = supabase.from('products').select('*').order('created_at', { ascending: false });
      if (isPublic) q = q.eq('status', 'published');

      const { data, error } = await q;
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ products: data || [] });
    }

    const admin = requireAdmin(req, res, ['super_admin', 'admin', 'editor']);
    if (!admin) return;

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Product name is required.' });

      const slug = body.slug ? toSlug(body.slug) : `${toSlug(name)}-${Date.now().toString(36)}`;
      const { data, error } = await supabase
        .from('products')
        .insert({
          name,
          slug,
          main_category: body.main_category || '',
          subcategory: body.subcategory || '',
          status: body.status === 'published' ? 'published' : 'draft',
          short_description: body.short_description || '',
          detailed_description: body.detailed_description || '',
          key_features: Array.isArray(body.key_features) ? body.key_features : [],
          images: Array.isArray(body.images) ? body.images : [],
          price: body.price || '',
          updated_by: admin.sub,
          updated_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'added product', data.name);
      return res.status(201).json({ product: data });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      if (!body.id) return res.status(400).json({ error: 'Product id is required.' });

      const updates = {
        updated_by: admin.sub,
        updated_at: new Date().toISOString(),
      };
      const fields = [
        'name', 'main_category', 'subcategory', 'status',
        'short_description', 'detailed_description', 'key_features', 'images', 'price',
      ];
      for (const f of fields) {
        if (body[f] !== undefined) updates[f] = body[f];
      }

      const { data, error } = await supabase
        .from('products')
        .update(updates)
        .eq('id', body.id)
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'updated product', data.name);
      return res.status(200).json({ product: data });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || (await readJsonBody(req))?.id;
      if (!id) return res.status(400).json({ error: 'Product id is required.' });

      const { data: existing } = await supabase.from('products').select('name').eq('id', id).maybeSingle();
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });

      await logActivity(supabase, admin, 'deleted product', existing?.name || id);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
