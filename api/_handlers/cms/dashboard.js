const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin } = require('../../_lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    const supabase = getSupabaseAdmin();

    const [
      { count: totalEnquiries },
      { count: newEnquiries },
      { count: pendingEnquiries },
      { count: publishedPages },
      { count: totalProducts },
      { data: recentProducts },
      { data: recentActivity },
    ] = await Promise.all([
      supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('is_spam', false),
      supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('status', 'New').eq('is_spam', false),
      supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('status', 'Pending').eq('is_spam', false),
      supabase.from('pages').select('id', { count: 'exact', head: true }).eq('status', 'published'),
      supabase.from('products').select('id', { count: 'exact', head: true }),
      supabase.from('products').select('id, name, status, updated_at').order('created_at', { ascending: false }).limit(5),
      supabase.from('admin_activity').select('id, username, action, target, created_at').order('created_at', { ascending: false }).limit(8),
    ]);

    return res.status(200).json({
      stats: {
        totalEnquiries: totalEnquiries || 0,
        newEnquiries: newEnquiries || 0,
        pendingEnquiries: pendingEnquiries || 0,
        publishedPages: publishedPages || 0,
        totalProducts: totalProducts || 0,
      },
      recentProducts: recentProducts || [],
      recentActivity: recentActivity || [],
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
