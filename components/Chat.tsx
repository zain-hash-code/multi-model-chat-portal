'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Branding } from '@/lib/branding';
import { timeLeft, type Lang, type Words } from '@/lib/i18n';
import { ApiError, api } from './api';
import { Brand } from './Brand';
import { Prefs } from './Prefs';
import { Slides } from './Slides';

type Message = { id: number | string; role: 'user' | 'assistant'; content: string; model?: string | null; status?: string; note?: string };
type Props = {
  lang: Lang; words: Words; theme: 'light' | 'dark'; branding: Branding; demo: boolean;
  models: { id: string; label: string }[]; usage: number; expiresAt: string; chats: { id: string; title: string }[];
};

export function Chat(p: Props) {
  const { words } = p;
  const router = useRouter();
  const [chats, setChats] = useState(p.chats);
  const [current, setCurrent] = useState<string>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [model, setModel] = useState(p.models[0]?.id ?? '');
  const [usage, setUsage] = useState(p.usage);
  const [expires, setExpires] = useState(p.expiresAt);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [menu, setMenu] = useState(false);
  const [now, setNow] = useState<number>();
  const stop = useRef<AbortController>(undefined);
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);

  const say = useCallback((code: string) => words[`err_${code}` as keyof Words] ?? words.err_generic, [words]);
  const refresh = useCallback(async () => {
    try {
      const me = await api<{ usage: number; expiresAt: string; conversations: Props['chats'] }>('/api/me');
      setUsage(me.usage);
      setExpires(me.expiresAt);
      setChats(me.conversations);
    } catch (x) {
      if ((x as ApiError).status === 401) router.refresh(); // time is up: the server sends them to the code page
    }
  }, [router]);

  useEffect(() => {
    setNow(Date.now());
    const saved = localStorage.getItem('model');
    if (saved && p.models.some((m) => m.id === saved)) setModel(saved);
    const t = setInterval(() => { setNow(Date.now()); if (!document.hidden) void refresh(); }, 30_000);
    return () => clearInterval(t);
  }, [p.models, refresh]);

  useEffect(() => { if (follow.current) log.current?.scrollTo(0, log.current.scrollHeight); }, [messages]);
  useEffect(() => {
    const el = box.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [text]);

  async function open(id: string | undefined) {
    stop.current?.abort();
    setMenu(false);
    setError(undefined);
    setCurrent(id);
    setMessages([]);
    if (!id) return box.current?.focus();
    try {
      const { messages: found } = await api<{ messages: Message[] }>(`/api/conversations/${id}`);
      follow.current = true;
      setMessages(found.map((m) => ({ ...m, note: m.status === 'stopped' ? words.stopped : undefined })));
    } catch (x) {
      setError(say((x as Error).message));
    }
  }

  async function remove(id: string) {
    if (!confirm(words.removeAsk)) return;
    await api(`/api/conversations/${id}`, 'DELETE').catch(() => undefined);
    setChats((c) => c.filter((x) => x.id !== id));
    if (id === current) void open(undefined);
  }

  async function send() {
    const asked = text.trim();
    if (!asked || busy) return;
    const mine = `u${Date.now()}`, reply = `a${Date.now()}`;
    const edit = (change: (m: Message) => Message) => setMessages((all) => all.map((m) => (m.id === reply ? change(m) : m)));
    const undo = (code: string) => { setMessages((all) => all.filter((m) => m.id !== mine && m.id !== reply)); setText(asked); setError(say(code)); };
    const abort = new AbortController();
    stop.current = abort;
    follow.current = true;
    setBusy(true);
    setError(undefined);
    setText('');
    setMessages((all) => [...all, { id: mine, role: 'user', content: asked }, { id: reply, role: 'assistant', content: '', model }]);
    let got = false;
    try {
      const res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: asked, model, conversation: current }), signal: abort.signal });
      if (!res.ok || !res.body) {
        const code = (await res.json().catch(() => ({}))).error ?? 'generic';
        undo(code);
        if (res.status === 401) router.refresh();
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const events = buffer.split('\n\n');
        buffer = events.pop()!;
        for (const line of events) {
          const e = JSON.parse(line.slice(6));
          if (e.type === 'start') setCurrent(e.conversation);
          else if (e.type === 'text') { got = true; edit((m) => ({ ...m, content: m.content + e.text })); }
          else {
            if (typeof e.usage === 'number') setUsage(e.usage);
            if (e.cutOff) edit((m) => ({ ...m, note: words.cutOff }));
            if (e.type === 'error') { if (got) setError(say(e.error)); else undo(e.error); }
          }
        }
      }
    } catch {
      if (abort.signal.aborted) edit((m) => ({ ...m, note: words.stopped }));
      else if (got) setError(words.err_generic);
      else undo('generic');
    } finally {
      setBusy(false);
      setTimeout(refresh, 400);
      box.current?.focus();
    }
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } // isComposing: Chinese input uses Enter
  };
  const label = (id?: string | null) => p.models.find((m) => m.id === id)?.label ?? id;

  return (
    <div className="shell">
      <aside className="side" data-open={menu}>
        <Brand branding={p.branding} />
        <button className="btn" onClick={() => open(undefined)}>{words.newChat}</button>
        <h2>{words.chats}</h2>
        {chats.length === 0 && <p className="hint">{words.noChats}</p>}
        <ul className="chats">
          {chats.map((c) => (
            <li key={c.id} data-on={c.id === current}>
              <button className="open" onClick={() => open(c.id)} aria-current={c.id === current}>{c.title}</button>
              <button className="del" aria-label={`${words.remove}: ${c.title}`} title={words.remove} onClick={() => remove(c.id)}>✕</button>
            </li>
          ))}
        </ul>
        <div className="meter">
          <div className="row"><span><strong>{usage}%</strong> {words.used}</span><span>{now ? timeLeft(new Date(expires).getTime() - now, words) : ''}</span></div>
          <div className={`track${usage >= 90 ? ' high' : ''}`} role="progressbar" aria-valuenow={usage} aria-valuemin={0} aria-valuemax={100} aria-label={words.used}><i style={{ width: `${usage}%` }} /></div>
        </div>
        <div className="prefs"><Prefs lang={p.lang} theme={p.theme} words={words} /><button type="button" onClick={async () => { await api('/api/leave', 'POST').catch(() => undefined); router.refresh(); }}>{words.leave}</button></div>
      </aside>
      {menu && <button className="scrim only-small" aria-label={words.close} onClick={() => setMenu(false)} />}
      <main className="main">
        <div className="bar">
          <button className="plain only-small" onClick={() => setMenu(true)}>{words.menu}</button>
          <label><span>{words.model}</span>
            <select value={model} onChange={(e) => { setModel(e.target.value); localStorage.setItem('model', e.target.value); }} aria-label={words.model}>
              {p.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          {p.demo && <span className="demo">{words.demo}</span>}
        </div>
        <div className="log" ref={log} onScroll={(e) => { const t = e.currentTarget; follow.current = t.scrollHeight - t.scrollTop - t.clientHeight < 80; }}>
          <div aria-live="polite" aria-busy={busy}>
            {messages.length === 0 && !current && <div className="start"><h1>{words.hello}</h1><Slides slides={p.branding.slides} lang={p.lang} words={words} /></div>}
            {messages.map((m) => m.role === 'user' ? <div className="msg user" key={m.id}>{m.content}</div> : (
              <div className="msg" key={m.id}>
                <div className="by">{label(m.model)}</div>
                <div className="md"><Markdown remarkPlugins={[remarkGfm]} components={{
                  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>,
                  img: ({ alt }) => <em>{alt}</em>, // a reply must not make the browser load addresses it picked
                  table: ({ children }) => <div className="tbl"><table>{children}</table></div>,
                }}>{m.content || '…'}</Markdown></div>
                {m.note && <div className="note">{m.note}</div>}
              </div>
            ))}
          </div>
        </div>
        <div className="composer"><div>
          {error && <p className="err" role="alert">{error}</p>}
          <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <textarea ref={box} rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} placeholder={words.placeholder} aria-label={words.placeholder} maxLength={12000} autoFocus />
            {busy ? <button type="button" className="btn" onClick={() => stop.current?.abort()}>{words.stop}</button> : <button className="btn" disabled={!text.trim() || usage >= 100}>{words.send}</button>}
          </form>
        </div></div>
      </main>
    </div>
  );
}
