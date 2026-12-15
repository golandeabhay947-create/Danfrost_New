const handlers = {
  login: require('./_handlers/admin/login'),
  logout: require('./_handlers/admin/logout'),
  me: require('./_handlers/admin/me'),
  setup: require('./_handlers/admin/setup'),
};

module.exports = async function handler(req, res) {
  const action = String(req.query?.action || '').toLowerCase();
  const fn = handlers[action];
  if (!fn) {
    return res.status(404).json({ error: 'Admin endpoint not found' });
  }
  return fn(req, res);
};
