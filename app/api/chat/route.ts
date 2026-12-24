import { costMicros, estimateTokens, percent, release, reserve, settle } from '@/lib/budget';
import { one, rows } from '@/lib/db';
import { currentAccess, fail, readJson, sameOrigin } from '@/lib/http';
import { models } from '@/lib/models';
import { alternate, trimHistory } from '@/lib/history';
import { ProviderError, stream, type Turn } from '@/lib/providers';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_TEXT = 12_000;
const UUID = /^[0-9a-f-]{36}$/;

export async function POST(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'origin');
  const access = await currentAccess();
  if (!access) return fail(401, 'ended');
  const body = await readJson(request);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const model = models().find((m) => m.id === body?.model);
  if (!text || text.length > MAX_TEXT || !model) return fail(400, 'generic');

  let conversation = typeof body?.conversation === 'string' && UUID.test(body.conversation) ? body.conversation : undefined;
  if (conversation && !(await one('SELECT 1 FROM conversations WHERE id = $1 AND code_id = $2', conversation, access.id))) return fail(404, 'generic');

  const history = conversation
    ? await rows<Turn>("SELECT role, content FROM (SELECT id, role, content FROM messages WHERE conversation_id = $1 AND status <> 'streaming' ORDER BY id DESC LIMIT 60) t ORDER BY id", conversation)
    : [];
  const turns = trimHistory(alternate([...history, { role: 'user', content: text }]));
  const guess = turns.reduce((n, t) => n + estimateTokens(t.content), 60);
  const held = await reserve(access.id, model, guess);
  if (!held.ok) return fail(held.reason === 'busy' ? 429 : held.reason === 'ended' ? 401 : 402, held.reason);

  let messageId: number;
  try {
    conversation ??= (await one<{ id: string }>('INSERT INTO conversations(code_id, title) VALUES ($1,$2) RETURNING id', access.id, [...text.replace(/\s+/g, ' ')].slice(0, 60).join('')))!.id;
    await rows("INSERT INTO messages(conversation_id, role, content) VALUES ($1,'user',$2)", conversation, text);
    messageId = (await one<{ id: number }>("INSERT INTO messages(conversation_id, role, content, model, status) VALUES ($1,'assistant','',$2,'streaming') RETURNING id", conversation, model.id))!.id;
    await rows('UPDATE conversations SET updated_at = now() WHERE id = $1', conversation);
  } catch (error) {
    await release(held.id);
    throw error;
  }

  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(new ProviderError('timeout', 'failed')), 240_000);
  request.signal.addEventListener('abort', () => stop.abort(), { once: true });
  const encoder = new TextEncoder();

  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: object) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          open = false; // the browser went away
        }
      };
      let reply = '';
      let input = 0;
      let output = 0;
      let cutOff = false;
      let status: 'done' | 'stopped' | 'error' = 'done';
      let problem: string | undefined;
      send({ type: 'start', conversation, message: messageId });
      try {
        for await (const chunk of stream({ model, turns, maxOutput: held.maxOutput, signal: stop.signal })) {
          if ('text' in chunk) {
            reply += chunk.text;
            send({ type: 'text', text: chunk.text });
          } else if ('usage' in chunk) {
            input = chunk.usage.input ?? input;
            output = chunk.usage.output ?? output;
          } else cutOff = true;
        }
      } catch (error) {
        const byPerson = stop.signal.aborted && !(stop.signal.reason instanceof ProviderError);
        status = byPerson ? 'stopped' : 'error';
        if (!byPerson) {
          problem = `provider_${error instanceof ProviderError ? error.kind : 'failed'}`;
          console.error('provider', model.id, error instanceof Error ? error.message : error);
        }
      } finally {
        clearTimeout(timer);
      }
      // A stopped reply never gets the provider's final count, but the tokens were still used, so estimate them.
      if (status !== 'done' && reply) output = Math.max(output, estimateTokens(reply));
      if (reply && !input) input = guess;
      const failedEmpty = status === 'error' && !reply;
      const micros = failedEmpty ? 0 : costMicros(model, input, output);
      try {
        const now = await settle({ reservation: held.id, codeId: access.id, messageId, content: reply, status, input, output, micros });
        const usage = percent(now.used_micros, now.budget_micros);
        if (problem) send({ type: 'error', error: problem, usage });
        else send({ type: 'done', status, cutOff: cutOff || undefined, usage });
      } catch (error) {
        console.error('settle', error); // the reservation stays for 10 minutes, so the budget is still protected
        send({ type: 'error', error: 'generic' });
      }
      if (open) controller.close();
    },
    cancel() {
      stop.abort();
    },
  });
  return new Response(out, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}

