import type { Metadata } from 'next';
import type { CSSProperties, ReactNode } from 'react';
import './globals.css';
import { FONTS, palette } from '@/lib/branding';
import { view } from '@/lib/view';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await view()).branding.name, robots: { index: false } };
}

export default async function Layout({ children }: { children: ReactNode }) {
  const { lang, theme, branding } = await view();
  const p = palette(branding.color, theme === 'dark');
  const style = { '--brand': p.brand, '--on-brand': p.onBrand, '--brand-text': p.brandText, '--font': branding.font === 'system' ? 'system-ui' : `'${FONTS[branding.font]}'` } as CSSProperties;
  return (
    <html lang={lang === 'zh' ? 'zh-Hans' : lang} data-theme={theme} style={style}>
      <body>{children}</body>
    </html>
  );
}
