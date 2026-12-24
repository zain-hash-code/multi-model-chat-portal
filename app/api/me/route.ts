import { percent } from '@/lib/budget';
import { rows } from '@/lib/db';
import { currentAccess, fail } from '@/lib/http';

export async function GET() {
  const a = await currentAccess();
  if (!a) return fail(401, 'ended');
  return Response.json({
    usage: percent(a.used_micros, a.budget_micros),
    expiresAt: a.expires_at,
    conversations: await rows('SELECT id, title FROM conversations WHERE code_id = $1 ORDER BY updated_at DESC LIMIT 200', a.id),
  });
}
