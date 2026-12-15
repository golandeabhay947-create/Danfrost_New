const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, logActivity, readJsonBody } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase.from('site_settings').select('key, value');
      if (error) return res.status(500).json({ error: error.message });

      const settings = {};
      for (const row of data || []) {
        settings[row.key] = row.value;
      }
      return res.status(200).json({ settings });
    }

    const admin = requireAdmin(req, res, ['super_admin', 'admin', 'editor']);
    if (!admin) return;

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const { key, value } = body || {};
      if (!key || value === undefined) {
        return res.status(400).json({ error: 'Setting key and value are required.' });
      }

      const { data, error } = await supabase
        .from('site_settings')
        .upsert({
          key: String(key),
          value,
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
