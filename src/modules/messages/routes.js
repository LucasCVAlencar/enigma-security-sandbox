const { Router } = require('express');
const { randomUUID } = require('node:crypto');
const { pool, transaction } = require('../../db');
const { HttpError } = require('../../errors');
const { asyncHandler } = require('../../middleware/async-handler');
const { requireAuth } = require('../../middleware/session');
const { messageLimiter } = require('../../middleware/rate-limits');
const { requireCsrf } = require('../../middleware/csrf');
const { plainText } = require('../../security/input');
const { decrypt, encrypt } = require('../../security/crypto');
const { queueEmail } = require('../../services/email/outbox');
const { z } = require('zod');

const router = Router();
const messageSchema = z.object({ message: plainText(4000) });

function requireClient(request, response, next) {
  if (request.session.role !== 'client') {
    return response.status(403).json({ error: 'Not authorized.' });
  }
  return next();
}

router.get('/', requireAuth, requireClient, asyncHandler(async (request, response) => {
  const result = await pool.query(
    `SELECT m.id, m.sender_id, m.body_ciphertext, m.body_nonce, m.body_auth_tag,
            m.created_at, u.role AS sender_role
     FROM messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.client_id = $1
     ORDER BY m.created_at, m.id`,
    [request.session.user_id]
  );
  response.json({
    messages: result.rows.map((row) => ({
      id: row.id,
      sender: row.sender_role === 'admin' ? 'sensitive_content' : 'client',
      body: decrypt(row, 'body'),
      createdAt: row.created_at
    }))
  });
}));

router.post('/', requireAuth, requireClient, requireCsrf, messageLimiter,
  asyncHandler(async (request, response) => {
    const { message: body } = messageSchema.parse(request.body);
    await transaction(async (client) => {
      const admin = await client.query(
        `SELECT id FROM users WHERE role = 'admin' AND email_verified_at IS NOT NULL LIMIT 1`
      );
      if (!admin.rowCount) throw new HttpError(503, 'Messaging is temporarily unavailable.');
      const sender = await client.query(
        `SELECT name_ciphertext, name_nonce, name_auth_tag FROM users WHERE id = $1`,
        [request.session.user_id]
      );
      const encrypted = encrypt(body);
      await client.query(
        `INSERT INTO messages
           (id, client_id, sender_id, body_ciphertext, body_nonce, body_auth_tag, body_key_version)
         VALUES ($1, $2, $2, $3, $4, $5, $6)`,
        [
          randomUUID(),
          request.session.user_id,
          encrypted.ciphertext,
          encrypted.nonce,
          encrypted.authTag,
          encrypted.keyVersion
        ]
      );
      await queueEmail(client, admin.rows[0].id, 'new_message', {
        senderName: decrypt(sender.rows[0], 'name'),
        message: body,
        appUrl: `${require('../../config').APP_ORIGIN}/admin.html`
      });
    });
    response.status(201).json({ message: 'Message sent.' });
  }));

module.exports = router;
