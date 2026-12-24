import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { FILE } from '@/lib/branding';
import { uploadDir } from '@/lib/files';

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!FILE.test(name)) return new Response('Not found', { status: 404 });
  try {
    const data = await readFile(path.join(uploadDir(), name));
    return new Response(new Uint8Array(data), { headers: { 'content-type': TYPES[name.split('.')[1]!]!, 'cache-control': 'public, max-age=31536000, immutable' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
