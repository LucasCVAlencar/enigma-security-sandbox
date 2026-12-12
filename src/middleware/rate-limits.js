const { rateLimit } = require('express-rate-limit');

function limiter(windowMs, limit) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' }
  });
}

module.exports = {
  authLimiter: limiter(15 * 60 * 1000, 10),
  registrationLimiter: limiter(60 * 60 * 1000, 5),
  verificationLimiter: limiter(15 * 60 * 1000, 10),
  messageLimiter: limiter(15 * 60 * 1000, 20)
};
