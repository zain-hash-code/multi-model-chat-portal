// A fresh test database and the built app in demo mode (no API keys).
import { spawn } from 'node:child_process';
import pg from 'pg';
import { migrate } from '../scripts/migrate.mjs';

const url = process.env.DATABASE_URL;
if (!/test/.test(new URL(url).pathname)) throw new Error('This wipes the database, so its name must contain "test"');
const db = new pg.Client({ connectionString: url });
await db.connect();
await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
await db.end();
await migrate(url, { email: 'admin@example.test', password: 'correct horse battery' });
const keys = { ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
const app = spawn('npx', ['next', 'start', '-p', process.env.PORT, '-H', '127.0.0.1'], { stdio: 'inherit', env: { ...process.env, ...keys, COOKIE_SECURE: 'false', UPLOAD_DIR: './data/e2e-uploads' } });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => app.kill(s));
app.on('exit', (code) => process.exit(code ?? 0));
