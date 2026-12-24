import { cookies, headers } from 'next/headers';
import { getBranding } from './branding-store';
import { WORDS, pickLang } from './i18n';

export async function view() {
  const [jar, head, branding] = await Promise.all([cookies(), headers(), getBranding()]);
  const lang = pickLang(jar.get('lang')?.value, head.get('accept-language'));
  return { lang, words: WORDS[lang], branding, theme: jar.get('theme')?.value === 'dark' ? ('dark' as const) : ('light' as const) };
}
