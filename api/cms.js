const handlers = {
  dashboard: require('./_handlers/cms/dashboard'),
  pages: require('./_handlers/cms/pages'),
  'page-styles': require('./_handlers/cms/page-styles'),
  products: require('./_handlers/cms/products'),
  media: require('./_handlers/cms/media'),
  settings: require('./_handlers/cms/settings'),
  enquiries: require('./_handlers/cms/enquiries'),
  users: require('./_handlers/cms/users'),
};

module.exports = async function handler(req, res) {
  const resource = String(req.query?.resource || '').toLowerCase();
  const fn = handlers[resource];
  if (!fn) {
    return res.status(404).json({ error: 'CMS endpoint not found' });
  }
  return fn(req, res);
};
