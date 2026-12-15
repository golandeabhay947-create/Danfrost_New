const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'danfrost_admin_token';
const TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be set and at least 16 characters long.');
  }
  return secret;
}

function signAdminToken(admin) {
  return jwt.sign(
    {
      sub: admin.id,
      username: admin.username || admin.email,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    },
    getJwtSecret(),
    { expiresIn: TOKEN_MAX_AGE_SECONDS }
  );
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function verifyAdminRequest(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;

  try {
    return jwt.verify(token, getJwtSecret());
  } catch {
    return null;
  }
}

function requireAdmin(req, res, allowedRoles = null) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(admin.role)) {
    res.status(403).json({ error: 'Forbidden. Insufficient permissions.' });
    return null;
  }
  return admin;
}

async function logActivity(supabase, admin, action, target = '') {
  try {
    await supabase.from('admin_activity').insert({
      admin_id: admin?.sub || admin?.id || null,
      username: admin?.username || admin?.name || admin?.email || 'admin',
      action,
      target,
    });
  } catch {
    // Non-fatal: activity logging should not block CMS actions
  }
}

function isHttpsRequest(req) {
  return (
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.VERCEL_ENV === 'production'
  );
}

function setAuthCookie(req, res, token) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${TOKEN_MAX_AGE_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAuthCookie(req, res) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body || '{}');
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

module.exports = {
  signAdminToken,
  verifyAdminRequest,
  requireAdmin,
  logActivity,
  setAuthCookie,
  clearAuthCookie,
  readJsonBody,
};
