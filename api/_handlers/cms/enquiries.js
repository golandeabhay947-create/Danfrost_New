const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, logActivity, readJsonBody } = require('../../_lib/auth');

function escapeCsv(val) {
  const str = String(val ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

module.exports = async function handler(req, res) {
  const supabase = getSupabaseAdmin();

  try {
    // Public lead submission from website forms
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim().slice(0, 120);
      if (!name) return res.status(400).json({ error: 'Name is required.' });

      const { data, error } = await supabase
        .from('enquiries')
        .insert({
          name,
          email: String(body.email || '').trim().slice(0, 160),
          phone: String(body.phone || '').trim().slice(0, 40),
          company: String(body.company || '').trim().slice(0, 160),
          product: String(body.product || '').trim().slice(0, 160),
          source: String(body.source || '/').trim().slice(0, 200),
          message: String(body.message || '').trim().slice(0, 3000),
          status: 'New',
          is_spam: false,
        })
        .select('id')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      return res.status(201).json({ ok: true, id: data.id });
    }

    const admin = await requireAdmin(req, res);
    if (!admin) return;

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('enquiries')
        .select('*, assigned_admin:admins(id, name, username)')
        .order('created_at', { ascending: false });

      if (error) return res.status(500).json({ error: error.message });

      if (req.query?.format === 'csv') {
        const headers = ['Name', 'Email', 'Phone', 'Company', 'Product', 'Source', 'Status', 'Spam', 'Message', 'Received'];
        const rows = (data || []).map((e) => [
          e.name, e.email, e.phone, e.company, e.product, e.source, e.status, e.is_spam ? 'Yes' : 'No', e.message, e.created_at,
        ].map(escapeCsv).join(','));
        const csv = [headers.join(','), ...rows].join('\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="danfrost-enquiries.csv"');
        return res.status(200).end(csv);
      }

      return res.status(200).json({ enquiries: data || [] });
    }

    if (!['super_admin', 'admin', 'editor'].includes(admin.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      if (!body.id) return res.status(400).json({ error: 'Enquiry id is required.' });

      const updates = { updated_at: new Date().toISOString() };
      if (body.status !== undefined) updates.status = body.status;
      if (body.assigned_to !== undefined) updates.assigned_to = body.assigned_to || null;
      if (body.internal_notes !== undefined) updates.internal_notes = body.internal_notes;
      if (body.is_spam !== undefined) {
        updates.is_spam = Boolean(body.is_spam);
        if (updates.is_spam) updates.status = 'Spam';
      }

      const { data, error } = await supabase
        .from('enquiries')
        .update(updates)
        .eq('id', body.id)
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'updated enquiry', data.name);
      return res.status(200).json({ enquiry: data });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || (await readJsonBody(req))?.id;
      if (!id) return res.status(400).json({ error: 'Enquiry id is required.' });

      const { error } = await supabase.from('enquiries').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'deleted enquiry', id);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
