import { afterAll, beforeAll, expect, test } from 'vitest';
import { MAX_PARALLEL, percent, reserve, settle } from '@/lib/budget';
import { accessFor, changeCode, createCode, enter, listCodes } from '@/lib/codes';
import { one, pool, rows } from '@/lib/db';
import type { Model } from '@/lib/models';
import { staffLogin } from '@/lib/staff';
import { ADMIN, freshDatabase } from './setup-db';

const model: Model = { id: 'm', provider: 'openai', label: 'M', inputPrice: 1, outputPrice: 10, maxOutput: 1000 };
const make = (o: Partial<Parameters<typeof createCode>[0]> = {}) => createCode({ label: 't', minutes: 60, budgetMicros: 1_000_000, maxDevices: 1, staffId: 1, ...o });
const signIn = async (code: string) => { const r = await enter(code); if (!r.ok) throw new Error(r.reason); return r; };

beforeAll(freshDatabase);
afterAll(() => pool().end());

test('the clock starts at first use, not when the code is made, and not again later', async () => {
  const c = await make();
  await rows("UPDATE access_codes SET created_at = now() - interval '30 days' WHERE id = $1", c.id);
  const first = await signIn(c.code);
  expect(Math.round((first.expiresAt.getTime() - Date.now()) / 60_000)).toBe(60);
  await new Promise((r) => setTimeout(r, 30));
  expect((await signIn(c.code.toLowerCase())).expiresAt).toEqual(first.expiresAt);
});

test('only a hash of the code and the session is stored', async () => {
  const c = await make();
  const s = await signIn(c.code);
  const dump = JSON.stringify([await rows('SELECT * FROM access_codes'), await rows('SELECT * FROM sessions')]);
  expect(dump).not.toContain(c.code);
  expect(dump).not.toContain(c.code.replaceAll('-', ''));
  expect(dump).not.toContain(s.token);
});

test('expired, revoked and unknown codes', async () => {
  const c = await make();
  const s = await signIn(c.code);
  expect(await accessFor(s.token)).toBeTruthy();
  await rows("UPDATE access_codes SET expires_at = now() - interval '1 second' WHERE id = $1", c.id);
  expect(await accessFor(s.token)).toBeUndefined();
  expect(await enter(c.code)).toEqual({ ok: false, reason: 'expired' });
  await changeCode(c.id, { addMinutes: 30 }); // more time revives it, counted from now
  expect(Math.round(((await accessFor(s.token))!.expires_at.getTime() - Date.now()) / 60_000)).toBe(30);
  await changeCode(c.id, { revoke: true });
  expect(await accessFor(s.token)).toBeUndefined();
  expect(await enter(c.code)).toEqual({ ok: false, reason: 'revoked' });
  expect(await enter('0000-0000-0000')).toEqual({ ok: false, reason: 'unknown' });
});

test('a device over the limit signs out the oldest one', async () => {
  const c = await make({ maxDevices: 2 });
  const [a, b, d] = [await signIn(c.code), await signIn(c.code), await signIn(c.code)];
  expect([await accessFor(a.token), await accessFor(b.token), await accessFor(d.token)].map(Boolean)).toEqual([false, true, true]);
});

test('parallel messages can never reserve more than the budget', async () => {
  const c = await make({ budgetMicros: 25_000 }); // room for two full replies of 10,000 and part of a third
  await signIn(c.code);
  const all = await Promise.all(Array.from({ length: 12 }, () => reserve(c.id, model, 100)));
  const held = await one<{ sum: number }>('SELECT sum(micros)::bigint AS sum FROM reservations WHERE code_id = $1', c.id);
  expect(held!.sum).toBeLessThanOrEqual(25_000);
  expect(all.filter((r) => r.ok).length).toBe(MAX_PARALLEL);
  expect(all.filter((r) => r.ok).map((r) => r.maxOutput).sort((a, b) => b - a)).toEqual([1000, 1000, 470]); // the last one gets what is left
});

test('settling swaps the reservation for the real cost', async () => {
  const c = await make({ budgetMicros: 20_000 });
  await signIn(c.code);
  const conv = await one<{ id: string }>("INSERT INTO conversations(code_id, title) VALUES ($1,'x') RETURNING id", c.id);
  const msg = await one<{ id: number }>("INSERT INTO messages(conversation_id, role, content, status) VALUES ($1,'assistant','','streaming') RETURNING id", conv!.id);
  const r = await reserve(c.id, model, 100);
  if (!r.ok) throw new Error();
  const now = await settle({ reservation: r.id, codeId: c.id, messageId: msg!.id, content: 'hi', status: 'done', input: 100, output: 50, micros: 600 });
  expect(percent(now.used_micros, now.budget_micros)).toBe(3);
  expect(await rows('SELECT 1 FROM reservations WHERE code_id = $1', c.id)).toEqual([]);
});

test('reservations left by a crash are freed after ten minutes', async () => {
  const c = await make({ budgetMicros: 11_000 });
  await signIn(c.code);
  expect((await reserve(c.id, model, 100)).ok).toBe(true);
  expect(await reserve(c.id, model, 100)).toEqual({ ok: false, reason: 'budget' });
  await rows("UPDATE reservations SET created_at = now() - interval '11 minutes' WHERE code_id = $1", c.id);
  expect((await reserve(c.id, model, 100)).ok).toBe(true);
});

test('staff sign in', async () => {
  expect(await staffLogin(ADMIN.email.toUpperCase(), ADMIN.password)).toBeTruthy();
  expect(await staffLogin(ADMIN.email, 'wrong')).toBeUndefined();
  expect(await staffLogin('nobody@example.test', ADMIN.password)).toBeUndefined();
  expect((await listCodes()).length).toBeGreaterThan(3);
});
