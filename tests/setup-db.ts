import pg from 'pg';
import { migrate } from '../scripts/migrate.mjs';

export const DB = process.env.TEST_DATABASE_URL ?? 'postgres://portal:portal@127.0.0.1/portal_test';
export const ADMIN = { email: 'admin@example.test', password: 'correct horse battery' };

export async function freshDatabase() {
  if (!/test/.test(new URL(DB).pathname)) throw new Error('TEST_DATABASE_URL must point to a database with "test" in its name: it is wiped');
  const db = new pg.Client({ connectionString: DB });
  await db.connect();
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await db.end();
  await migrate(DB, ADMIN);
  process.env.DATABASE_URL = DB;
}
