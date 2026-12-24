// Applies db/migrations in order, once each, and creates the first admin. Safe to run on every start.
import { randomBytes, scryptSync } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';

const dir = new URL('../db/migrations/', import.meta.url);

export async function migrate(databaseUrl, admin = {}) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    await db.query('SELECT pg_advisory_lock(727274)'); // two containers starting together
    await db.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await db.query('SELECT name FROM migrations')).rows.map((r) => r.name));
    for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      await db.query('BEGIN');
      try {
        await db.query(await readFile(new URL(name, dir), 'utf8'));
        await db.query('INSERT INTO migrations(name) VALUES ($1)', [name]);
        await db.query('COMMIT');
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      }
      console.log(`Applied ${name}`);
    }
    const { rows } = await db.query("SELECT count(*)::int AS n FROM staff WHERE role = 'admin'");
    if (rows[0].n === 0) {
      if (!admin.email || !admin.password || admin.password.length < 12) {
        throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12 characters or more) to create the first admin');
      }
      const salt = randomBytes(16);
      const hash = `${salt.toString('hex')}:${scryptSync(admin.password, salt, 32).toString('hex')}`;
      await db.query("INSERT INTO staff(email, password_hash, role) VALUES (lower($1), $2, 'admin')", [admin.email, hash]);
      console.log(`Created admin ${admin.email}`);
    }
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  await migrate(process.env.DATABASE_URL, { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
}
