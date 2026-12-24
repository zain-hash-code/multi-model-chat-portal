import list from '@/config/models.json';

export type Provider = 'anthropic' | 'openai' | 'google';
/** Prices are USD per million tokens. Edit config/models.json when a provider changes them. */
export type Model = { id: string; provider: Provider; label: string; inputPrice: number; outputPrice: number; maxOutput: number };

const KEYS: Record<Provider, string> = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', google: 'GEMINI_API_KEY' };

export const providerKey = (p: Provider) => process.env[KEYS[p]]?.trim() || undefined;

/** With no keys at all, every model answers with a clearly labelled demo reply. */
export const demoMode = () => !Object.values(KEYS).some((k) => process.env[k]?.trim());

/** Only models that can really answer are offered. */
export function models(): Model[] {
  const all = list as Model[];
  return demoMode() ? all : all.filter((m) => providerKey(m.provider));
}
