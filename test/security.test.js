process.env.NODE_ENV = 'test';
process.env.LOCAL_TEST_MODE = 'false';
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DATA_ENCRYPTION_KEY_BASE64 = Buffer.alloc(32, 1).toString('base64');
process.env.EMAIL_HMAC_KEY_BASE64 = Buffer.alloc(32, 2).toString('base64');
process.env.CSRF_HMAC_KEY_BASE64 = Buffer.alloc(32, 3).toString('base64');
process.env.RESEND_API_KEY = 're_test';
process.env.EMAIL_FROM = 'Enigma <test@example.com>';
process.env.SENSITIVE_CONTENT_ADMIN_EMAIL = 'admin@example.com';
process.env.TURNSTILE_SECRET_KEY = 'turnstile-test';
process.env.TURNSTILE_SITE_KEY = 'turnstile-site-test';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const {
  decrypt,
  emailLookupHash,
  encrypt,
  publicCsrfToken,
  validPublicCsrfToken
} = require('../src/security/crypto');
const { renderEmail } = require('../src/services/email/templates');

test('AES-256-GCM ciphertext round-trips and detects tampering', () => {
  const encrypted = encrypt('private message');
  const row = {
    body_ciphertext: encrypted.ciphertext,
    body_nonce: encrypted.nonce,
    body_auth_tag: encrypted.authTag,
    body_key_version: encrypted.keyVersion
  };
  assert.equal(decrypt(row, 'body'), 'private message');
  const tampered = { ...row, body_ciphertext: Buffer.from(row.body_ciphertext) };
  tampered.body_ciphertext[0] ^= 1;
  assert.throws(() => decrypt(tampered, 'body'));
});

test('email HMAC is deterministic after normalization and does not expose the email', () => {
  const first = emailLookupHash(' Client@Example.com ');
  const second = emailLookupHash('client@example.com');
  assert.deepEqual(first, second);
  assert.equal(first.length, 32);
  assert.notDeepEqual(first, createHash('sha256').update('client@example.com').digest());
});

test('public CSRF token is signed and cannot be changed', () => {
  const token = publicCsrfToken();
  assert.equal(validPublicCsrfToken(token), true);
  assert.equal(validPublicCsrfToken(`${token}x`), false);
  assert.equal(validPublicCsrfToken('not-a-token'), false);
});

test('HTML email output escapes user-controlled text', () => {
  const email = renderEmail('new_message', {
    senderName: '<img src=x onerror=alert(1)>',
    message: '<script>alert(1)</script>',
    appUrl: 'https://example.com/client.html'
  });
  assert.doesNotMatch(email.html, /<script>|<img/);
  assert.match(email.html, /&lt;script&gt;/);
});
