import pg from 'pg';

const key = Symbol.for('alaulucar.postgres');

export function pool() {
  if (!process.env.DATABASE_URL && !process.env.PGHOST) throw Object.assign(new Error('PostgreSQL configuration is missing'), { status: 503, publicMessage: 'База данных временно недоступна.' });
  if (!globalThis[key]) {
    const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 });
    db.on('error', error => console.error('Idle PostgreSQL connection closed:', error.code || error.name));
    globalThis[key] = db;
  }
  return globalThis[key];
}

export async function transaction(db, operation) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
