import { DEFAULT, type Branding } from './branding';
import { one, rows } from './db';

export async function getBranding(): Promise<Branding> {
  const row = await one<{ value: Partial<Branding> }>("SELECT value FROM settings WHERE key = 'branding'");
  return { ...DEFAULT, ...row?.value };
}

export async function saveBranding(b: Branding) {
  await rows("INSERT INTO settings(key, value) VALUES ('branding', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value", JSON.stringify(b));
}
