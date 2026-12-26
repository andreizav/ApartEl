import { existsSync } from 'node:fs';

export const KINDS = ['local', 'openai', 'anthropic', 'gemini', 'openrouter', 'groq', 'deepseek', 'mistral', 'custom'] as const;
export type ProviderKind = (typeof KINDS)[number];

export interface Preset {
  kind: ProviderKind;
  name: string;
  baseUrl: string;
  /** Page where the key is issued. */
  keyUrl: string | null;
}

const inContainer = existsSync('/.dockerenv');

export const localUrl = (): string =>
  process.env.LOCAL_AI_URL?.trim().replace(/\/+$/, '') || `http://${inContainer ? 'host.docker.internal' : '127.0.0.1'}:10100/inference/v1`;

export const presets = (): Preset[] => [
  { kind: 'local', name: 'Локальная модель', baseUrl: localUrl(), keyUrl: null },
  { kind: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys' },
  { kind: 'anthropic', name: 'Claude', baseUrl: 'https://api.anthropic.com/v1', keyUrl: 'https://platform.claude.com/settings/keys' },
  {
    kind: 'gemini',
    name: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  { kind: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys' },
  { kind: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys' },
  { kind: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { kind: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys' },
  { kind: 'custom', name: 'Другой сервер', baseUrl: '', keyUrl: null },
];

export interface ModelInfo {
  id: string;
  name: string;
  vision: boolean | null;
  tools: boolean | null;
}

/** Automatic choice: understands pictures and tools, and is the quickest of its family. */
export function pickModel(kind: ProviderKind, models: ModelInfo[]): string | null {
  const usable = models.filter(
    (m) =>
      !/embed|whisper|tts|audio|image|moderation|rerank|realtime|guard|dall|imagen|veo|ocr|transcri|sora|aqa|robotics|computer-use/i.test(
        m.id,
      ),
  );
  if (!usable.length) return null;
  const score = (m: ModelInfo): number => {
    const id = m.id.toLowerCase();
    let s = (m.vision ? 4 : 0) + (m.tools ? 4 : 0);
    if (/uncensored|abliterated/.test(id)) s -= 20;
    if (/preview|exp|beta|legacy|instruct-0|:free/.test(id)) s -= 3;
    if (kind === 'local') s -= Number(/(\d+)b\b/.exec(id)?.[1] ?? 200) / 40;
    if (kind === 'anthropic') s += /sonnet/.test(id) ? 6 : /haiku/.test(id) ? 3 : 0;
    if (kind === 'openai') s += /^gpt-[\d.]+-mini$/.test(id) ? 6 : /^gpt-[\d.]+$/.test(id) ? 4 : 0;
    if (kind === 'gemini') s += /flash/.test(id) && !/lite/.test(id) ? 6 : 0;
    if (kind === 'mistral') s += /mistral-(medium|large)-latest/.test(id) ? 5 : 0;
    if (kind === 'deepseek') s += /chat/.test(id) ? 3 : 0;
    // The highest version within a family wins.
    return s + Math.min(9, Number(/(\d+(?:\.\d+)?)/.exec(id.replace(/^.*\//, ''))?.[1] ?? 0)) / 10;
  };
  return [...usable].sort((a, b) => score(b) - score(a))[0].id;
}
