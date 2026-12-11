const { Pool } = require('pg');
const config = require('./config');

// Every connection uses the library time zone, so PostgreSQL converts between local date/time
// values and timestamptz instants for us (e.g. ('2026-12-14'::date + '09:30'::time)::timestamptz).
const pool = new Pool({ ...config.db, options: `-c timezone=${config.timeZone}` });
pool.on('error', (error) => console.error('Unexpected PostgreSQL client error:', error.message));

const query = (text, params) => pool.query(text, params);

// Runs work(client) inside BEGIN/COMMIT on one connection; any thrown error rolls back.
async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, transaction };
