const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, logActivity, readJsonBody } = require('../../_lib/auth');

function toSlug(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function validateCategoryPair(supabase, mainCategory, subcategory) {
  if (/compressor|comprssor/i.test(mainCategory || '') || /lg[- ]?compressor/i.test(subcategory || '')) {
    return 'Compressor is not a valid category or subcategory.';
  }

  const { data: catRow } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'categories')
    .maybeSingle();

  const categories = Array.isArray(catRow?.value)
    ? catRow.value.filter((c) => !/compressor|comprssor/i.test(c?.title || c?.slug || ''))
    : [];

  if (!categories.length) return null;

  if (!mainCategory) {
    return 'Main category is required.';
  }

  const matchedCat = categories.find((c) => c.title === mainCategory);
  if (!matchedCat) {
    return `Invalid main category "${mainCategory}".`;
  }

  if (subcategory) {
    const validSub = (matchedCat.subcategories || []).some((s) => s.title === subcategory);
    if (!validSub) {
      return `Subcategory "${subcategory}" does not belong to "${mainCategory}".`;
    }
  } else if ((matchedCat.subcategories || []).length > 0) {
    return `Subcategory is required for "${mainCategory}".`;
  }

  return null;
}

module.exports = async function handler(req, res) {
  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const isPublic = req.query?.public === '1';
      if (!isPublic) {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
      }

      let q = supabase.from('products').select('*').order('created_at', { ascending: false });
      if (isPublic) q = q.eq('status', 'published');

      const { data, error } = await q;
      if (error) return res.status(500).json({ error: error.message });

      const cleanProducts = (data || []).filter(
        (p) => p.slug !== 'compressor-2' && !/compressor|comprssor/i.test(p.main_category || '')
      );
      return res.status(200).json({ products: cleanProducts });
    }

    const admin = await requireAdmin(req, res, ['super_admin', 'admin', 'editor']);
    if (!admin) return;

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Product name is required.' });
      if (name.length > 250) return res.status(400).json({ error: 'Product name is too long (max 250 chars).' });

      const mainCategory = String(body.main_category || '').trim();
      const subcategory = String(body.subcategory || '').trim();
      const catErr = await validateCategoryPair(supabase, mainCategory, subcategory);
      if (catErr) return res.status(400).json({ error: catErr });

      const slug = body.slug ? toSlug(body.slug) : `${toSlug(name)}-${Date.now().toString(36)}`;
      const { data, error } = await supabase
        .from('products')
        .insert({
          name,
          slug,
          main_category: mainCategory,
          subcategory,
          status: body.status === 'published' ? 'published' : 'draft',
          short_description: String(body.short_description || ''),
          detailed_description: String(body.detailed_description || ''),
          key_features: Array.isArray(body.key_features) ? body.key_features.map((f) => String(f).trim()).filter(Boolean) : [],
          images: Array.isArray(body.images) ? body.images.map((u) => String(u).trim()).filter(Boolean) : [],
          price: String(body.price || ''),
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

      if (body.name !== undefined && !String(body.name).trim()) {
        return res.status(400).json({ error: 'Product name cannot be empty.' });
      }

      if (body.main_category !== undefined || body.subcategory !== undefined) {
        const mainCategory = String(body.main_category || '').trim();
        const subcategory = String(body.subcategory || '').trim();
        const catErr = await validateCategoryPair(supabase, mainCategory, subcategory);
        if (catErr) return res.status(400).json({ error: catErr });
      }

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
