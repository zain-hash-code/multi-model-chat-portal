import { one, rows } from '@/lib/db';
import { currentAccess, fail, sameOrigin } from '@/lib/http';

const UUID = /^[0-9a-f-]{36}$/;
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const a = await currentAccess();
  if (!a) return fail(401, 'ended');
  const { id } = await params;
  if (!UUID.test(id) || !(await one('SELECT 1 FROM conversations WHERE id = $1 AND code_id = $2', id, a.id))) return fail(404, 'generic');
  return Response.json({
    messages: await rows("SELECT id, role, content, model, status FROM messages WHERE conversation_id = $1 AND NOT (status = 'error' AND content = '') ORDER BY id LIMIT 1000", id),
  });
}

export async function DELETE(_: Request, { params }: Context) {
  if (!(await sameOrigin())) return fail(403, 'generic');
  const a = await currentAccess();
  if (!a) return fail(401, 'ended');
  const { id } = await params;
  if (UUID.test(id)) await rows('DELETE FROM conversations WHERE id = $1 AND code_id = $2', id, a.id);
  return Response.json({ ok: true });
}
