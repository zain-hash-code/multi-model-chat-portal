import pg from 'pg';

pg.types.setTypeParser(20, Number); // bigint: ids and micros stay far below 2^53

const shared = globalThis as unknown as { pool?: pg.Pool };

export function pool(): pg.Pool {
  if (!shared.pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    shared.pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
    shared.pool.on('error', (e) => console.error('database', e.message));
  }
  return shared.pool;
}

export async function rows<T>(sql: string, ...params: unknown[]): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

export async function one<T>(sql: string, ...params: unknown[]): Promise<T | undefined> {
  return (await rows<T>(sql, ...params))[0];
}

export async function tx<T>(work: (query: <R>(sql: string, ...params: unknown[]) => Promise<R[]>) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query('BEGIN');
    const out = await work(async <R>(sql: string, ...params: unknown[]) => (await client.query(sql, params)).rows as R[]);
    await client.query('COMMIT');
    return out;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
