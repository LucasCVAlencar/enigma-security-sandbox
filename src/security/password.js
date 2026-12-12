const argon2 = require('argon2');

const saltPrefix = 'sensitive_content:v1:';
const argonOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1
};

function normalizeEmail(email) {
  return email.normalize('NFKC').trim().toLowerCase();
}

async function deriveLoginPassword(password, email) {
  const result = await argon2.hash(password, {
    ...argonOptions,
    hashLength: 32,
    raw: true,
    salt: Buffer.from(`${saltPrefix}${normalizeEmail(email)}`, 'utf8')
  });
  return result.toString('hex');
}

async function hashLoginPassword(password, email) {
  return argon2.hash(await deriveLoginPassword(password, email), argonOptions);
}

module.exports = { deriveLoginPassword, hashLoginPassword };
