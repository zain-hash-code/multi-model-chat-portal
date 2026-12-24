import type { Model } from './models';
import { demoMode, providerKey } from './models';

export type Turn = { role: 'user' | 'assistant'; content: string };
export type Usage = { input: number; output: number };
export type Chunk = { text: string } | { usage: Partial<Usage> } | { cutOff: true };
export type Ask = { model: Model; turns: Turn[]; maxOutput: number; signal: AbortSignal };

export class ProviderError extends Error {
  constructor(message: string, readonly kind: 'busy' | 'refused' | 'failed') {
    super(message);
  }
}

const SYSTEM = 'You are a helpful assistant in a shared chat portal. Answer in the language the person writes in.';
const BASE = {
  anthropic: () => process.env.ANTHROPIC_BASE_URL_OVERRIDE || 'https://api.anthropic.com',
  openai: () => process.env.OPENAI_BASE_URL_OVERRIDE || 'https://api.openai.com',
  google: () => process.env.GEMINI_BASE_URL_OVERRIDE || 'https://generativelanguage.googleapis.com',
};

/** Server-sent events: yields the data of each event, whatever way the bytes are split up. */
export async function* sse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(bytes, { stream: true });
    let at: RegExpExecArray | null;
    while ((at = /\r?\n\r?\n/.exec(buffer))) {
      const event = buffer.slice(0, at.index);
      buffer = buffer.slice(at.index + at[0].length);
      const data = event.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (data && data !== '[DONE]') yield data;
    }
  }
}

async function post(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ProviderError(`unreachable: ${(error as Error).message}`, 'failed');
  }
  if (!res.ok || !res.body) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new ProviderError(`${res.status} ${detail}`, res.status === 429 || res.status === 529 || res.status === 503 ? 'busy' : 'failed');
  }
  return res.body;
}

async function* anthropic({ model, turns, maxOutput, signal }: Ask): AsyncGenerator<Chunk> {
  const body = await post(`${BASE.anthropic()}/v1/messages`, { 'x-api-key': providerKey('anthropic')!, 'anthropic-version': '2023-06-01' },
    { model: model.id, max_tokens: maxOutput, stream: true, system: SYSTEM, messages: turns }, signal);
  for await (const data of sse(body)) {
    const e = JSON.parse(data);
    if (e.type === 'message_start') yield { usage: { input: e.message.usage.input_tokens, output: e.message.usage.output_tokens } };
    else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') yield { text: e.delta.text };
    else if (e.type === 'message_delta') {
      yield { usage: { output: e.usage.output_tokens } };
      if (e.delta.stop_reason === 'refusal') throw new ProviderError('refused', 'refused');
      if (e.delta.stop_reason === 'max_tokens') yield { cutOff: true };
    } else if (e.type === 'error') throw new ProviderError(e.error?.message ?? 'error', e.error?.type === 'overloaded_error' ? 'busy' : 'failed');
  }
}

async function* openai({ model, turns, maxOutput, signal }: Ask): AsyncGenerator<Chunk> {
  const body = await post(`${BASE.openai()}/v1/responses`, { authorization: `Bearer ${providerKey('openai')}` },
    { model: model.id, instructions: SYSTEM, input: turns, max_output_tokens: maxOutput, stream: true, store: false }, signal);
  for await (const data of sse(body)) {
    const e = JSON.parse(data);
    if (e.type === 'response.output_text.delta') yield { text: e.delta };
    else if (e.type === 'response.completed' || e.type === 'response.incomplete') {
      const u = e.response.usage; // output_tokens already includes reasoning
      if (u) yield { usage: { input: u.input_tokens, output: u.output_tokens } };
      if (e.type === 'response.incomplete') yield { cutOff: true };
    } else if (e.type === 'response.failed' || e.type === 'error') throw new ProviderError(e.response?.error?.message ?? e.message ?? 'error', 'failed');
  }
}

async function* google({ model, turns, maxOutput, signal }: Ask): AsyncGenerator<Chunk> {
  const body = await post(`${BASE.google()}/v1beta/models/${model.id}:streamGenerateContent?alt=sse`, { 'x-goog-api-key': providerKey('google')! }, {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: turns.map((t) => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.content }] })),
    generationConfig: { maxOutputTokens: maxOutput },
  }, signal);
  for await (const data of sse(body)) {
    const e = JSON.parse(data);
    if (e.error) throw new ProviderError(e.error.message, 'failed');
    const c = e.candidates?.[0];
    for (const part of c?.content?.parts ?? []) if (part.text && !part.thought) yield { text: part.text };
    const u = e.usageMetadata; // thinking is billed as output but reported on its own
    if (u) yield { usage: { input: u.promptTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) } };
    if (c?.finishReason === 'MAX_TOKENS') yield { cutOff: true };
    if (e.promptFeedback?.blockReason || c?.finishReason === 'SAFETY') throw new ProviderError('refused', 'refused');
  }
}

async function* demo({ model, turns, signal }: Ask): AsyncGenerator<Chunk> {
  const asked = turns.at(-1)!.content.replace(/\s+/g, ' ').slice(0, 120);
  const text = `**Demo reply, not a real answer from ${model.label}.** This portal has no API keys yet, so the text you see is written by a script.\n\n`
    + `You asked: "${asked}"\n\nEverything around it is real: this message was streamed, saved, and its cost was taken from your access code.\n\n`
    + '- Pick another model at the top\n- Watch the usage bar move\n- Press **Stop** while a reply is being written\n';
  for (const piece of text.match(/\S+\s*/g)!) {
    if (signal.aborted) throw signal.reason;
    yield { text: piece };
    await new Promise((r) => setTimeout(r, 18));
  }
  yield { usage: { input: Math.ceil(turns.reduce((n, t) => n + t.content.length, 0) / 4) + 20, output: Math.ceil(text.length / 4) } };
}

export function stream(ask: Ask): AsyncGenerator<Chunk> {
  if (demoMode()) return demo(ask);
  return { anthropic, openai, google }[ask.model.provider](ask);
}
