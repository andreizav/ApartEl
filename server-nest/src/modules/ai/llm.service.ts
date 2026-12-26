import { Injectable, Logger } from '@nestjs/common';
import type { AiProvider } from '@prisma/client';
import { z, ZodType } from 'zod';
import { AppError, unavailable } from '../../shared/app-error';
import { CryptoService } from '../../shared/crypto.service';
import { PrismaService } from '../../shared/prisma.service';
import { ModelInfo, ProviderKind, localUrl, pickModel, presets } from './presets';

export interface Picture {
  mime: string;
  data: Buffer;
}
export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}
export type Message =
  | { role: 'system'; text: string }
  | { role: 'user'; text: string; pictures?: Picture[] }
  | { role: 'assistant'; text: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; callId: string; text: string };
export interface Tool {
  name: string;
  description: string;
  schema: ZodType;
}
export interface Ask {
  tenantId: string;
  purpose: 'reply' | 'import' | 'receipt' | 'assistant' | 'translate' | 'describe' | 'test';
  messages: Message[];
  tools?: Tool[];
  /** The model has to call a tool instead of answering from memory. */
  mustUseTool?: boolean;
  json?: boolean;
  maxTokens?: number;
}
export interface Answer {
  text: string;
  toolCalls: ToolCall[];
  provider: string;
  model: string;
}

interface RawAnswer {
  text: string;
  toolCalls: ToolCall[];
  input: number;
  output: number;
}

class ProviderError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

const parseArgs = (raw: unknown): Record<string, unknown> => {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>;
  try {
    const v = JSON.parse(typeof raw === 'string' && raw ? raw : '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** Takes the JSON value out of an answer that may carry a code fence or a preface. */
export function extractJson(text: string): unknown {
  const body = text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  try {
    return JSON.parse(body);
  } catch {
    /* look inside */
  }
  const start = body.search(/[{[]/);
  const end = Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'));
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(body.slice(start, end + 1));
    } catch {
      /* not JSON */
    }
  }
  return undefined;
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly picked = new Map<string, { model: string; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  /** Every workspace starts with the local model already in the list. */
  async ensureLocal(tenantId: string): Promise<void> {
    if (await this.prisma.aiProvider.count({ where: { tenantId } })) return;
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    await this.prisma.aiProvider.create({
      data: { tenantId, kind: 'local', name: tenant.locale === 'en' ? 'Local model' : 'Локальная модель', baseUrl: localUrl() },
    });
    const legacy = this.crypto.decrypt(tenant.aiApiKey)?.trim();
    if (legacy) {
      // The key saved by the first version was always a Gemini key.
      const gemini = presets().find((x) => x.kind === 'gemini')!;
      await this.prisma.aiProvider.create({
        data: { tenantId, kind: 'gemini', name: gemini.name, baseUrl: gemini.baseUrl, apiKey: this.crypto.encrypt(legacy), priority: 1 },
      });
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { aiApiKey: null } });
    }
  }

  /** Providers in the order the owner set. With "local only" on, nothing leaves the network. */
  private async candidates(tenantId: string): Promise<AiProvider[]> {
    await this.ensureLocal(tenantId);
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    return this.prisma.aiProvider.findMany({
      where: { tenantId, enabled: true, ...(tenant.aiLocalOnly ? { kind: 'local' } : {}) },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async ask(input: Ask): Promise<Answer> {
    const list = await this.candidates(input.tenantId);
    if (!list.length) {
      throw unavailable('Подключите модель в «Настройки → Модели»', 'Connect a model in Settings → Models');
    }
    let last = '';
    for (const p of list) {
      const started = Date.now();
      let model = p.model;
      try {
        model = await this.modelOf(p);
        const raw = await this.send(p, model, input);
        await this.record(p, model, input.purpose, started, raw);
        return { text: raw.text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(), toolCalls: raw.toolCalls, provider: p.name, model };
      } catch (error) {
        last = this.explain(error);
        this.picked.delete(p.id);
        this.logger.warn(`${p.name} (${input.purpose}): ${last}`);
        await this.record(p, model, input.purpose, started, null, last);
      }
    }
    throw unavailable(`Модель не ответила: ${last}`, `The model did not answer: ${last}`);
  }

  /** Asks for JSON of a given shape and gives the model one chance to correct itself. */
  async askJson<T extends ZodType>(input: Omit<Ask, 'json' | 'tools'>, schema: T): Promise<{ data: z.infer<T>; provider: string }> {
    const shape = JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }));
    const messages: Message[] = [
      { role: 'system', text: `Answer with one JSON value only, without comments or code fences. JSON Schema:\n${shape}` },
      ...input.messages,
    ];
    for (let attempt = 0; attempt < 2; attempt++) {
      const answer = await this.ask({ ...input, messages, json: true });
      const parsed = schema.safeParse(extractJson(answer.text));
      if (parsed.success) return { data: parsed.data, provider: answer.provider };
      const issue = parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
      messages.push(
        { role: 'assistant', text: answer.text.slice(0, 4000) },
        { role: 'user', text: `This does not match the schema (${issue}). Send the corrected JSON only.` },
      );
    }
    throw unavailable(
      'Модель вернула непонятный ответ. Попробуйте другую модель.',
      'The model gave an unusable answer. Try another model.',
    );
  }

  private async modelOf(p: AiProvider): Promise<string> {
    if (p.model) return p.model;
    const cached = this.picked.get(p.id);
    if (cached && Date.now() - cached.at < 600_000) return cached.model;
    const model = pickModel(p.kind as ProviderKind, await this.models(p));
    if (!model) throw new ProviderError('no suitable model');
    this.picked.set(p.id, { model, at: Date.now() });
    return model;
  }

  key(p: Pick<AiProvider, 'kind' | 'apiKey' | 'baseUrl'>): string | null {
    const stored = this.crypto.decrypt(p.apiKey);
    if (stored) return stored;
    // The key from the environment only ever goes to the address from the environment.
    return p.kind === 'local' && p.baseUrl === localUrl() ? process.env.LOCAL_AI_KEY?.trim() || null : null;
  }

  private headers(p: AiProvider): Record<string, string> {
    const key = this.key(p);
    if (p.kind === 'anthropic') return { 'x-api-key': key ?? '', 'anthropic-version': '2023-06-01' };
    return key ? { authorization: `Bearer ${key}` } : {};
  }

  async models(p: AiProvider): Promise<ModelInfo[]> {
    const url = `${p.baseUrl}/models${p.kind === 'anthropic' ? '?limit=100' : ''}`;
    const body = (await this.http(url, { headers: this.headers(p) }, 10_000)) as { data?: Record<string, unknown>[] };
    if (!Array.isArray(body?.data)) throw new ProviderError('this address does not list models');
    return body.data.map((m) => {
      const id = String(m.id).replace(/^models\//, '');
      const inputs = (m.architecture as { input_modalities?: string[] } | undefined)?.input_modalities;
      const params = m.supported_parameters as string[] | undefined;
      return {
        id,
        name: [m.name, m.display_name].find((x): x is string => typeof x === 'string') ?? id,
        vision: inputs ? inputs.includes('image') : p.kind === 'anthropic' ? true : null,
        tools: params ? params.includes('tools') : p.kind === 'anthropic' ? true : null,
      };
    });
  }

  private async http(url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
    // Redirects are refused so that a key cannot be carried to another site.
    const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ProviderError(res.ok ? 'the answer is not JSON (check the address)' : `error ${res.status}`, res.status);
    }
    if (!res.ok) {
      const first = Array.isArray(body) ? (body[0] as unknown) : body;
      const e = (first as { error?: { message?: string } | string })?.error;
      const message = typeof e === 'string' ? e : e?.message;
      throw new ProviderError(`${res.status}: ${(message ?? 'error').slice(0, 200)}`, res.status);
    }
    return body;
  }

  private explain(error: unknown): string {
    if (error instanceof AppError) return error.en;
    if (error instanceof ProviderError) return error.message;
    if (error instanceof Error && error.name === 'TimeoutError') return 'no answer in time';
    const code = (error as { cause?: { code?: string } })?.cause?.code;
    if (code) return `no connection (${code})`;
    return error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
  }

  private async record(p: AiProvider, model: string, purpose: string, started: number, raw: RawAnswer | null, error?: string) {
    const ok = Boolean(raw);
    await this.prisma.aiUsage
      .create({
        data: {
          tenantId: p.tenantId,
          providerName: p.name,
          model,
          purpose,
          ok,
          ms: Date.now() - started,
          inputTokens: raw?.input ?? 0,
          outputTokens: raw?.output ?? 0,
        },
      })
      .catch(() => undefined);
    await this.prisma.aiProvider.updateMany({
      where: { id: p.id },
      data: ok ? { lastOkAt: new Date(), lastError: null } : { lastError: error },
    });
  }

  private send(p: AiProvider, model: string, input: Ask): Promise<RawAnswer> {
    // A local model may first have to be loaded into memory.
    const timeout = p.kind === 'local' ? 240_000 : 90_000;
    return p.kind === 'anthropic' ? this.sendAnthropic(p, model, input, timeout) : this.sendOpenAi(p, model, input, timeout);
  }

  private async sendOpenAi(p: AiProvider, model: string, input: Ask, timeout: number): Promise<RawAnswer> {
    const system = input.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.text)
      .join('\n\n');
    const messages: unknown[] = system ? [{ role: 'system', content: system }] : [];
    for (const m of input.messages) {
      if (m.role === 'user') {
        messages.push({
          role: 'user',
          content: m.pictures?.length
            ? [
                { type: 'text', text: m.text },
                ...m.pictures.map((x) => ({ type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.data.toString('base64')}` } })),
              ]
            : m.text,
        });
      } else if (m.role === 'assistant') {
        messages.push({
          role: 'assistant',
          content: m.text || (m.toolCalls?.length ? null : ''),
          ...(m.toolCalls?.length
            ? {
                tool_calls: m.toolCalls.map((c) => ({
                  id: c.id,
                  type: 'function',
                  function: { name: c.name, arguments: JSON.stringify(c.args) },
                })),
              }
            : {}),
        });
      } else if (m.role === 'tool') messages.push({ role: 'tool', tool_call_id: m.callId, content: m.text });
    }
    const base: Record<string, unknown> = {
      model,
      messages,
      [p.kind === 'openai' ? 'max_completion_tokens' : 'max_tokens']: input.maxTokens ?? 2000,
      ...(input.tools?.length
        ? {
            tools: input.tools.map((t) => ({
              type: 'function',
              function: { name: t.name, description: t.description, parameters: schemaOf(t.schema) },
            })),
          }
        : {}),
    };
    const extras: Record<string, unknown> = {
      ...(input.json ? { response_format: { type: 'json_object' } } : {}),
      ...(input.tools?.length && input.mustUseTool ? { tool_choice: 'required' } : {}),
      // Low variety: facts matter more than style. OpenAI's own models only accept the default.
      ...(p.kind === 'openai' ? {} : { temperature: 0.2 }),
      // Local reasoning models otherwise spend the whole limit on thinking.
      ...(p.kind === 'local' ? { reasoning_effort: 'none' } : {}),
    };
    const post = (body: unknown) =>
      this.http(
        `${p.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...this.headers(p) },
          body: JSON.stringify(body),
        },
        timeout,
      );
    let body: unknown;
    try {
      body = await post({ ...base, ...extras });
    } catch (error) {
      // Some servers do not know the optional parameters.
      if (!(error instanceof ProviderError && (error.status === 400 || error.status === 422) && Object.keys(extras).length)) throw error;
      body = await post(base);
    }
    const r = body as {
      choices?: {
        message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[] };
      }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const msg = r.choices?.[0]?.message;
    const toolCalls = (msg?.tool_calls ?? [])
      .filter((c) => c.function?.name)
      .map((c, i) => ({
        id: c.id || `call_${i}`,
        name: c.function!.name!,
        args: parseArgs(c.function!.arguments),
      }));
    const text = msg?.content ?? '';
    if (!text.trim() && !toolCalls.length) throw new ProviderError('empty answer');
    return { text, toolCalls, input: r.usage?.prompt_tokens ?? 0, output: r.usage?.completion_tokens ?? 0 };
  }

  private async sendAnthropic(p: AiProvider, model: string, input: Ask, timeout: number): Promise<RawAnswer> {
    const system = input.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.text)
      .join('\n\n');
    const messages: { role: 'user' | 'assistant'; content: unknown[] }[] = [];
    const push = (role: 'user' | 'assistant', parts: unknown[]) => {
      const last = messages.at(-1);
      if (last?.role === role) last.content.push(...parts);
      else messages.push({ role, content: parts });
    };
    for (const m of input.messages) {
      if (m.role === 'user') {
        push('user', [
          ...(m.pictures ?? []).map((x) => ({
            type: 'image',
            source: { type: 'base64', media_type: x.mime, data: x.data.toString('base64') },
          })),
          { type: 'text', text: m.text || ' ' },
        ]);
      } else if (m.role === 'assistant') {
        push('assistant', [
          ...(m.text.trim() ? [{ type: 'text', text: m.text }] : []),
          ...(m.toolCalls ?? []).map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.args })),
        ]);
      } else if (m.role === 'tool') push('user', [{ type: 'tool_result', tool_use_id: m.callId, content: m.text }]);
    }
    const body = (await this.http(
      `${p.baseUrl}/messages`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...this.headers(p) },
        body: JSON.stringify({
          model,
          max_tokens: input.maxTokens ?? 2000,
          messages,
          ...(system ? { system } : {}),
          ...(input.tools?.length
            ? {
                tools: input.tools.map((t) => ({ name: t.name, description: t.description, input_schema: schemaOf(t.schema) })),
                ...(input.mustUseTool ? { tool_choice: { type: 'any' } } : {}),
              }
            : {}),
        }),
      },
      timeout,
    )) as {
      content?: { type: string; text?: string; id?: string; name?: string; input?: unknown }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const parts = body.content ?? [];
    const text = parts
      .filter((x) => x.type === 'text')
      .map((x) => x.text ?? '')
      .join('');
    const toolCalls = parts.filter((x) => x.type === 'tool_use').map((x) => ({ id: x.id!, name: x.name!, args: parseArgs(x.input) }));
    if (!text.trim() && !toolCalls.length) throw new ProviderError('empty answer');
    return { text, toolCalls, input: body.usage?.input_tokens ?? 0, output: body.usage?.output_tokens ?? 0 };
  }
}

function schemaOf(schema: ZodType): Record<string, unknown> {
  const { $schema: _s, ...rest } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  return rest;
}
