const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const config = require('./config');
const { loadSession } = require('./middleware/session');
const { csrfToken } = require('./middleware/csrf');
const { HttpError } = require('./errors');
const authRoutes = require('./modules/auth/routes');
const messageRoutes = require('./modules/messages/routes');
const photoRoutes = require('./modules/photos/routes');
const adminRoutes = require('./modules/admin/routes');

const app = express();
app.disable('x-powered-by');
if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);

app.use((request, response, next) => {
  if (config.NODE_ENV === 'production' && !request.secure) {
    return response.status(400).send('HTTPS is required.');
  }
  return next();
});

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'wasm-unsafe-eval'", 'https://challenges.cloudflare.com'],
      frameSrc: ["'self'", 'https://challenges.cloudflare.com'],
      connectSrc: ["'self'", 'https://challenges.cloudflare.com'],
      imgSrc: ["'self'", 'data:'],
      styleSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
    }
  },
  hsts: config.NODE_ENV === 'production'
    ? { maxAge: 31536000, includeSubDomains: true, preload: true }
    : false,
  referrerPolicy: { policy: 'no-referrer' }
}));
app.use(cors({
  origin: config.APP_ORIGIN,
  credentials: true,
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-CSRF-Token']
}));
app.use(compression());
app.use(express.json({ limit: '32kb', type: 'application/json' }));
app.use('/api', (_request, response, next) => {
  response.setHeader('Cache-Control', 'no-store');
  return next();
});
app.use('/api', loadSession);

app.get('/healthz', (_request, response) => response.json({ status: 'ok' }));
app.get('/api/csrf', csrfToken);
app.use('/api/auth', authRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/photos', photoRoutes);
app.use('/api/admin', adminRoutes);

app.use(express.static(path.join(__dirname, '..', 'public'), {
  index: 'index.html',
  maxAge: config.NODE_ENV === 'production' ? '1h' : 0,
  setHeaders(response) {
    response.setHeader('X-Content-Type-Options', 'nosniff');
  }
}));

app.use((request, _response, next) => {
  next(new HttpError(404, 'Not found.'));
});

app.use((error, _request, response, _next) => {
  if (error.name === 'ZodError') {
    return response.status(400).json({ error: 'Invalid input.' });
  }
  if (error.name === 'MulterError') {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return response.status(status).json({ error: 'Invalid upload.' });
  }
  if (error instanceof HttpError) {
    return response.status(error.status).json({ error: error.message });
  }
  console.error('Unhandled request error:', error.message);
  return response.status(500).json({ error: 'Internal error. Please try again later.' });
});

module.exports = app;
