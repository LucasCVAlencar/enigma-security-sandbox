const { pool } = require('../db');
const { sha256 } = require('../security/crypto');

const COOKIE_NAME = process.env.NODE_ENV === 'production'
  ? '__Host-sensitive_content_session'
  : 'sensitive_content_session';

function readCookie(request) {
  const cookies = request.headers.cookie || '';
  const prefix = `${COOKIE_NAME}=`;
  const entry = cookies.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return entry ? entry.slice(prefix.length) : null;
}

async function loadSession(request, response, next) {
  const rawToken = readCookie(request);
  if (!rawToken || !/^[A-Za-z0-9_-]{43}$/.test(rawToken)) return next();

  try {
    const token = Buffer.from(rawToken, 'base64url');
    const result = await pool.query(
      `SELECT s.id, s.user_id, s.csrf_token_hash, s.expires_at,
              u.role, u.email_verified_at, u.approval_status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
      [sha256(token)]
    );
    const row = result.rows[0];
    const active = row && row.email_verified_at
      && (row.role === 'admin' || row.approval_status === 'approved');
    if (active) request.session = { ...row, token, rawToken };
    else if (row) response.clearCookie(COOKIE_NAME, cookieOptions());
    return next();
  } catch (error) {
    return next(error);
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 3 * 60 * 60 * 1000
  };
}

function setSessionCookie(response, token) {
  response.cookie(COOKIE_NAME, token, cookieOptions());
}

function clearSessionCookie(response) {
  response.clearCookie(COOKIE_NAME, cookieOptions());
}

function requireAuth(request, response, next) {
  if (!request.session) return response.status(401).json({ error: 'Authentication required.' });
  return next();
}

function requireAdmin(request, response, next) {
  if (!request.session) return response.status(401).json({ error: 'Authentication required.' });
  if (request.session.role !== 'admin') return response.status(403).json({ error: 'Not authorized.' });
  return next();
}

module.exports = {
  clearSessionCookie,
  loadSession,
  requireAdmin,
  requireAuth,
  setSessionCookie
};
