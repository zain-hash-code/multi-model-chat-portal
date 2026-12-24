import { tx, rows } from './db';
import type { Model } from './models';

/** Fewer output tokens than this isn't worth starting a reply for. */
export const MIN_OUTPUT = 200;
export const MAX_PARALLEL = 3;

/** Token estimate for the text we send. Slightly high on purpose, and Chinese counts as about one token per character. */
export function estimateTokens(text: string): number {
  let wide = 0;
  for (const c of text) if (c.codePointAt(0)! > 0x2e7f) wide++;
  return Math.ceil((text.length - wide) / 3.2 + wide * 1.2) + 8;
}

/** Price per million tokens is the same number as micros per token. */
export const costMicros = (m: Model, input: number, output: number) => Math.ceil(input * m.inputPrice + output * m.outputPrice);

export type Reservation = { ok: true; id: string; maxOutput: number } | { ok: false; reason: 'budget' | 'busy' | 'ended' };

/**
 * Set aside the most this reply can cost. The row lock makes parallel requests wait for each other, so together they can't
 * pass the budget. When little is left, the reply gets a shorter limit instead of being refused.
 */
export async function reserve(codeId: number, model: Model, inputTokens: number): Promise<Reservation> {
  return tx(async (query) => {
    const [code] = await query<{ left: number; open: boolean }>(
      'SELECT budget_micros - used_micros AS left, revoked_at IS NULL AND expires_at > now() AS open FROM access_codes WHERE id = $1 FOR UPDATE', codeId);
    if (!code?.open) return { ok: false, reason: 'ended' };
    await query("DELETE FROM reservations WHERE code_id = $1 AND created_at < now() - interval '10 minutes'", codeId); // left by a crash
    const [held] = await query<{ micros: number; n: number }>('SELECT COALESCE(sum(micros), 0)::bigint AS micros, count(*)::int AS n FROM reservations WHERE code_id = $1', codeId);
    if (held!.n >= MAX_PARALLEL) return { ok: false, reason: 'busy' };
    const free = code.left - held!.micros - Math.ceil(inputTokens * model.inputPrice);
    const maxOutput = Math.min(model.maxOutput, Math.floor(free / model.outputPrice));
    if (maxOutput < MIN_OUTPUT) return { ok: false, reason: 'budget' };
    const [r] = await query<{ id: string }>('INSERT INTO reservations(code_id, micros) VALUES ($1,$2) RETURNING id', codeId, costMicros(model, inputTokens, maxOutput));
    return { ok: true, id: r!.id, maxOutput };
  });
}

/** Swap the reservation for the real cost and save the reply, in one step. */
export async function settle(o: {
  reservation: string; codeId: number; messageId: number; content: string; status: 'done' | 'stopped' | 'error';
  input: number; output: number; micros: number;
}): Promise<{ used_micros: number; budget_micros: number }> {
  return tx(async (query) => {
    await query('DELETE FROM reservations WHERE id = $1', o.reservation);
    await query('UPDATE messages SET content = $2, status = $3, input_tokens = $4, output_tokens = $5, cost_micros = $6 WHERE id = $1',
      o.messageId, o.content, o.status, o.input, o.output, o.micros);
    const [code] = await query<{ used_micros: number; budget_micros: number }>(
      'UPDATE access_codes SET used_micros = used_micros + $2 WHERE id = $1 RETURNING used_micros, budget_micros', o.codeId, o.micros);
    return code!;
  });
}

export const release = (reservation: string) => rows('DELETE FROM reservations WHERE id = $1', reservation);

/** 0 to 100. Any use at all shows as at least 1, and 100 appears only when it is really used up. */
export function percent(used: number, budget: number): number {
  if (used <= 0) return 0;
  return used >= budget ? 100 : Math.min(99, Math.max(1, Math.round((used / budget) * 100)));
}
