const { Router } = require('express');
const argon2 = require('argon2');
const { randomBytes, randomUUID } = require('node:crypto');
const config = require('../../config');
const { pool, transaction } = require('../../db');
const { HttpError } = require('../../errors');
const { asyncHandler } = require('../../middleware/async-handler');
const { clearSessionCookie, requireAuth, setSessionCookie } = require('../../middleware/session');
const { authLimiter, registrationLimiter, verificationLimiter } = require('../../middleware/rate-limits');
const { emailSchema, passwordSchema, plainText } = require('../../security/input');
const {
  decrypt,
  emailLookupHash,
  encrypt,
  normalizeEmail,
  sessionCsrfToken,
  sha256
} = require('../../security/crypto');
const { verifyTurnstile } = require('../../services/turnstile');
const { queueEmail } = require('../../services/email/outbox');
const { requireCsrf } = require('../../middleware/csrf');
const { requireAuth: authenticate } = require('../../middleware/session');
const { z } = require('zod');

const router = Router();
const argonOptions = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const dummyHashPromise = argon2.hash(randomBytes(32).toString('hex'), argonOptions);
const registrationSchema = z.object({
  name: plainText(100),
  email: emailSchema,
  password: z.string().min(13).max(128),
  message: plainText(4000),
  turnstileToken: z.string().min(1).max(2048)
});
const loginSchema = z.object({ email: emailSchema, password: passwordSchema });
const verifySchema = z.object({ token: z.string().min(40).max(100) });

router.post('/register', registrationLimiter, requireCsrf, asyncHandler(async (request, response) => {
  const input = registrationSchema.parse(request.body);
  const captchaValid = await verifyTurnstile(input.turnstileToken, request.ip);
  if (!captchaValid) throw new HttpError(400, 'Unable to verify the registration request.');

  const email = normalizeEmail(input.email);
  const emailEncrypted = encrypt(email);
  const nameEncrypted = encrypt(input.name);
  const passwordHash = await argon2.hash(input.password, argonOptions);
  const verificationToken = randomBytes(32).toString('base64url');
  const verificationHash = sha256(Buffer.from(verificationToken, 'base64url'));
  const verificationUrl = `${config.APP_ORIGIN}/verify.html#token=${encodeURIComponent(verificationToken)}`;

  await transaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO users
         (id, role, email_hmac, email_ciphertext, email_nonce, email_auth_tag,
          email_key_version, name_ciphertext, name_nonce, name_auth_tag,
          name_key_version, password_hash)
       VALUES ($1, 'client', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (email_hmac) DO NOTHING
       RETURNING id`,
      [
        randomUUID(),
        emailLookupHash(email),
        emailEncrypted.ciphertext,
        emailEncrypted.nonce,
        emailEncrypted.authTag,
        emailEncrypted.keyVersion,
        nameEncrypted.ciphertext,
        nameEncrypted.nonce,
        nameEncrypted.authTag,
        nameEncrypted.keyVersion,
        passwordHash
      ]
    );
    if (!inserted.rowCount) return;

    const userId = inserted.rows[0].id;
    const message = encrypt(input.message);
    await client.query(
      `INSERT INTO messages
         (id, client_id, sender_id, body_ciphertext, body_nonce, body_auth_tag, body_key_version)
       VALUES ($1, $2, $2, $3, $4, $5, $6)`,
      [randomUUID(), userId, message.ciphertext, message.nonce, message.authTag, message.keyVersion]
    );
    await client.query(
      `INSERT INTO verification_tokens (id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, now() + interval '24 hours')`,
      [randomUUID(), userId, verificationHash]
    );
    await queueEmail(client, userId, 'verification', {
      name: input.name,
      verificationUrl
    });
  });

  response.status(202).json({
    message: 'If your request can be processed, we will email you the next steps.'
  });
}));

router.post('/verify', verificationLimiter, requireCsrf, asyncHandler(async (request, response) => {
  const { token } = verifySchema.parse(request.body);
  const tokenHash = sha256(Buffer.from(token, 'base64url'));
  const verified = await transaction(async (client) => {
    const tokenResult = await client.query(
      `SELECT vt.id AS token_id, vt.user_id, u.email_verified_at,
              u.name_ciphertext, u.name_nonce, u.name_auth_tag
       FROM verification_tokens vt
       JOIN users u ON u.id = vt.user_id
       WHERE vt.token_hash = $1
         AND vt.consumed_at IS NULL
         AND vt.invalidated_at IS NULL
         AND vt.expires_at > now()
       FOR UPDATE OF vt`,
      [tokenHash]
    );
    const row = tokenResult.rows[0];
    if (!row || row.email_verified_at) return false;

    const adminResult = await client.query(
      `SELECT id FROM users WHERE role = 'admin' AND email_verified_at IS NOT NULL LIMIT 1`
    );
    if (!adminResult.rowCount) throw new HttpError(503, 'Registration is temporarily unavailable.');

    const initialMessage = await client.query(
      `SELECT body_ciphertext, body_nonce, body_auth_tag
       FROM messages
       WHERE client_id = $1 AND sender_id = $1
       ORDER BY created_at, id
       LIMIT 1`,
      [row.user_id]
    );
    if (!initialMessage.rowCount) throw new Error('Initial registration message is missing');

    await client.query(
      'UPDATE verification_tokens SET consumed_at = now() WHERE id = $1',
      [row.token_id]
    );
    await client.query(
      'UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1',
      [row.user_id]
    );
    await queueEmail(client, adminResult.rows[0].id, 'admin_new_request', {
      name: decrypt(row, 'name'),
      message: decrypt(initialMessage.rows[0], 'body'),
      adminUrl: `${config.APP_ORIGIN}/admin.html`
    });
    return true;
  });

  if (!verified) throw new HttpError(400, 'This link is invalid, expired, or has already been used.');
  response.json({ message: 'Email verified. Enigma has received your request.' });
}));

router.post('/login', authLimiter, requireCsrf, asyncHandler(async (request, response) => {
  const input = loginSchema.parse(request.body);
  const result = await pool.query(
    `SELECT id, role, email_verified_at, approval_status, password_hash
     FROM users WHERE email_hmac = $1`,
    [emailLookupHash(input.email)]
  );
  const user = result.rows[0];
  const passwordHash = user ? user.password_hash : await dummyHashPromise;
  const passwordMatches = await argon2.verify(passwordHash, input.password);
  const isActive = user && user.email_verified_at
    && (user.role === 'admin' || user.approval_status === 'approved');
  if (!passwordMatches || !isActive) {
    throw new HttpError(401, 'Invalid email or password.');
  }

  const token = randomBytes(32);
  const tokenText = token.toString('base64url');
  const csrf = sessionCsrfToken(tokenText);
  await pool.query(
    `INSERT INTO sessions (id, user_id, token_hash, csrf_token_hash, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '3 hours')`,
    [randomUUID(), user.id, sha256(token), sha256(Buffer.from(csrf, 'utf8'))]
  );
  setSessionCookie(response, tokenText);
  response.json({ user: { role: user.role } });
}));

router.post('/logout', authenticate, requireCsrf, asyncHandler(async (request, response) => {
  await pool.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [request.session.id]);
  clearSessionCookie(response);
  response.status(204).end();
}));

router.get('/me', authenticate, asyncHandler(async (request, response) => {
  const result = await pool.query(
    `SELECT name_ciphertext, name_nonce, name_auth_tag
     FROM users WHERE id = $1`,
    [request.session.user_id]
  );
  if (!result.rowCount) throw new HttpError(401, 'Authentication required.');
  response.json({
    user: {
      role: request.session.role,
      name: decrypt(result.rows[0], 'name')
    }
  });
}));

router.get('/config', (_request, response) => {
  response.json({
    localTestMode: config.LOCAL_TEST_MODE,
    turnstileSiteKey: config.TURNSTILE_SITE_KEY || null
  });
});

module.exports = router;
