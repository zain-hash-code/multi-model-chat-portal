import { enter } from '@/lib/codes';
import { SESSION, clientIp, countAttempt, fail, readJson, sameOrigin, setSession, tooMany } from '@/lib/http';

export async function POST(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'generic');
  const key = `enter:${await clientIp()}`;
  if (await tooMany(key, 10, 10)) return fail(429, 'slow');
  const code = (await readJson(request, 1000))?.code;
  const result = typeof code === 'string' && code.length <= 60 ? await enter(code) : ({ ok: false, reason: 'unknown' } as const);
  if (!result.ok) {
    if (result.reason === 'unknown') await countAttempt(key);
    return fail(403, result.reason);
  }
  await setSession(SESSION, result.token, result.expiresAt);
  return Response.json({ ok: true });
}
