'use client';

import { useRouter } from 'next/navigation';
import { LANGS, LANG_NAMES, type Lang, type Words } from '@/lib/i18n';
import { api } from './api';

export function Prefs({ lang, theme, words }: { lang: Lang; theme: 'light' | 'dark'; words: Words }) {
  const router = useRouter();
  const save = async (change: { lang?: string; theme?: string }) => {
    await api('/api/prefs', 'POST', change).catch(() => undefined);
    router.refresh();
  };
  return (
    <div className="prefs">
      <select aria-label={words.language} value={lang} onChange={(e) => save({ lang: e.target.value })}>
        {LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
      </select>
      <button type="button" onClick={() => save({ theme: theme === 'dark' ? 'light' : 'dark' })}>{theme === 'dark' ? words.light : words.dark}</button>
    </div>
  );
}
