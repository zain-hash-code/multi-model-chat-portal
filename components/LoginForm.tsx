'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from './api';

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <form lang="en" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      setBusy(true);
      setError(undefined);
      try {
        await api('/api/admin/login', 'POST', { email: f.get('email'), password: f.get('password') });
        router.push('/admin');
        router.refresh();
      } catch (x) {
        setError((x as Error).message === 'generic' ? 'Something went wrong. Please try again.' : (x as Error).message);
        setBusy(false);
      }
    }}>
      <h1>Staff sign in</h1>
      <label className="field">Email<input name="email" type="email" autoComplete="username" required /></label>
      <label className="field">Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}
