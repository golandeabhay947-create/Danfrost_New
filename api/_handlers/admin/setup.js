const bcrypt = require('bcryptjs');
const { getSupabaseAdmin } = require('../../_lib/supabase');
const { readJsonBody } = require('../../_lib/auth');

/**
 * One-time endpoint to create the initial super_admin in Supabase.
 * Refuses if any admin already exists or if ADMIN_SETUP_KEY does not match.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const setupKey = process.env.ADMIN_SETUP_KEY;
    if (!setupKey) {
      return res.status(500).json({ error: 'ADMIN_SETUP_KEY is not configured.' });
    }

    const body = await readJsonBody(req);
    const { key, name, username, email, password } = body || {};

    if (!key || key !== setupKey) {
      return res.status(403).json({ error: 'Invalid setup key.' });
    }

    if (!name || !email || !password || password.length < 8) {
      return res.status(400).json({
        error: 'Name, email, and a password of at least 8 characters are required.',
      });
    }

    const supabase = getSupabaseAdmin();

    const { count, error: countError } = await supabase
      .from('admins')
      .select('id', { count: 'exact', head: true });

    if (countError) {
      return res.status(500).json({ error: countError.message });
    }

    if (count > 0) {
      return res.status(409).json({
        error: 'An admin already exists. Setup is disabled.',
      });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const normalizedEmail = String(email).trim().toLowerCase();
    const cleanUsername = String(username || normalizedEmail.split('@')[0]).trim();

    const { data, error } = await supabase
      .from('admins')
      .insert({
        name: String(name).trim(),
        username: cleanUsername,
        email: normalizedEmail,
        password_hash,
        role: 'super_admin',
        is_active: true,
      })
      .select('id, name, username, email, role, created_at')
      .single();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.status(201).json({ ok: true, admin: data });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
