const { getSupabaseAdmin } = require('./_lib/supabase');

module.exports = async function handler(req, res) {
  try {
    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase
      .from('admins')
      .select('id', { count: 'exact', head: true });

    if (error) {
      return res.status(500).json({
        connected: false,
        error: error.message,
      });
    }

    return res.status(200).json({
      connected: true,
      adminsCount: count ?? 0,
    });
  } catch (err) {
    return res.status(500).json({
      connected: false,
      error: err.message,
    });
  }
};
