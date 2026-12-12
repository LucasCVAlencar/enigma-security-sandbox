const { Router } = require('express');
const { randomUUID } = require('node:crypto');
const config = require('../../config');
const { pool, transaction } = require('../../db');
const { HttpError } = require('../../errors');
const { asyncHandler } = require('../../middleware/async-handler');
const { requireAdmin } = require('../../middleware/session');
const { messageLimiter } = require('../../middleware/rate-limits');
const { requireCsrf } = require('../../middleware/csrf');
const { plainText } = require('../../security/input');
const { decrypt, encrypt } = require('../../security/crypto');
const { queueEmail } = require('../../services/email/outbox');
const { z } = require('zod');

const router = Router();
const uuidSchema = z.string().uuid();
const replySchema = z.object({ message: plainText(4000) });
const decisionSchema = z.object({ decision: z.enum(['approved', 'rejected']) });

router.use(requireAdmin);

router.get('/clients', asyncHandler(async (request, response) => {
  const status = z.enum(['pending', 'active', 'rejected']).parse(request.query.status || 'pending');
  const approval = status === 'active' ? 'approved' : status;
  const result = await pool.query(
    `SELECT id, email_ciphertext, email_nonce, email_auth_tag,
            name_ciphertext, name_nonce, name_auth_tag,
            approval_status, email_verified_at, created_at
     FROM users
     WHERE role = 'client'
       AND email_verified_at IS NOT NULL
       AND approval_status = $1
     ORDER BY created_at DESC`,
    [approval]
  );
  response.json({
    clients: result.rows.map((row) => ({
      id: row.id,
      name: decrypt(row, 'name'),
      email: decrypt(row, 'email'),
      approvalStatus: row.approval_status,
      createdAt: row.created_at
    }))
  });
}));

router.get('/conversations', asyncHandler(async (_request, response) => {
  const result = await pool.query(
    `SELECT u.id, u.name_ciphertext, u.name_nonce, u.name_auth_tag,
            u.approval_status, max(m.created_at) AS last_message_at,
            count(m.id)::integer AS message_count
     FROM users u
     JOIN messages m ON m.client_id = u.id
     WHERE u.role = 'client' AND u.email_verified_at IS NOT NULL
     GROUP BY u.id
     ORDER BY last_message_at DESC`
  );
  response.json({
    conversations: result.rows.map((row) => ({
      clientId: row.id,
      name: decrypt(row, 'name'),
      approvalStatus: row.approval_status,
      lastMessageAt: row.last_message_at,
      messageCount: row.message_count
    }))
  });
}));

router.post('/clients/:clientId/decision', requireCsrf, asyncHandler(async (request, response) => {
  const clientId = uuidSchema.parse(request.params.clientId);
  const { decision } = decisionSchema.parse(request.body);
  await transaction(async (client) => {
    const updated = await client.query(
      `UPDATE users
       SET approval_status = $2, decision_at = now()
       WHERE id = $1 AND role = 'client'
         AND email_verified_at IS NOT NULL
         AND approval_status = 'pending'
       RETURNING id`,
      [clientId, decision]
    );
    if (!updated.rowCount) throw new HttpError(404, 'Account not found or a decision has already been made.');
    await queueEmail(client, clientId, 'approval_decision', { decision });
  });
  response.json({ message: decision === 'approved' ? 'Account approved.' : 'Account rejected.' });
}));

router.get('/clients/:clientId/messages', asyncHandler(async (request, response) => {
  const clientId = uuidSchema.parse(request.params.clientId);
  const clientResult = await pool.query(
    `SELECT id FROM users
     WHERE id = $1 AND role = 'client' AND email_verified_at IS NOT NULL`,
    [clientId]
  );
  if (!clientResult.rowCount) throw new HttpError(404, 'Client not found.');

  const result = await pool.query(
    `SELECT m.id, m.sender_id, m.body_ciphertext, m.body_nonce, m.body_auth_tag,
            m.created_at, u.role AS sender_role
     FROM messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.client_id = $1
     ORDER BY m.created_at, m.id`,
    [clientId]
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

router.post('/clients/:clientId/messages', requireCsrf, messageLimiter,
  asyncHandler(async (request, response) => {
    const clientId = uuidSchema.parse(request.params.clientId);
    const { message } = replySchema.parse(request.body);
    await transaction(async (client) => {
      const recipient = await client.query(
        `SELECT id FROM users
         WHERE id = $1 AND role = 'client'
           AND email_verified_at IS NOT NULL AND approval_status = 'approved'`,
        [clientId]
      );
      if (!recipient.rowCount) throw new HttpError(404, 'Active client not found.');

      const sender = await client.query(
        `SELECT name_ciphertext, name_nonce, name_auth_tag FROM users WHERE id = $1`,
        [request.session.user_id]
      );
      const encrypted = encrypt(message);
      await client.query(
        `INSERT INTO messages
           (id, client_id, sender_id, body_ciphertext, body_nonce, body_auth_tag, body_key_version)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          randomUUID(),
          clientId,
          request.session.user_id,
          encrypted.ciphertext,
          encrypted.nonce,
          encrypted.authTag,
          encrypted.keyVersion
        ]
      );
      await queueEmail(client, clientId, 'new_message', {
        senderName: decrypt(sender.rows[0], 'name'),
        message,
        appUrl: `${config.APP_ORIGIN}/client.html`
      });
    });
    response.status(201).json({ message: 'Resposta enviada.' });
  }));

module.exports = router;
