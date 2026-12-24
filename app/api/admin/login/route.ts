import { STAFF, clientIp, countAttempt, fail, readJson, sameOrigin, setSession, tooMany } from '@/lib/http';
import { staffLogin } from '@/lib/staff';

export async function POST(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'Blocked');
  const key = `staff:${await clientIp()}`;
  if (await tooMany(key, 8, 15)) return fail(429, 'Too many tries. Wait 15 minutes and try again.');
  const body = await readJson(request, 2000);
  const done = typeof body?.email === 'string' && typeof body.password === 'string' ? await staffLogin(body.email, body.password.slice(0, 200)) : undefined;
  if (!done) {
    await countAttempt(key);
    return fail(403, 'That email and password don’t match.');
  }
  await setSession(STAFF, done.token, done.expires);
  return Response.json({ ok: true });
}
