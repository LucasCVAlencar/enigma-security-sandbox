require('dotenv').config();
const argon2 = require('argon2');
const { randomUUID } = require('node:crypto');
const { pool } = require('../src/db');
const config = require('../src/config');
const { encrypt, emailLookupHash, normalizeEmail } = require('../src/security/crypto');
const { emailSchema, plainText, passwordSchema } = require('../src/security/input');

function ask(prompt) {
  return new Promise((resolve) => {
    const readline = require('node:readline').createInterface({
      input: process.stdin,
      output: process.stdout
    });
    readline.question(prompt, (answer) => {
      readline.close();
      resolve(answer);
    });
  });
}

function askHidden(prompt) {
  process.stdout.write(prompt);
  const input = process.stdin;
  return new Promise((resolve, reject) => {
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('Admin creation requires an interactive terminal.'));
      return;
    }
    let value = '';
    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') {
          cleanup();
          reject(new Error('Cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1);
        } else if (character >= ' ') {
          value += character;
        }
      }
    };
    const cleanup = () => {
      input.removeListener('data', onData);
      input.setRawMode(false);
      input.pause();
    };
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

async function main() {
  await pool.query('SELECT 1');
  const email = normalizeEmail(emailSchema.parse(await ask('Admin email: ')));
  if (email !== normalizeEmail(config.SENSITIVE_CONTENT_ADMIN_EMAIL)) {
    throw new Error('Admin email must match SENSITIVE_CONTENT_ADMIN_EMAIL.');
  }
  const name = plainText(100).parse(await ask('Admin display name: '));
  const password = passwordSchema.parse(await askHidden('Admin password (hidden): '));
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });
  const encryptedEmail = encrypt(email);
  const encryptedName = encrypt(name);

  const result = await pool.query(
    `INSERT INTO users
       (id, role, email_hmac, email_ciphertext, email_nonce, email_auth_tag,
        email_key_version, name_ciphertext, name_nonce, name_auth_tag, name_key_version,
        password_hash, email_verified_at, approval_status, decision_at)
     VALUES ($1, 'admin', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), 'approved', now())
     RETURNING id`,
    [
      randomUUID(),
      emailLookupHash(email),
      encryptedEmail.ciphertext,
      encryptedEmail.nonce,
      encryptedEmail.authTag,
      encryptedEmail.keyVersion,
      encryptedName.ciphertext,
      encryptedName.nonce,
      encryptedName.authTag,
      encryptedName.keyVersion,
      passwordHash
    ]
  );
  console.log(`Admin account created: ${result.rows[0].id}`);
}

function readableError(error) {
  if (error && error.name === 'ZodError' && Array.isArray(error.issues)) {
    return error.issues.map((issue) => issue.message).join('; ');
  }
  if (error && error.code === 'ECONNREFUSED') {
    return 'PostgreSQL refused the connection. Start the service and check DATABASE_URL in .env.';
  }
  if (error && error.code === '28P01') {
    return 'Invalid PostgreSQL username or password; check DATABASE_URL in .env.';
  }
  if (error && error.code === '3D000') {
    return 'The database configured in DATABASE_URL does not exist.';
  }
  if (error && error.code === '23505') {
    return 'The admin account or the provided email address already exists.';
  }
  if (error && typeof error.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return 'Erro inesperado ao criar a conta admin.';
}

main()
  .catch((error) => {
    console.error('Admin creation failed:', readableError(error));
    process.exitCode = 1;
  })
  .finally(() => pool.end());
