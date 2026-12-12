const { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } = require('node:crypto');
const config = require('../config');

function encrypt(value) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.DATA_ENCRYPTION_KEY, nonce);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return {
    ciphertext,
    nonce,
    authTag: cipher.getAuthTag(),
    keyVersion: 1
  };
}

function decrypt(record, prefix) {
  const keyVersion = record[`${prefix}_key_version`];
  if (keyVersion !== undefined && keyVersion !== 1) {
    throw new Error(`Unsupported encryption key version: ${keyVersion}`);
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    config.DATA_ENCRYPTION_KEY,
    record[`${prefix}_nonce`]
  );
  decipher.setAuthTag(record[`${prefix}_auth_tag`]);
  return Buffer.concat([
    decipher.update(record[`${prefix}_ciphertext`]),
    decipher.final()
  ]).toString('utf8');
}

function normalizeEmail(email) {
  return email.normalize('NFKC').trim().toLowerCase();
}

function emailLookupHash(email) {
  return createHmac('sha256', config.EMAIL_HMAC_KEY)
    .update(normalizeEmail(email), 'utf8')
    .digest();
}

function sha256(value) {
  return createHash('sha256').update(value).digest();
}

function sessionCsrfToken(token) {
  return createHmac('sha256', config.CSRF_HMAC_KEY)
    .update(token)
    .digest('base64url');
}

function publicCsrfToken() {
  const payload = `${Date.now()}.${randomBytes(24).toString('base64url')}`;
  const signature = createHmac('sha256', config.CSRF_HMAC_KEY)
    .update(payload)
    .digest('base64url');
  return `${payload}.${signature}`;
}

function validPublicCsrfToken(token) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3 || !/^\d+$/.test(parts[0])) return false;

  const issuedAt = Number(parts[0]);
  if (!Number.isSafeInteger(issuedAt) || Date.now() - issuedAt > 2 * 60 * 60 * 1000
      || issuedAt > Date.now() + 60_000) {
    return false;
  }

  const payload = `${parts[0]}.${parts[1]}`;
  const expected = createHmac('sha256', config.CSRF_HMAC_KEY).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(parts[2], 'base64url');
  } catch {
    return false;
  }
  return actual.length === expected.length && require('node:crypto').timingSafeEqual(actual, expected);
}

module.exports = {
  decrypt,
  emailLookupHash,
  encrypt,
  normalizeEmail,
  publicCsrfToken,
  sessionCsrfToken,
  sha256,
  validPublicCsrfToken
};
