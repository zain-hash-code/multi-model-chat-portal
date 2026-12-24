import { parseBranding } from '@/lib/branding';
import { saveBranding } from '@/lib/branding-store';
import { currentStaff, fail, readJson, sameOrigin } from '@/lib/http';

export async function PUT(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'Blocked');
  const staff = await currentStaff();
  if (!staff) return fail(401, 'Sign in again');
  if (staff.role !== 'admin') return fail(403, 'Only admins can change the look.');
  const branding = parseBranding((await readJson(request)) ?? {});
  if (!branding) return fail(400, 'Give the portal a name and a colour like #8a1c5b.');
  await saveBranding(branding);
  return Response.json({ ok: true });
}
