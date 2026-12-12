require('dotenv').config();
const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let client;
  let transactionOpen = false;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    transactionOpen = true;
    const schema = await fs.readFile(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
    await client.query(schema);
    await client.query('COMMIT');
    transactionOpen = false;
    console.log('Database schema installed.');
  } catch (error) {
    if (client && transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Database rollback failed:', rollbackError.code || rollbackError.name);
      }
    }
    throw error;
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

function readableError(error) {
  const code = error && (error.code || (error.cause && error.cause.code));
  if (code === 'ECONNREFUSED') {
    return 'PostgreSQL refused the connection. Start the service and check DATABASE_URL in .env.';
  }
  if (code === '28P01') {
    return 'Invalid PostgreSQL username or password; check DATABASE_URL in .env.';
  }
  if (code === '3D000') {
    return 'The database configured in DATABASE_URL does not exist.';
  }
  if (code === '42501') {
    return 'The database user does not have permission to create tables.';
  }
  if (error && typeof error.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return 'Erro inesperado ao configurar o banco de dados.';
}

main().catch((error) => {
  console.error('Database setup failed:', readableError(error));
  process.exitCode = 1;
});
