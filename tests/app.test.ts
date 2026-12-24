// Talks to the built app over HTTP. Run `npm run build` first.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { one, pool, rows } from '@/lib/db';
import { fakeProviders } from './fake-providers';
import { ADMIN, DB, freshDatabase } from './setup-db';

const PORT = 3399;
const BASE = `http://127.0.0.1:${PORT}`;
let app: ChildProcess;
let fake: Awaited<ReturnType<typeof fakeProviders>>;

class Browser {
  cookies = new Map<string, string>();
  async go(url: string, method = 'GET', body?: unknown, extra: Record<string, string> = {}, signal?: AbortSignal): Promise<Response> {
    const res = await fetch(BASE + url, {
      method, redirect: 'manual', signal,
      headers: { origin: BASE, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...(body && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...extra },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const [k, v] = pair!.split('=');
      if (v) this.cookies.set(k!, v);
      else this.cookies.delete(k!);
    }
    return res;
  }
  async chat(text: string, model = 'claude-sonnet-5-6', conversation?: string) {
    const res = await this.go('/api/chat', 'POST', { text, model, conversation });
    if (!res.ok) return { status: res.status, error: (await res.json()).error as string };
    const events = (await res.text()).trim().split('\n\n').map((l) => JSON.parse(l.slice(6)));
    return { status: 200, conversation: events[0].conversation as string, reply: events.filter((e) => e.type === 'text').map((e) => e.text).join(''), last: events.at(-1) };
  }
}

const admin = new Browser();
async function person(o: object = {}): Promise<Browser> {
  const { codes } = await (await admin.go('/api/admin/codes', 'POST', { minutes: 60, budgetUsd: 1, maxDevices: 1, ...o })).json();
  const b = new Browser();
  expect((await b.go('/api/enter', 'POST', { code: codes[0] })).status).toBe(200);
  return b;
}
const spent = async () => (await one<{ s: number }>('SELECT COALESCE(sum(used_micros),0)::bigint AS s FROM access_codes'))!.s;

beforeAll(async () => {
  await freshDatabase();
  fake = await fakeProviders();
  app = spawn('npx', ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    detached: true, stdio: process.env.SHOW_APP ? 'inherit' : 'ignore',
    env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: DB, COOKIE_SECURE: 'false', UPLOAD_DIR: await mkdtemp(path.join(tmpdir(), 'portal-')),
      ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'b', GEMINI_API_KEY: '', ANTHROPIC_BASE_URL_OVERRIDE: fake.url, OPENAI_BASE_URL_OVERRIDE: fake.url },
  });
  for (let i = 0; i < 80; i++) {
    if ((await fetch(`${BASE}/api/health`).catch(() => undefined))?.ok) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  expect((await admin.go('/api/admin/login', 'POST', ADMIN)).status).toBe(200);
});
afterAll(async () => {
  if (app?.pid) process.kill(-app.pid);
  fake?.server.close();
  await pool().end();
});

test('without a code there is only the code page', async () => {
  const b = new Browser();
  expect((await b.go('/')).headers.get('location')).toBe('/enter');
  for (const [url, method] of [['/api/me', 'GET'], ['/api/chat', 'POST'], ['/api/admin/codes', 'GET']] as const) expect((await b.go(url, method, method === 'POST' ? {} : undefined)).status).toBe(401);
  expect((await b.go('/admin')).headers.get('location')).toBe('/admin/login');
});

test('a chat is streamed, saved, remembered and charged at the real price', async () => {
  const b = await person();
  const before = await spent();
  const a = await b.chat('First question');
  expect(a.reply).toBe('Hello 你好 world');
  expect(await spent() - before).toBe(1000 * 2 + 500 * 10); // provider's own token counts x price
  expect(a.last).toMatchObject({ type: 'done', usage: 1 });
  await b.chat('Second question', 'gpt-6.1-terra', a.conversation); // another model continues the same chat
  expect(fake.seen.at(-1)!.body.input.map((m: { content: string }) => m.content)).toEqual(['First question', 'Hello 你好 world', 'Second question']);
  const { messages } = await (await b.go(`/api/conversations/${a.conversation}`)).json();
  expect(messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
});

test('models without a key are not offered', async () => {
  const b = await person();
  expect(await b.chat('hi', 'gemini-3.8-flash')).toEqual({ status: 400, error: 'generic' });
  expect(await (await b.go('/')).text()).not.toContain('Gemini');
});

test('a provider failure costs nothing', async () => {
  const b = await person();
  const before = await spent();
  expect((await b.chat('FAIL-NOW')).last).toMatchObject({ type: 'error', error: 'provider_failed', usage: 0 });
  expect((await b.chat('TOO-BUSY')).last).toMatchObject({ error: 'provider_busy' });
  expect(await spent()).toBe(before);
  expect(await rows('SELECT 1 FROM reservations')).toEqual([]);
});

test('Stop ends the provider request, keeps the text and charges for it', async () => {
  const b = await person();
  const before = await spent(), dropped = fake.aborted();
  const stop = new AbortController();
  const res = await b.go('/api/chat', 'POST', { text: 'SLOWLY please', model: 'claude-sonnet-5-6' }, {}, stop.signal);
  const reader = res.body!.getReader();
  await reader.read();
  await new Promise((r) => setTimeout(r, 700));
  stop.abort();
  await expect.poll(async () => (await one<{ status: string }>("SELECT status FROM messages WHERE role = 'assistant' ORDER BY id DESC LIMIT 1"))!.status, { timeout: 8000 }).toBe('stopped');
  expect(fake.aborted()).toBe(dropped + 1);
  const cost = await spent() - before;
  expect(cost).toBeGreaterThan(2000); // the 1,000 input tokens at least
  expect(cost).toBeLessThan(7000); // but not a full reply
  expect(await rows('SELECT 1 FROM reservations')).toEqual([]);
});

test('ten messages at once cannot overspend a small budget', async () => {
  const b = await person({ budgetUsd: 0.02 });
  const all = await Promise.all(Array.from({ length: 10 }, () => b.chat('hi')));
  expect(all.filter((r) => r.status === 200).length).toBeGreaterThan(0);
  expect(all.every((r) => r.status === 200 || r.error === 'busy' || r.error === 'budget')).toBe(true);
  for (let i = 0; i < 5; i++) await b.chat('more');
  const c = await one<{ used_micros: number; budget_micros: number }>('SELECT used_micros, budget_micros FROM access_codes ORDER BY id DESC LIMIT 1');
  expect(c!.used_micros).toBeLessThanOrEqual(c!.budget_micros);
  expect(await b.chat('one more')).toEqual({ status: 402, error: 'budget' });
});

test("one code can't read or delete another code's chats", async () => {
  const [a, b] = [await person(), await person()];
  const { conversation } = await a.chat('private');
  expect((await b.go(`/api/conversations/${conversation}`)).status).toBe(404);
  expect(await b.chat('x', 'claude-sonnet-5-6', conversation)).toEqual({ status: 404, error: 'generic' });
  await b.go(`/api/conversations/${conversation}`, 'DELETE');
  expect((await a.go(`/api/conversations/${conversation}`)).status).toBe(200);
});

test('revoking a code signs people out at once', async () => {
  const b = await person();
  const { codes } = await (await admin.go('/api/admin/codes')).json();
  await admin.go('/api/admin/codes', 'PATCH', { id: codes[0].id, revoke: true });
  expect((await b.chat('hi')).status).toBe(401);
});

test('other websites cannot act with our cookies', async () => {
  const b = await person();
  for (const url of ['/api/chat', '/api/leave', '/api/prefs']) expect((await b.go(url, 'POST', { text: 'x' }, { origin: 'https://evil.test' })).status, url).toBe(403);
  expect((await admin.go('/api/admin/codes', 'POST', { minutes: 1, budgetUsd: 1, maxDevices: 1 }, { origin: 'https://evil.test' })).status).toBe(403);
});

test('staff can make codes but not change the look or the staff list', async () => {
  expect((await admin.go('/api/admin/staff', 'POST', { email: 'S@example.test', password: 'another long password', role: 'staff' })).status).toBe(200);
  const s = new Browser();
  await s.go('/api/admin/login', 'POST', { email: 's@example.test', password: 'another long password' });
  expect((await s.go('/api/admin/codes', 'POST', { minutes: 5, budgetUsd: 1, maxDevices: 1 })).status).toBe(200);
  expect((await s.go('/api/admin/branding', 'PUT', {})).status).toBe(403);
  expect((await s.go('/api/admin/staff')).status).toBe(403);
  expect((await s.go('/api/admin/upload', 'POST', new Uint8Array([0xff, 0xd8, 0xff]))).status).toBe(403);
  const { staff } = await (await admin.go('/api/admin/staff')).json();
  await admin.go('/api/admin/staff', 'DELETE', { id: staff.at(-1).id });
  expect((await s.go('/api/admin/codes')).status).toBe(401);
});

test('branding and uploads', async () => {
  const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
  const { name } = await (await admin.go('/api/admin/upload', 'POST', png)).json();
  const file = await admin.go(`/files/${name}`);
  expect([file.headers.get('content-type'), file.headers.get('x-content-type-options')]).toEqual(['image/png', 'nosniff']);
  expect((await admin.go('/api/admin/upload', 'POST', new TextEncoder().encode('<svg onload="alert(1)"/>'))).status).toBe(415);
  expect((await admin.go('/api/admin/upload', 'POST', new Uint8Array(4 * 1024 * 1024 + 1))).status).toBe(413);
  expect((await admin.go('/files/..%2F..%2Fpackage.json')).status).toBe(404);
  await admin.go('/api/admin/branding', 'PUT', { name: 'Kelas <b>AI</b>', color: '#0B5FFF', font: 'instrument', logo: name, slides: [] });
  const page = await (await new Browser().go('/enter')).text();
  expect(page).toContain('--brand:#0b5fff');
  expect(page).toContain('Kelas &lt;b&gt;AI&lt;/b&gt;');
});

test('the page follows the language and theme people pick', async () => {
  const b = new Browser();
  await b.go('/api/prefs', 'POST', { lang: 'zh', theme: 'dark' });
  const page = await (await b.go('/enter')).text();
  expect(page).toContain('输入访问码');
  expect(page).toMatch(/<html lang="zh-Hans" data-theme="dark"/);
});

test('pages carry a strict script policy', async () => {
  const res = await new Browser().go('/enter');
  const nonce = /'nonce-([^']+)'/.exec(res.headers.get('content-security-policy')!)![1];
  const html = await res.text();
  expect(html.match(/<script(?![^>]*nonce=)[^>]*>/g)).toBeNull();
  expect(html).toContain(`nonce="${nonce}"`);
});

test('guessing codes is slowed down', async () => {
  const from = { 'x-forwarded-for': 'spoofed, 203.0.113.9' };
  const b = new Browser();
  const tries = [];
  for (let i = 0; i < 11; i++) tries.push((await b.go('/api/enter', 'POST', { code: `AAAA-0000-000${i % 10}` }, from)).status);
  expect(tries.slice(0, 10).every((s) => s === 403)).toBe(true);
  expect(tries[10]).toBe(429);
});
