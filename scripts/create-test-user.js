require('dotenv').config();
const { randomUUID } = require('node:crypto');
const config = require('../src/config');
const { pool } = require('../src/db');
const { emailLookupHash, encrypt, normalizeEmail } = require('../src/security/crypto');
const { hashLoginPassword } = require('../src/security/password');

const email = 'user@test.com';
const name = 'test_user';
const password = 'usertestspassword';

async function main() {
  if (!config.LOCAL_TEST_MODE) {
    throw new Error('The demo account can only be created in LOCAL_TEST_MODE.');
  }

  const normalizedEmail = normalizeEmail(email);
  const emailHash = emailLookupHash(normalizedEmail);
  const emailEncrypted = encrypt(normalizedEmail);
  const nameEncrypted = encrypt(name);
  const passwordHash = await hashLoginPassword(password, normalizedEmail);
  const result = await pool.query(
    `INSERT INTO users
       (id, role, email_hmac, email_ciphertext, email_nonce, email_auth_tag,
        email_key_version, name_ciphertext, name_nonce, name_auth_tag,
        name_key_version, password_hash, email_verified_at, approval_status, decision_at)
     VALUES ($1, 'client', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), 'approved', now())
     ON CONFLICT (email_hmac) DO NOTHING
     RETURNING id`,
    [
      randomUUID(),
      emailHash,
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

  if (!result.rowCount) {
    console.log('A user with the demo email already exists; no changes were made.');
    return;
  }
  console.log(`Local demo account created: ${email}`);
}

main()
  .catch((error) => {
    console.error('Local demo account creation failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
