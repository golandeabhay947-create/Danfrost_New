const { getSupabaseAdmin } = require('../../_lib/supabase');
const { clearAuthCookie, verifyAdminSession, revokeAdminSession, logActivity } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await verifyAdminSession(req, res, { touch: false });
  if (admin) {
    try {
      const supabase = getSupabaseAdmin();
      await revokeAdminSession(supabase, admin.jti);
      await logActivity(supabase, admin, 'signed out admin dashboard', '');
    } catch {
      // ignore
    }
  }

  clearAuthCookie(req, res);
  return res.status(200).json({ ok: true });
};
