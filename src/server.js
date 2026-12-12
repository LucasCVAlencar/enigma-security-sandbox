const config = require('./config');
const app = require('./app');
const { pool } = require('./db');
const { startOutboxWorker } = require('./services/email/outbox');

const onListening = () => {
  console.log(`Application listening on port ${config.PORT}`);
  if (config.LOCAL_TEST_MODE) {
    console.warn('LOCAL TEST MODE: Turnstile is simulated and emails are printed to this terminal.');
  }
  startOutboxWorker();
};
const host = config.HOST || (config.LOCAL_TEST_MODE ? '127.0.0.1' : undefined);
const server = app.listen(config.PORT, host, onListening);

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
