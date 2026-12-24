import { SESSION, endSession, fail, sameOrigin } from '@/lib/http';

export async function POST() {
  if (!(await sameOrigin())) return fail(403, 'generic');
  await endSession(SESSION);
  return Response.json({ ok: true });
}
