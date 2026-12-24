import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { sha } from './codes';
import { one, rows } from './db';

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const HOURS = 12;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt, 32)).toString('hex')}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt = '', hash = ''] = stored.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = await derive(password, Buffer.from(salt, 'hex'), 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function staffLogin(email: string, password: string): Promise<{ token: string; expires: Date } | undefined> {
  const person = await one<{ id: number; password_hash: string }>('SELECT id, password_hash FROM staff WHERE email = $1', email.trim().toLowerCase());
  // Do the same work for an unknown address, so timing doesn't show which addresses exist.
  const ok = await checkPassword(password, person?.password_hash ?? `${'00'.repeat(16)}:${'00'.repeat(32)}`);
  if (!person || !ok) return undefined;
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + HOURS * 3600_000);
  await rows('INSERT INTO sessions(token_hash, staff_id, expires_at) VALUES ($1,$2,$3)', sha(token), person.id, expires);
  await rows('DELETE FROM sessions WHERE expires_at < now()');
  return { token, expires };
}
