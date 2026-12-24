import { LANGS, type Lang } from './i18n';

export const FONTS = { figtree: 'Figtree', instrument: 'Instrument Sans', schibsted: 'Schibsted Grotesk', system: 'System font' } as const;
export type Font = keyof typeof FONTS;
export type Slide = { image: string; text: Record<Lang, string> };
export type Branding = { name: string; color: string; font: Font; logo: string; slides: Slide[] };

export const DEFAULT: Branding = { name: 'Study Portal', color: '#8a1c5b', font: 'figtree', logo: '', slides: [] };
export const FILE = /^[a-f0-9]{32}\.(png|jpg|webp)$/;

/** Accept only known shapes: these values end up in CSS and in image addresses. */
export function parseBranding(raw: Record<string, unknown>): Branding | undefined {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  const color = typeof raw.color === 'string' ? raw.color.toLowerCase() : '';
  const logo = raw.logo === '' || (typeof raw.logo === 'string' && FILE.test(raw.logo)) ? (raw.logo as string) : undefined;
  if (!name || !/^#[0-9a-f]{6}$/.test(color) || !(String(raw.font) in FONTS) || logo === undefined || !Array.isArray(raw.slides) || raw.slides.length > 8) return undefined;
  const slides: Slide[] = [];
  for (const s of raw.slides as { image?: unknown; text?: Record<string, unknown> }[]) {
    if (typeof s?.image !== 'string' || !FILE.test(s.image)) return undefined;
    slides.push({ image: s.image, text: Object.fromEntries(LANGS.map((l) => [l, String(s.text?.[l] ?? '').trim().slice(0, 160)])) as Record<Lang, string> });
  }
  return { name, color, font: raw.font as Font, logo, slides };
}

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const lum = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(rgb(a)), lum(rgb(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const mix = (hex: string, towards: number, amount: number) =>
  '#' + rgb(hex).map((v) => Math.round(v + (towards - v) * amount).toString(16).padStart(2, '0')).join('');

/** Any brand colour works: text on it, and the colour used as text, are adjusted until they are readable. */
export function palette(color: string, dark: boolean) {
  const surface = dark ? '#201f26' : '#ffffff'; // the lightest dark surface and the lightest light one
  let text = color;
  for (let i = 1; contrast(text, surface) < (dark ? 5.5 : 4.6) && i <= 20; i++) text = mix(color, dark ? 255 : 0, i * 0.05);
  return { brand: color, onBrand: contrast(color, '#ffffff') >= contrast(color, '#141218') ? '#ffffff' : '#141218', brandText: text };
}
