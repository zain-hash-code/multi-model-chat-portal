import type { Turn } from './providers';

const MAX_HISTORY = 40_000;

/** Newest messages first until the limit, so a long chat stays affordable. It must start with the person. */
export function trimHistory(all: Turn[]): Turn[] {
  let size = 0;
  const kept: Turn[] = [];
  for (const t of [...all].reverse()) {
    size += t.content.length;
    if (size > MAX_HISTORY && kept.length) break;
    kept.unshift(t);
  }
  while (kept[0]?.role === 'assistant') kept.shift();
  return kept;
}

/** Providers want strictly alternating turns. Failed or empty replies leave gaps, so join neighbours. */
export function alternate(all: Turn[]): Turn[] {
  const out: Turn[] = [];
  for (const t of all) {
    const last = out.at(-1);
    if (!t.content) continue;
    if (last?.role === t.role) last.content += `\n\n${t.content}`;
    else out.push({ ...t });
  }
  return out;
}
