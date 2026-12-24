'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { FONTS, palette, type Branding, type Font } from '@/lib/branding';
import type { CodeRow } from '@/lib/codes';
import { LANGS, LANG_NAMES } from '@/lib/i18n';
import { api } from './api';
import { Brand } from './Brand';

type Me = { id: number; email: string; role: 'admin' | 'staff' };
const usd = (micros: number) => `$${(micros / 1e6).toFixed(micros > 0 && micros < 100_000 ? 3 : 2)}`;
const UNITS = { minutes: 1, hours: 60, days: 1440 } as const;

const span = (minutes: number) => {
  const [n, unit] = minutes >= 1440 ? [minutes / 1440, 'day'] : minutes >= 60 ? [minutes / 60, 'hour'] : [minutes, 'minute'];
  const r = Math.round(n * 10) / 10;
  return `${r} ${unit}${r === 1 ? '' : 's'}`;
};

export function codeStatus(c: CodeRow, now: number): [string, string] {
  if (c.revoked_at) return ['Revoked', 'off'];
  if (c.expires_at && new Date(c.expires_at).getTime() <= now) return ['Expired', 'off'];
  if (c.used_micros >= c.budget_micros) return ['Used up', 'bad'];
  return c.activated_at ? ['Active', 'ok'] : ['Not used yet', 'warn'];
}

export function Admin({ me, branding, theme, codes }: { me: Me; branding: Branding; theme: 'light' | 'dark'; codes: CodeRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<'codes' | 'look' | 'staff'>('codes');
  const tabs = me.role === 'admin' ? (['codes', 'look', 'staff'] as const) : (['codes'] as const);
  return (
    <div className="admin" lang="en">
      <header>
        <Brand branding={branding} />
        <div className="tabs" role="tablist">{tabs.map((t) => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{{ codes: 'Access codes', look: 'Look', staff: 'Staff' }[t]}</button>)}</div>
        <button className="plain" onClick={async () => { await api('/api/admin/logout', 'POST').catch(() => undefined); router.push('/admin/login'); router.refresh(); }}>Sign out</button>
      </header>
      {tab === 'codes' && <Codes first={codes} />}
      {tab === 'look' && <Look first={branding} dark={theme === 'dark'} />}
      {tab === 'staff' && <StaffList me={me} />}
    </div>
  );
}

function Codes({ first }: { first: CodeRow[] }) {
  const [codes, setCodes] = useState(first);
  const [made, setMade] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => 0);
  const load = useCallback(async () => { setCodes((await api<{ codes: CodeRow[] }>('/api/admin/codes')).codes); setNow(Date.now()); }, []);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => { if (!document.hidden) load().catch(() => undefined); }, 15_000); return () => clearInterval(t); }, [load]);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try { await work(); await load(); } catch (x) { setError((x as Error).message === 'generic' ? 'That didn’t work. Please try again.' : (x as Error).message); }
    setBusy(false);
  }
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      const res = await api<{ codes: string[] }>('/api/admin/codes', 'POST', {
        label: f.get('label'), minutes: Math.round(Number(f.get('time')) * UNITS[f.get('unit') as keyof typeof UNITS]),
        budgetUsd: Number(f.get('budget')), maxDevices: Number(f.get('devices')), count: Number(f.get('count')),
      });
      setMade(res.codes);
    });
  }
  const change = (body: object) => run(() => api('/api/admin/codes', 'PATCH', body));

  return (
    <>
      <h1>Access codes</h1>
      <form className="box" onSubmit={create}>
        <h2>Make a code</h2>
        <div className="fields">
          <label className="field">Who is it for?<input name="label" maxLength={80} placeholder="Class 4B" /></label>
          <div className="field"><label htmlFor="time">Time</label><span className="pair"><input id="time" name="time" type="number" min="1" step="any" defaultValue="7" required /><select name="unit" defaultValue="days" aria-label="Unit of time"><option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option></select></span></div>
          <label className="field">Budget in USD<input name="budget" type="number" min="0.01" max="1000" step="0.01" defaultValue="2" required /></label>
          <label className="field">Devices<input name="devices" type="number" min="1" max="100" defaultValue="1" required /></label>
          <label className="field">How many codes<input name="count" type="number" min="1" max="50" defaultValue="1" required /></label>
          <button className="btn" disabled={busy}>Make code</button>
        </div>
        {error && <p className="err" role="alert" style={{ marginTop: 16 }}>{error}</p>}
        {made.length > 0 && <div className="made" role="status">
          <p><strong>Copy {made.length === 1 ? 'this code' : 'these codes'} now.</strong> For safety they are shown only once. The time starts at first use.</p>
          {made.map((c) => <code key={c}>{c}</code>)}
          <button type="button" className="text" onClick={() => navigator.clipboard.writeText(made.join('\n'))}>Copy</button>
        </div>}
      </form>
      {codes.length === 0 ? <p className="hint">No codes yet. Make the first one above.</p> : (
        <div className="scroll"><table className="codes">
          <thead><tr><th>Code</th><th>For</th><th>Status</th><th>Time</th><th>Usage</th><th>Messages</th><th><span className="hint">Change</span></th></tr></thead>
          <tbody>{codes.map((c) => {
            const [word, tone] = codeStatus(c, now || Date.now());
            const share = Math.min(100, (c.used_micros / c.budget_micros) * 100);
            return (
              <tr key={c.id}>
                <td><b>…{c.hint}</b></td><td>{c.label}</td><td><span className={`pill ${tone}`}>{word}</span></td>
                <td>{c.expires_at && !c.revoked_at && now ? (new Date(c.expires_at).getTime() > now ? `${span(Math.ceil((new Date(c.expires_at).getTime() - now) / 60000))} left` : 'Finished') : span(c.minutes)}</td>
                <td><div className={`track${share >= 90 ? ' high' : ''}`}><i style={{ width: `${share}%` }} /></div>{usd(c.used_micros)} of ${(c.budget_micros / 1e6).toFixed(2)}</td>
                <td>{c.messages}</td>
                <td className="acts">{!c.revoked_at && <>
                  <button className="text" disabled={busy} onClick={() => change({ id: c.id, addMinutes: 1440 })}>+1 day</button>
                  <button className="text" disabled={busy} onClick={() => change({ id: c.id, addUsd: 1 })}>+$1</button>
                  <button className="text" disabled={busy} onClick={() => { if (confirm(`Switch off the code …${c.hint}? Anyone using it is signed out.`)) void change({ id: c.id, revoke: true }); }}>Revoke</button>
                </>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </>
  );
}

function Look({ first, dark }: { first: Branding; dark: boolean }) {
  const router = useRouter();
  const [b, setB] = useState(first);
  const [state, setState] = useState<{ error?: string; saved?: boolean; busy?: boolean }>({});
  const set = (change: Partial<Branding>) => { setB({ ...b, ...change }); setState({}); };
  async function upload(file: File | undefined, done: (name: string) => void) {
    if (!file) return;
    setState({ busy: true });
    try {
      const res = await fetch('/api/admin/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      done(data.name);
    } catch (x) { setState({ error: (x as Error).message || 'The upload failed.' }); }
  }
  async function save() {
    setState({ busy: true });
    try { await api('/api/admin/branding', 'PUT', b); setState({ saved: true }); router.refresh(); } catch (x) { setState({ error: (x as Error).message }); }
  }
  const valid = /^#[0-9a-f]{6}$/i.test(b.color);
  const sample = (d: boolean) => {
    const p = palette(valid ? b.color.toLowerCase() : first.color, d);
    const style = { '--brand': p.brand, '--on-brand': p.onBrand, '--brand-text': p.brandText, background: 'var(--panel)', color: 'var(--ink)', fontFamily: b.font === 'system' ? 'system-ui' : `'${FONTS[b.font]}'` } as CSSProperties;
    return <div className="half" data-theme={d ? 'dark' : 'light'} style={style}><Brand branding={b} /><p>Hello! <span style={{ color: 'var(--brand-text)', fontWeight: 600 }}>This is your colour as text.</span></p><span className="btn" style={{ display: 'inline-block' }}>Send</span></div>;
  };
  return (
    <>
      <h1>Look</h1>
      <div className="look">
        <div className="box stack">
          <label className="field">Portal name<input value={b.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} /></label>
          <div className="field"><label htmlFor="hex">Colour</label><span className="swatch"><input type="color" aria-label="Pick a colour" value={valid ? b.color : '#000000'} onChange={(e) => set({ color: e.target.value })} /><input id="hex" value={b.color} maxLength={7} onChange={(e) => set({ color: e.target.value })} /></span><small>Any colour works. Text on it switches between black and white to stay readable.</small></div>
          <label className="field">Font<select value={b.font} onChange={(e) => set({ font: e.target.value as Font })}>{Object.entries(FONTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <div className="field">Logo<span className="prefs"><span className="file"><span className="plain" style={{ display: 'inline-block' }}>{b.logo ? 'Replace logo' : 'Upload logo'}</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload logo" onChange={(e) => upload(e.target.files?.[0], (logo) => set({ logo }))} /></span>{b.logo && <button type="button" onClick={() => set({ logo: '' })}>Remove logo</button>}</span></div>
          <div className="field">Banner slides<small>Shown on the start screen. Up to 8. If a language is empty, the English text is used.</small></div>
          {b.slides.map((s, i) => {
            const edit = (slides: Branding['slides']) => set({ slides });
            return <div className="slide" key={s.image}><img src={`/files/${s.image}`} alt="" /><div className="stack" style={{ gap: 8 }}>{LANGS.map((l) => <input key={l} className="input" aria-label={`Slide ${i + 1}, ${LANG_NAMES[l]}`} placeholder={LANG_NAMES[l]} maxLength={160} value={s.text[l]} onChange={(e) => edit(b.slides.map((x, n) => (n === i ? { ...x, text: { ...x.text, [l]: e.target.value } } : x)))} />)}</div>
              <div><button className="text" disabled={i === 0} onClick={() => { const n = [...b.slides]; [n[i - 1], n[i]] = [n[i]!, n[i - 1]!]; edit(n); }}>Move up</button><br /><button className="text" onClick={() => edit(b.slides.filter((_, n) => n !== i))}>Remove</button></div></div>;
          })}
          {b.slides.length < 8 && <span className="file" style={{ justifySelf: 'start' }}><span className="plain" style={{ display: 'inline-block' }}>Add a slide</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Add a slide" onChange={(e) => { void upload(e.target.files?.[0], (image) => set({ slides: [...b.slides, { image, text: { en: '', zh: '', id: '' } }] })); e.target.value = ''; }} /></span>}
          {state.error && <p className="err" role="alert">{state.error}</p>}
          <div className="saverow"><button className="btn" disabled={state.busy} onClick={save}>Save look</button>{state.saved && <span role="status">Saved. Everyone sees it on their next page load.</span>}</div>
        </div>
        <div className="preview" aria-label="Preview in light and dark mode">{sample(dark)}{sample(!dark)}</div>
      </div>
    </>
  );
}

function StaffList({ me }: { me: Me }) {
  const [staff, setStaff] = useState<Me[]>([]);
  const [error, setError] = useState<string>();
  const load = useCallback(async () => setStaff((await api<{ staff: Me[] }>('/api/admin/staff')).staff), []);
  useEffect(() => { load().catch((x) => setError(x.message)); }, [load]);
  const run = async (work: () => Promise<unknown>) => { setError(undefined); try { await work(); await load(); return true; } catch (x) { setError((x as Error).message); return false; } };
  return (
    <>
      <h1>Staff</h1>
      <form className="box" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget, f = new FormData(form); if (await run(() => api('/api/admin/staff', 'POST', Object.fromEntries(f)))) form.reset(); }}>
        <h2>Add someone</h2>
        <div className="fields">
          <label className="field">Email<input name="email" type="email" required autoComplete="off" /></label>
          <label className="field">Password<input name="password" type="password" minLength={12} required autoComplete="new-password" /></label>
          <label className="field">Role<select name="role" defaultValue="staff"><option value="staff">Staff: access codes</option><option value="admin">Admin: everything</option></select></label>
          <button className="btn">Add</button>
        </div>
        {error && <p className="err" role="alert" style={{ marginTop: 16 }}>{error}</p>}
      </form>
      <div className="scroll"><table className="codes" style={{ minWidth: 0 }}><thead><tr><th>Email</th><th>Role</th><th /></tr></thead><tbody>{staff.map((s) => <tr key={s.id}><td>{s.email}</td><td>{s.role === 'admin' ? 'Admin' : 'Staff'}</td><td className="acts">{s.id !== me.id && <button className="text" onClick={() => { if (confirm(`Remove ${s.email}? They are signed out right away.`)) void run(() => api('/api/admin/staff', 'DELETE', { id: s.id })); }}>Remove</button>}</td></tr>)}</tbody></table></div>
    </>
  );
}
