const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getSupabaseAdmin } = require('./supabase');

const COOKIE_NAME = 'danfrost_admin_token';
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const ABSOLUTE_TIMEOUT_MS = 8 * 60 * 60 * 1000; // 8 hours
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be set and at least 16 characters long.');
  }
  return secret;
}

function signAdminToken(admin, jti, loginAt) {
  return jwt.sign(
    {
      sub: admin.id || admin.sub,
      username: admin.username || admin.email,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      jti,
      loginAt,
    },
    getJwtSecret(),
    { expiresIn: ACCESS_TOKEN_TTL_SECONDS }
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

async function loadSessions(supabase) {
  const { data } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'admin_sessions')
    .maybeSingle();
  const raw = (data && data.value && typeof data.value === 'object') ? data.value : {};
  const now = Date.now();
  const pruned = {};
  for (const [id, sess] of Object.entries(raw)) {
    if (
      sess &&
      sess.absExp > now &&
      now - sess.lastActivityAt <= INACTIVITY_TIMEOUT_MS
    ) {
      pruned[id] = sess;
    }
  }
  return pruned;
}

async function saveSessions(supabase, sessions) {
  await supabase.from('site_settings').upsert({
    key: 'admin_sessions',
    value: sessions,
    updated_at: new Date().toISOString(),
  });
}

async function createAdminSession(supabase, admin) {
  const now = Date.now();
  const jti = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  const sessions = await loadSessions(supabase);
  sessions[jti] = {
    adminId: admin.id,
    loginAt: now,
    lastActivityAt: now,
    absExp: now + ABSOLUTE_TIMEOUT_MS,
  };
  await saveSessions(supabase, sessions);
  return { jti, ...sessions[jti] };
}

async function revokeAdminSession(supabase, jti) {
  if (!jti) return;
  const sessions = await loadSessions(supabase);
  if (sessions[jti]) {
    delete sessions[jti];
    await saveSessions(supabase, sessions);
  }
}

async function verifyAdminSession(req, res, { touch = false } = {}) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;

  let payload = null;
  let tokenExpired = false;
  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch (err) {
    if (err && err.name === 'TokenExpiredError') {
      try {
        payload = jwt.verify(token, getJwtSecret(), { ignoreExpiration: true });
        tokenExpired = true;
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  if (!payload || !payload.jti) return null;

  const supabase = getSupabaseAdmin();
  const sessions = await loadSessions(supabase);
  const sess = sessions[payload.jti];
  const now = Date.now();

  if (!sess || now > sess.absExp || now - sess.lastActivityAt > INACTIVITY_TIMEOUT_MS) {
    if (sess) {
      delete sessions[payload.jti];
      await saveSessions(supabase, sessions).catch(() => {});
    }
    if (res) clearAuthCookie(req, res);
    return null;
  }

  if (touch) {
    sess.lastActivityAt = now;
    await saveSessions(supabase, sessions).catch(() => {});
  }

  // Silently renew 15-min access JWT while server session remains valid
  if (res && (tokenExpired || touch)) {
    const freshToken = signAdminToken(payload, payload.jti, sess.loginAt);
    setAuthCookie(req, res, freshToken);
  }

  return {
    ...payload,
    session: {
      loginAt: sess.loginAt,
      lastActivityAt: sess.lastActivityAt,
      absExp: sess.absExp,
      inactivityExpiresAt: Math.min(sess.absExp, sess.lastActivityAt + INACTIVITY_TIMEOUT_MS),
    },
  };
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

async function requireAdmin(req, res, allowedRoles = null) {
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  const admin = await verifyAdminSession(req, res, { touch: isMutation });
  if (!admin) {
    res.status(401).json({ error: 'Your session has expired. Please log in again.', sessionExpired: true });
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
    // Non-fatal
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
    `Max-Age=${Math.floor(ABSOLUTE_TIMEOUT_MS / 1000)}`,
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
  INACTIVITY_TIMEOUT_MS,
  ABSOLUTE_TIMEOUT_MS,
  signAdminToken,
  createAdminSession,
  revokeAdminSession,
  verifyAdminSession,
  verifyAdminRequest,
  requireAdmin,
  logActivity,
  setAuthCookie,
  clearAuthCookie,
  readJsonBody,
};
