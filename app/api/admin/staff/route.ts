import { one, rows } from '@/lib/db';
import { currentStaff, fail, readJson, sameOrigin } from '@/lib/http';
import { hashPassword } from '@/lib/staff';

async function admin() {
  if (!(await sameOrigin())) return fail(403, 'Blocked');
  const me = await currentStaff();
  if (!me) return fail(401, 'Sign in again');
  return me.role === 'admin' ? me : fail(403, 'Only admins can manage staff.');
}

export async function GET() {
  const me = await currentStaff();
  if (me?.role !== 'admin') return fail(me ? 403 : 401, 'Only admins can manage staff.');
  return Response.json({ staff: await rows('SELECT id, email, role FROM staff ORDER BY id') });
}

export async function POST(request: Request) {
  const me = await admin();
  if (me instanceof Response) return me;
  const b = await readJson(request, 2000);
  const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : '';
  const role = b?.role === 'admin' ? 'admin' : 'staff';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || typeof b?.password !== 'string' || b.password.length < 12 || b.password.length > 200) return fail(400, 'Enter an email address and a password of at least 12 characters.');
  const made = await one('INSERT INTO staff(email, password_hash, role) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id', email, await hashPassword(b.password), role);
  return made ? Response.json({ ok: true }) : fail(409, 'Someone with that email already has an account.');
}

export async function DELETE(request: Request) {
  const me = await admin();
  if (me instanceof Response) return me;
  const id = (await readJson(request, 1000))?.id;
  if (id === me.id) return fail(400, 'You can’t remove your own account.');
  if (typeof id === 'number') await rows('DELETE FROM staff WHERE id = $1', id);
  return Response.json({ ok: true });
}
