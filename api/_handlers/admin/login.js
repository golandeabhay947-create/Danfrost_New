const bcrypt = require('bcryptjs');
const { getSupabaseAdmin } = require('../../_lib/supabase');
const { signAdminToken, createAdminSession, setAuthCookie, logActivity, readJsonBody } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = await readJsonBody(req);
    const identifier = String(body?.username || body?.email || '').trim();
    const password = String(body?.password || '');

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Username/email and password are required.' });
    }

    const supabase = getSupabaseAdmin();

    let { data: admin, error } = await supabase
      .from('admins')
      .select('id, name, username, email, password_hash, role, is_active')
      .eq('username', identifier)
      .maybeSingle();

    if (!error && !admin) {
      const byEmail = await supabase
        .from('admins')
        .select('id, name, username, email, password_hash, role, is_active')
        .eq('email', identifier.toLowerCase())
        .maybeSingle();
      admin = byEmail.data;
      error = byEmail.error;
    }

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    if (!admin || !admin.is_active) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const valid = await bcrypt.compare(password, admin.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    await supabase
      .from('admins')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', admin.id);

    const session = await createAdminSession(supabase, admin);
    await logActivity(supabase, admin, 'signed in admin dashboard', '');

    const token = signAdminToken(admin, session.jti, session.loginAt);
    setAuthCookie(req, res, token);

    return res.status(200).json({
      ok: true,
      admin: {
        id: admin.id,
        name: admin.name,
        username: admin.username,
        email: admin.email,
        role: admin.role,
      },
      session: {
        loginAt: session.loginAt,
        lastActivityAt: session.lastActivityAt,
        absExp: session.absExp,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
