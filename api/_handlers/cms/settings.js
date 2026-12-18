const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, logActivity, readJsonBody } = require('../../_lib/auth');

const PUBLIC_KEYS = new Set(['header', 'footer', 'menu', 'categories', 'website']);

function stripCompressorFromMenu(items = []) {
  return items
    .filter((item) => !/compressor/i.test(item?.label || '') && !/compressor/i.test(item?.url || ''))
    .map((item) => ({
      ...item,
      children: Array.isArray(item.children) ? stripCompressorFromMenu(item.children) : [],
    }));
}

function stripCompressorFromCategories(cats = []) {
  return cats
    .filter((c) => !/compressor|comprssor/i.test(c?.title || c?.slug || ''))
    .map((c) => ({
      ...c,
      subcategories: Array.isArray(c.subcategories)
        ? c.subcategories.filter((s) => !/compressor|lg-compressor/i.test(s?.title || s?.slug || ''))
        : [],
    }));
}

module.exports = async function handler(req, res) {
  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('site_settings')
        .select('key, value')
        .in('key', Array.from(PUBLIC_KEYS));

      if (error) return res.status(500).json({ error: error.message });

      const settings = {};
      for (const row of data || []) {
        if (!PUBLIC_KEYS.has(row.key)) continue;
        if (row.key === 'categories' && Array.isArray(row.value)) {
          settings.categories = stripCompressorFromCategories(row.value);
        } else if (row.key === 'menu' && Array.isArray(row.value)) {
          settings.menu = stripCompressorFromMenu(row.value);
        } else {
          settings[row.key] = row.value;
        }
      }
      return res.status(200).json({ settings });
    }

    const admin = await requireAdmin(req, res, ['super_admin', 'admin', 'editor']);
    if (!admin) return;

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const { key, value } = body || {};
      if (!key || !PUBLIC_KEYS.has(key) || value === undefined) {
        return res.status(400).json({ error: 'Valid setting key and value are required.' });
      }

      let cleanValue = value;
      if (key === 'categories' && Array.isArray(value)) {
        cleanValue = stripCompressorFromCategories(value);
      } else if (key === 'menu' && Array.isArray(value)) {
        cleanValue = stripCompressorFromMenu(value);
      }

      const { data, error } = await supabase
        .from('site_settings')
        .upsert({
          key: String(key),
          value: cleanValue,
          updated_by: admin.sub,
          updated_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'updated settings', key);
      return res.status(200).json({ setting: data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
