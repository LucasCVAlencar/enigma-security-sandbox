const { Resend } = require('resend');
const config = require('../../config');
const { pool } = require('../../db');
const { decrypt, encrypt } = require('../../security/crypto');
const { renderEmail } = require('./templates');

const resend = config.LOCAL_TEST_MODE ? null : new Resend(config.RESEND_API_KEY);
let running = false;

async function queueEmail(client, recipientUserId, eventType, payload) {
  const encrypted = encrypt(JSON.stringify(payload));
  await client.query(
    `INSERT INTO email_outbox
       (id, recipient_user_id, event_type, payload_ciphertext, payload_nonce,
        payload_auth_tag, payload_key_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      require('node:crypto').randomUUID(),
      recipientUserId,
      eventType,
      encrypted.ciphertext,
      encrypted.nonce,
      encrypted.authTag,
      encrypted.keyVersion
    ]
  );
}

async function processOutboxBatch() {
  if (running) return;
  running = true;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT o.id, o.event_type, o.payload_ciphertext, o.payload_nonce,
              o.payload_auth_tag, o.attempts,
              u.email_ciphertext, u.email_nonce, u.email_auth_tag
       FROM email_outbox o
       JOIN users u ON u.id = o.recipient_user_id
       WHERE o.sent_at IS NULL AND o.available_at <= now()
       ORDER BY o.created_at
       LIMIT 10
       FOR UPDATE OF o SKIP LOCKED`
    );

    for (const row of result.rows) {
      try {
        const payload = JSON.parse(decrypt(row, 'payload'));
        const to = decrypt(row, 'email');
        const email = renderEmail(row.event_type, payload);
        if (config.LOCAL_TEST_MODE) {
          console.info(
            `\n[LOCAL TEST EMAIL]\nTo: ${to}\nSubject: ${email.subject}\n\n${email.text}\n`
          );
        } else {
          const sent = await resend.emails.send({
            from: config.EMAIL_FROM,
            to,
            subject: email.subject,
            text: email.text,
            html: email.html
          });
          if (sent.error) throw new Error('Resend rejected the email');
        }
        await client.query(
          'UPDATE email_outbox SET sent_at = now(), attempts = attempts + 1 WHERE id = $1',
          [row.id]
        );
      } catch (error) {
        const attempts = row.attempts + 1;
        const delaySeconds = Math.min(3600, 30 * (2 ** Math.min(attempts, 7)));
        await client.query(
          `UPDATE email_outbox
           SET attempts = attempts + 1,
               available_at = now() + ($2 * interval '1 second')
           WHERE id = $1`,
          [row.id, delaySeconds]
        );
        console.error(`Email delivery failed for outbox item ${row.id}: ${error.name}`);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    running = false;
  }
}

function startOutboxWorker() {
  const timer = setInterval(() => {
    processOutboxBatch().catch((error) => {
      console.error('Email outbox worker failed:', error.message);
    });
  }, 5000);
  timer.unref();
}

module.exports = { queueEmail, startOutboxWorker };
