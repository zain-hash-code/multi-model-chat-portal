import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { costMicros, estimateTokens, percent } from '@/lib/budget';
import { DEFAULT, contrast, palette, parseBranding } from '@/lib/branding';
import { newCode, normalise } from '@/lib/codes';
import { imageType } from '@/lib/files';
import { alternate, trimHistory } from '@/lib/history';
import { LANGS, WORDS, pickLang, timeLeft } from '@/lib/i18n';
import { models, type Model } from '@/lib/models';
import { sse, stream } from '@/lib/providers';
import { fakeProviders } from './fake-providers';

test('codes survive the way people type them', () => {
  const code = newCode();
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
  expect(normalise(` ${code.toLowerCase().replaceAll('-', ' ')} `)).toBe(code.replaceAll('-', ''));
  expect(normalise('oIl0')).toBe('0110');
});

test('usage bar: any use shows, and 100 means used up', () => {
  expect([percent(0, 100), percent(1, 1e6), percent(500, 1000), percent(9999, 10000), percent(10000, 10000), percent(12000, 10000)]).toEqual([0, 1, 50, 99, 100, 100]);
});

test('cost is in micros and rounds up', () => {
  const m = { inputPrice: 2, outputPrice: 10 } as Model;
  expect(costMicros(m, 1000, 500)).toBe(7000);
  expect(costMicros({ ...m, inputPrice: 0.1 }, 1, 0)).toBe(1);
  expect(estimateTokens('你好世界')).toBeGreaterThanOrEqual(4);
});

test('history alternates, starts with the person and stays short', () => {
  const t = alternate([{ role: 'user', content: 'a' }, { role: 'assistant', content: '' }, { role: 'user', content: 'b' }, { role: 'assistant', content: 'c' }]);
  expect(t).toEqual([{ role: 'user', content: 'a\n\nb' }, { role: 'assistant', content: 'c' }]);
  const long = trimHistory([{ role: 'user', content: 'x'.repeat(39_000) }, { role: 'assistant', content: 'y'.repeat(5000) }, { role: 'user', content: 'now' }]);
  expect(long).toEqual([{ role: 'user', content: 'now' }]);
});

test('every language has every text', () => {
  for (const l of LANGS) for (const [k, v] of Object.entries(WORDS[l])) expect(v, `${l}.${k}`).toBeTruthy();
  expect(pickLang(undefined, 'zh-CN,zh;q=0.9')).toBe('zh');
  expect(pickLang(undefined, 'ms-MY,en')).toBe('id');
  expect(pickLang('xx', 'fr')).toBe('en');
  expect(timeLeft(90 * 60_000, WORDS.en)).toBe('90 min left');
  expect(timeLeft(3 * 86_400_000, WORDS.zh)).toBe('剩余 3 天');
});

test('any brand colour stays readable in both modes', () => {
  for (const c of ['#ffff00', '#000000', '#ffffff', '#8a1c5b', '#7f7f7f', '#00ff88']) {
    for (const dark of [false, true]) {
      const p = palette(c, dark);
      expect(contrast(p.brand, p.onBrand), `${c} text on brand`).toBeGreaterThanOrEqual(4.3);
      expect(contrast(p.brandText, dark ? '#201f26' : '#ffffff'), `${c} brand as text`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('branding refuses anything that could break out of CSS or an address', () => {
  expect(parseBranding({ ...DEFAULT })).toEqual(DEFAULT);
  for (const bad of [{ color: 'red;}body{display:none' }, { font: 'Comic' }, { logo: '../../etc/passwd' }, { logo: 'https://evil.test/x.png' }, { name: ' ' }, { slides: [{ image: 'x.svg' }] }, { slides: 'x' }]) {
    expect(parseBranding({ ...DEFAULT, ...bad }), JSON.stringify(bad)).toBeUndefined();
  }
});

test('images are recognised by content', () => {
  expect(imageType(Buffer.from('<svg onload=alert(1)>'))).toBeUndefined();
  expect(imageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
});

test('SSE survives any split, even inside a Chinese character', async () => {
  const bytes = new TextEncoder().encode('data: {"t":"你好"}\r\n\r\n: ping\n\ndata: {"t":"b"}\n\ndata: [DONE]\n\n');
  for (const size of [1, 2, 3, 7, 100]) {
    const body = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } });
    const out: string[] = [];
    for await (const d of sse(body)) out.push(JSON.parse(d).t);
    expect(out).toEqual(['你好', 'b']);
  }
});

describe('providers', () => {
  let fake: Awaited<ReturnType<typeof fakeProviders>>;
  beforeAll(async () => {
    fake = await fakeProviders();
    Object.assign(process.env, { ANTHROPIC_API_KEY: 'k1', OPENAI_API_KEY: 'k2', GEMINI_API_KEY: 'k3', ANTHROPIC_BASE_URL_OVERRIDE: fake.url, OPENAI_BASE_URL_OVERRIDE: fake.url, GEMINI_BASE_URL_OVERRIDE: fake.url });
  });
  afterAll(() => {
    fake.server.close();
    for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']) delete process.env[k];
  });

  test.each(['anthropic', 'openai', 'google'] as const)('%s: text, usage and limits', async (provider) => {
    const model = models().find((m) => m.provider === provider)!;
    let text = '';
    const usage = { input: 0, output: 0 };
    for await (const c of stream({ model, turns: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'a question' }], maxOutput: 777, signal: new AbortController().signal })) {
      if ('text' in c) text += c.text;
      else if ('usage' in c) Object.assign(usage, Object.fromEntries(Object.entries(c.usage).filter(([, v]) => v !== undefined)));
    }
    expect(text).toBe('Hello 你好 world'); // Gemini's private thinking is not shown
    expect(usage).toEqual({ input: 1000, output: 500 }); // but it is counted
    expect(JSON.stringify(fake.seen.at(-1)!.body)).toContain('777');
  });
});
