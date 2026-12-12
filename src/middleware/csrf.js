const config = require('../config');
const { publicCsrfToken, sessionCsrfToken, sha256, validPublicCsrfToken } = require('../security/crypto');

function constantTimeEqual(left, right) {
  return left.length === right.length && require('node:crypto').timingSafeEqual(left, right);
}

function csrfToken(request, response) {
  if (request.session) {
    return response.json({ csrfToken: sessionCsrfToken(request.session.rawToken) });
  }
  return response.json({ csrfToken: publicCsrfToken() });
}

function requireCsrf(request, response, next) {
  if (request.get('origin') !== config.APP_ORIGIN) {
    return response.status(403).json({ error: 'Request rejected.' });
  }

  const token = request.get('x-csrf-token') || '';
  if (request.session) {
    const actual = sha256(Buffer.from(token, 'utf8'));
    if (!constantTimeEqual(actual, request.session.csrf_token_hash)) {
      return response.status(403).json({ error: 'Request rejected.' });
    }
    return next();
  }
  if (!validPublicCsrfToken(token)) {
    return response.status(403).json({ error: 'Request rejected.' });
  }
  return next();
}

module.exports = { csrfToken, requireCsrf };
