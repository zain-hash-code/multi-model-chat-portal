import { STAFF, endSession, fail, sameOrigin } from '@/lib/http';

export async function POST() {
  if (!(await sameOrigin())) return fail(403, 'Blocked');
  await endSession(STAFF);
  return Response.json({ ok: true });
}
