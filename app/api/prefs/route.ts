import { cookies } from 'next/headers';
import { isLang } from '@/lib/i18n';
import { fail, readJson, sameOrigin } from '@/lib/http';

export async function POST(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'generic');
  const body = await readJson(request, 1000);
  const jar = await cookies();
  const keep = { path: '/', maxAge: 31_536_000, sameSite: 'lax' as const };
  if (isLang(body?.lang)) jar.set('lang', body.lang, keep);
  if (body?.theme === 'dark' || body?.theme === 'light') jar.set('theme', body.theme, keep);
  return Response.json({ ok: true });
}
