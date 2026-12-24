import { createHash, randomBytes } from 'node:crypto';
import { one, rows, tx } from './db';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, so codes are easy to read out

export type Access = {
  id: number;
  label: string;
  expires_at: Date;
  budget_micros: number;
  used_micros: number;
};

export type CodeRow = {
  id: number;
  hint: string;
  label: string;
  minutes: number;
  budget_micros: number;
  used_micros: number;
  max_devices: number;
  created_at: string;
  activated_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_by: string | null;
  messages: number;
};

export const sha = (value: string) => createHash('sha256').update(value).digest();

/** What people type: lower case, spaces and look-alike letters are all fine. */
export function normalise(input: string): string {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

export function newCode(): string {
  const raw = Array.from(randomBytes(12), (b) => ALPHABET[b % 32]).join(''); // 60 bits
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

/** Only a hash is stored. The code itself is shown once, to the staff member who made it. */
export async function createCode(o: { label: string; minutes: number; budgetMicros: number; maxDevices: number; staffId: number }) {
  const code = newCode();
  const row = await one<{ id: number }>(
    'INSERT INTO access_codes(code_hash, hint, label, minutes, budget_micros, max_devices, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    sha(normalise(code)), code.slice(-4), o.label, o.minutes, o.budgetMicros, o.maxDevices, o.staffId,
  );
  return { id: row!.id, code };
}

export type EnterResult = { ok: true; token: string; expiresAt: Date } | { ok: false; reason: 'unknown' | 'expired' | 'revoked' };

/** First use starts the clock. A new device over the limit signs out the oldest one. */
export async function enter(input: string): Promise<EnterResult> {
  return tx(async (query) => {
    const [code] = await query<{ id: number; revoked_at: Date | null; expires_at: Date | null; expired: boolean; max_devices: number }>(
      'SELECT id, revoked_at, expires_at, COALESCE(expires_at <= now(), false) AS expired, max_devices FROM access_codes WHERE code_hash = $1 FOR UPDATE',
      sha(normalise(input)),
    );
    if (!code) return { ok: false, reason: 'unknown' };
    if (code.revoked_at) return { ok: false, reason: 'revoked' };
    if (code.expired) return { ok: false, reason: 'expired' };
    const [active] = await query<{ expires_at: Date }>(
      `UPDATE access_codes SET activated_at = COALESCE(activated_at, now()),
         expires_at = COALESCE(expires_at, now() + minutes * interval '1 minute') WHERE id = $1 RETURNING expires_at`, code.id);
    await query(
      'DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE code_id = $1 ORDER BY created_at DESC OFFSET $2)',
      code.id, code.max_devices - 1);
    const token = randomBytes(32).toString('base64url');
    await query('INSERT INTO sessions(token_hash, code_id, expires_at) VALUES ($1,$2,$3)', sha(token), code.id, active!.expires_at);
    return { ok: true, token, expiresAt: active!.expires_at };
  });
}

/** Reads the code itself each time, so revoking or shortening one works immediately. */
export async function accessFor(token: string | undefined): Promise<Access | undefined> {
  if (!token) return undefined;
  return one<Access>(
    `SELECT c.id, c.label, c.expires_at, c.budget_micros, c.used_micros FROM sessions s JOIN access_codes c ON c.id = s.code_id
     WHERE s.token_hash = $1 AND c.revoked_at IS NULL AND c.expires_at > now()`, sha(token));
}

export function listCodes(): Promise<CodeRow[]> {
  return rows<CodeRow>(
    `SELECT c.id, c.hint, c.label, c.minutes, c.budget_micros, c.used_micros, c.max_devices, c.created_at, c.activated_at, c.expires_at, c.revoked_at,
       s.email AS created_by,
       (SELECT count(*)::int FROM messages m JOIN conversations v ON v.id = m.conversation_id WHERE v.code_id = c.id AND m.role = 'user') AS messages
     FROM access_codes c LEFT JOIN staff s ON s.id = c.created_by ORDER BY c.id DESC LIMIT 500`);
}

export async function changeCode(id: number, change: { revoke?: boolean; addMinutes?: number; addMicros?: number }): Promise<boolean> {
  const done = await rows(
    `UPDATE access_codes SET
       revoked_at = CASE WHEN $2 THEN COALESCE(revoked_at, now()) ELSE revoked_at END,
       minutes = LEAST(minutes + $3, 527040),
       expires_at = CASE WHEN $3 > 0 AND expires_at IS NOT NULL THEN GREATEST(expires_at, now()) + $3 * interval '1 minute' ELSE expires_at END,
       budget_micros = budget_micros + $4
     WHERE id = $1 RETURNING id`, id, change.revoke ?? false, change.addMinutes ?? 0, change.addMicros ?? 0);
  if (change.revoke) await rows('DELETE FROM sessions WHERE code_id = $1', id);
  return done.length === 1;
}
