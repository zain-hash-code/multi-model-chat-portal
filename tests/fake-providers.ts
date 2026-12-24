// Speaks the streaming formats of Anthropic, OpenAI and Gemini, so the real client code is tested without keys.
import { createServer, type Server } from 'node:http';

export type Seen = { url: string; headers: Record<string, unknown>; body: any };

export async function fakeProviders(): Promise<{ url: string; seen: Seen[]; server: Server; aborted: () => number }> {
  const seen: Seen[] = [];
  let aborted = 0;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    seen.push({ url: req.url!, headers: req.headers, body });
    res.on('close', () => { if (!res.writableFinished) aborted++; });
    const asked = JSON.stringify(body.messages ?? body.input ?? body.contents);
    if (asked.includes('FAIL-NOW')) { res.writeHead(500); return void res.end('{"error":{"message":"boom"}}'); }
    if (asked.includes('TOO-BUSY')) { res.writeHead(529); return void res.end('{}'); }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (e: object) => res.write(`event: x\ndata: ${JSON.stringify(e)}\n\n`);
    const words = ['Hello ', '你好', ' world'];
    // Like the real ones: never more output than the limit, and input that matches the text. "question" asks for round numbers.
    const input = /question|SLOWLY/.test(asked) ? 1000 : Math.ceil(asked.length / 4);
    const limit = body.max_tokens ?? body.max_output_tokens ?? body.generationConfig.maxOutputTokens;
    const slow = asked.includes('SLOWLY');
    const pause = () => new Promise((r) => setTimeout(r, slow ? 150 : 5));
    if (req.url === '/v1/messages') {
      send({ type: 'message_start', message: { usage: { input_tokens: input, output_tokens: 1 } } });
      for (let i = 0; i < (slow ? 100 : 3) && !res.destroyed; i++) { send({ type: 'content_block_delta', delta: { type: 'text_delta', text: words[i % 3] } }); await pause(); }
      send({ type: 'message_delta', delta: { stop_reason: asked.includes('LONG') ? 'max_tokens' : 'end_turn' }, usage: { output_tokens: Math.min(500, limit) } });
    } else if (req.url === '/v1/responses') {
      for (const w of words) { send({ type: 'response.output_text.delta', delta: w }); await pause(); }
      send({ type: 'response.completed', response: { usage: { input_tokens: input, output_tokens: Math.min(500, limit) } } });
    } else {
      send({ candidates: [{ content: { parts: [{ text: 'secret thought', thought: true }] } }] });
      for (const w of words) { send({ candidates: [{ content: { parts: [{ text: w }] } }] }); await pause(); }
      send({ candidates: [{ finishReason: 'STOP' }], usageMetadata: { promptTokenCount: input, candidatesTokenCount: 300, thoughtsTokenCount: 200 } });
    }
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, seen, server, aborted: () => aborted };
}
