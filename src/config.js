require('dotenv').config();
const path = require('node:path');
const { z } = require('zod');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOCAL_TEST_MODE: z.enum(['true', 'false']).default('false'),
  APP_ORIGIN: z.string().url(),
  HOST: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  DATA_ENCRYPTION_KEY_BASE64: z.string().min(1),
  EMAIL_HMAC_KEY_BASE64: z.string().min(1),
  CSRF_HMAC_KEY_BASE64: z.string().min(1),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().min(3),
  SENSITIVE_CONTENT_ADMIN_EMAIL: z.string().email(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  TURNSTILE_SITE_KEY: z.string().optional(),
  PHOTO_STORAGE_DIR: z.string().default('./private-uploads'),
  MAX_PHOTO_BYTES: z.coerce.number().int().min(1).max(10485760).default(10485760),
  TRUST_PROXY: z.string().default('0')
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const missing = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
  throw new Error(`Invalid environment configuration: ${missing}`);
}

const localTestMode = parsed.data.LOCAL_TEST_MODE === 'true';
const appUrl = new URL(parsed.data.APP_ORIGIN);
if (localTestMode) {
  if (parsed.data.NODE_ENV !== 'development'
      || !['localhost', '127.0.0.1'].includes(appUrl.hostname)) {
    throw new Error('LOCAL_TEST_MODE is permitted only in development on localhost.');
  }
} else if (!parsed.data.RESEND_API_KEY
    || !parsed.data.TURNSTILE_SECRET_KEY
    || !parsed.data.TURNSTILE_SITE_KEY) {
  throw new Error('Resend and Turnstile environment keys are required outside local test mode.');
}

function decodeKey(name, expectedBytes) {
  const value = Buffer.from(parsed.data[name], 'base64');
  if (value.length < expectedBytes || (expectedBytes === 32 && value.length !== 32)) {
    throw new Error(`${name} must decode to ${expectedBytes} bytes`);
  }
  return value;
}

module.exports = Object.freeze({
  ...parsed.data,
  APP_ORIGIN: appUrl.origin,
  LOCAL_TEST_MODE: localTestMode,
  DATA_ENCRYPTION_KEY: decodeKey('DATA_ENCRYPTION_KEY_BASE64', 32),
  EMAIL_HMAC_KEY: decodeKey('EMAIL_HMAC_KEY_BASE64', 32),
  CSRF_HMAC_KEY: decodeKey('CSRF_HMAC_KEY_BASE64', 32),
  PHOTO_STORAGE_DIR: path.resolve(parsed.data.PHOTO_STORAGE_DIR),
  TRUST_PROXY: parsed.data.TRUST_PROXY === '1' ? 1 : false
});
