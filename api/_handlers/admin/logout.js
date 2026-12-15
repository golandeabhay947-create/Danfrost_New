const { getSupabaseAdmin } = require('../../_lib/supabase');
const { clearAuthCookie, verifyAdminRequest, logActivity } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = verifyAdminRequest(req);
  if (admin) {
    try {
      const supabase = getSupabaseAdmin();
      await logActivity(supabase, admin, 'signed out admin dashboard', '');
    } catch {
      // ignore
    }
  }

  clearAuthCookie(req, res);
  return res.status(200).json({ ok: true });
};
