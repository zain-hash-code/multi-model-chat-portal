import path from 'node:path';

export const uploadDir = () => path.resolve(process.env.UPLOAD_DIR || './data/uploads');

/** Looks at the file itself, not its name. SVG is left out because it can carry scripts. */
export function imageType(b: Buffer): 'png' | 'jpg' | 'webp' | undefined {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return undefined;
}
