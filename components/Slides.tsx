'use client';

import { useEffect, useState } from 'react';
import type { Slide } from '@/lib/branding';
import type { Lang, Words } from '@/lib/i18n';

export function Slides({ slides, lang, words }: { slides: Slide[]; lang: Lang; words: Words }) {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setAt((n) => (n + 1) % slides.length), 7000);
    return () => clearInterval(t);
  }, [held, slides.length]);
  const slide = slides[at % slides.length];
  if (!slide) return null;
  const text = slide.text[lang] || slide.text.en;
  const go = (by: number) => { setHeld(true); setAt((at + by + slides.length) % slides.length); };
  return (
    <section className="slides" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}>
      <img src={`/files/${slide.image}`} alt="" />
      {text && <p>{text}</p>}
      {slides.length > 1 && <div><button type="button" aria-label={words.previous} onClick={() => go(-1)}>‹</button><button type="button" aria-label={words.next} onClick={() => go(1)}>›</button></div>}
    </section>
  );
}
