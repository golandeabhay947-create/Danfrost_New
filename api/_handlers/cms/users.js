const bcrypt = require('bcryptjs');
const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, logActivity, readJsonBody } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('admins')
        .select('id, name, username, email, role, is_active, last_login_at, created_at')
        .order('created_at', { ascending: true });

      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ users: data || [] });
    }

    // Only super_admin or admin can create/edit/delete users
    if (!['super_admin', 'admin'].includes(admin.role)) {
      return res.status(403).json({ error: 'Only Super Admins can manage users.' });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const { name, username, email, password, role, is_active } = body || {};
      if (!name || !username || !email || !password || password.length < 6) {
        return res.status(400).json({ error: 'Name, username, email, and password (6+ chars) are required.' });
      }

      const password_hash = await bcrypt.hash(password, 12);
      const { data, error } = await supabase
        .from('admins')
        .insert({
          name: String(name).trim(),
          username: String(username).trim(),
          email: String(email).trim().toLowerCase(),
          password_hash,
          role: ['super_admin', 'admin', 'editor', 'viewer'].includes(role) ? role : 'editor',
          is_active: is_active !== false,
        })
        .select('id, name, username, email, role, is_active, created_at')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'created user', data.username);
      return res.status(201).json({ user: data });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      if (!body.id) return res.status(400).json({ error: 'User id is required.' });

      const updates = { updated_at: new Date().toISOString() };
      if (body.name !== undefined) updates.name = String(body.name).trim();
      if (body.username !== undefined) updates.username = String(body.username).trim();
      if (body.email !== undefined) updates.email = String(body.email).trim().toLowerCase();
      if (body.role !== undefined) updates.role = body.role;
      if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
      if (body.password && body.password.length >= 6) {
        updates.password_hash = await bcrypt.hash(body.password, 12);
      }

      const { data, error } = await supabase
        .from('admins')
        .update(updates)
        .eq('id', body.id)
        .select('id, name, username, email, role, is_active, created_at')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'updated user', data.username);
      return res.status(200).json({ user: data });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || (await readJsonBody(req))?.id;
      if (!id) return res.status(400).json({ error: 'User id is required.' });
      if (id === admin.sub) {
        return res.status(400).json({ error: 'You cannot delete your own account.' });
      }

      const { error } = await supabase.from('admins').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'deleted user', id);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
