const { getSupabaseAdmin } = require('../../_lib/supabase');
const { verifyAdminRequest } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const payload = verifyAdminRequest(req);
  if (!payload) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: admin, error } = await supabase
      .from('admins')
      .select('id, name, username, email, role, is_active, last_login_at, created_at')
      .eq('id', payload.sub)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    if (!admin || !admin.is_active) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    return res.status(200).json({ ok: true, admin });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
