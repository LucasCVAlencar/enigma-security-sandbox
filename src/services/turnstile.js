const config = require('../config');

async function verifyTurnstile(responseToken, remoteIp) {
  if (config.LOCAL_TEST_MODE) {
    return responseToken === 'local-test-token';
  }

  const body = new URLSearchParams({
    secret: config.TURNSTILE_SECRET_KEY,
    response: responseToken
  });
  if (remoteIp) body.set('remoteip', remoteIp);

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('Turnstile verification service unavailable');
  const result = await response.json();
  return result.success === true && result.hostname === new URL(config.APP_ORIGIN).hostname;
}

module.exports = { verifyTurnstile };
