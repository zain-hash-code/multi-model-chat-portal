import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { imageType, uploadDir } from '@/lib/files';
import { currentStaff, fail, sameOrigin } from '@/lib/http';

const LIMIT = 4 * 1024 * 1024;

export async function POST(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'Blocked');
  const staff = await currentStaff();
  if (staff?.role !== 'admin') return fail(staff ? 403 : 401, 'Only admins can upload images.');
  if (Number(request.headers.get('content-length') ?? 0) > LIMIT) return fail(413, 'The image is larger than 4 MB.');
  const data = Buffer.from(await request.arrayBuffer());
  if (data.length > LIMIT) return fail(413, 'The image is larger than 4 MB.');
  const type = imageType(data);
  if (!type) return fail(415, 'Use a PNG, JPG or WebP image.');
  const name = `${randomBytes(16).toString('hex')}.${type}`;
  await mkdir(uploadDir(), { recursive: true });
  await writeFile(path.join(uploadDir(), name), data, { flag: 'wx' });
  return Response.json({ name });
}
