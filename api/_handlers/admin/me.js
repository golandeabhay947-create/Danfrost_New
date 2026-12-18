const { getSupabaseAdmin } = require('../../_lib/supabase');
const { verifyAdminSession } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Only reset inactivity timer when ?touch=1 is passed (meaningful user activity / Stay Logged In)
  const touch = req.query?.touch === '1';
  const payload = await verifyAdminSession(req, res, { touch });
  if (!payload) {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.', sessionExpired: true });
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
      return res.status(401).json({ error: 'Unauthorized', sessionExpired: true });
    }

    return res.status(200).json({
      ok: true,
      admin,
      session: payload.session,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
