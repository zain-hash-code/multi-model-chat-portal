import { cookies, headers } from 'next/headers';
import { one, rows } from './db';
import { accessFor, sha, type Access } from './codes';

export const SESSION = 'portal_session';
export const STAFF = 'portal_staff';

export type Staff = { id: number; email: string; role: 'admin' | 'staff' };

export const fail = (status: number, error: string) => Response.json({ error }, { status });

const cookieOptions = (expires: Date) => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/', expires, secure: process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production',
});

export async function setSession(name: string, token: string, expires: Date) {
  (await cookies()).set(name, token, cookieOptions(expires));
}

/** Deletes the session in the database as well, so a copied cookie stops working. */
export async function endSession(name: string) {
  const jar = await cookies();
  const token = jar.get(name)?.value;
  if (token) await rows('DELETE FROM sessions WHERE token_hash = $1', sha(token));
  jar.delete(name);
}

export async function currentAccess(): Promise<Access | undefined> {
  return accessFor((await cookies()).get(SESSION)?.value);
}

export async function currentStaff(): Promise<Staff | undefined> {
  const token = (await cookies()).get(STAFF)?.value;
  if (!token) return undefined;
  return one<Staff>('SELECT s.id, s.email, s.role FROM sessions x JOIN staff s ON s.id = x.staff_id WHERE x.token_hash = $1 AND x.expires_at > now()', sha(token));
}

/** Browsers always send Origin on cross-site posts, so another website can't act with our cookies. */
export async function sameOrigin(): Promise<boolean> {
  const h = await headers();
  const origin = h.get('origin');
  if (!origin) return h.get('sec-fetch-site') === null || h.get('sec-fetch-site') === 'same-origin';
  try {
    return new URL(origin).host === (h.get('x-forwarded-host') ?? h.get('host'));
  } catch {
    return false;
  }
}

/** The proxy (Caddy) sets X-Forwarded-For. Only its last entry can be trusted. */
export async function clientIp(): Promise<string> {
  return (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'local';
}

/** Counts failed tries per address. True means: too many, wait. */
export async function tooMany(key: string, limit: number, minutes: number): Promise<boolean> {
  const r = await one<{ n: number }>("SELECT count(*)::int AS n FROM attempts WHERE key = $1 AND at > now() - $2 * interval '1 minute'", key, minutes);
  return r!.n >= limit;
}

export async function countAttempt(key: string) {
  await rows('INSERT INTO attempts(key) VALUES ($1)', key);
  await rows("DELETE FROM attempts WHERE at < now() - interval '1 day'");
}

export async function readJson(request: Request, limit = 100_000): Promise<Record<string, unknown> | undefined> {
  const text = await request.text();
  if (text.length > limit) return undefined;
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}
