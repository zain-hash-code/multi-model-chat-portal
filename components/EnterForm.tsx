'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { Words } from '@/lib/i18n';
import { ApiError, api } from './api';

export function EnterForm({ words }: { words: Words }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '').trim();
    if (!code) return;
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/enter', 'POST', { code });
      router.push('/');
      router.refresh();
    } catch (x) {
      setError(words[`err_${(x as ApiError).message}` as keyof Words] ?? words.err_generic);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <h1>{words.enterTitle}</h1>
      <p>{words.enterHelp}</p>
      <label className="field">{words.code}
        <input className="codebox" name="code" placeholder="XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} required aria-invalid={!!error} aria-describedby="code-error" />
      </label>
      {error && <p className="err" id="code-error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? words.entering : words.enter}</button>
    </form>
  );
}
