import { Injectable } from '@nestjs/common';
import type { AiProvider } from '@prisma/client';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { z } from 'zod';
import { badRequest, notFound } from '../../shared/app-error';
import { CryptoService } from '../../shared/crypto.service';
import { EventsService } from '../../shared/events.service';
import { PrismaService } from '../../shared/prisma.service';
import { isPrivateAddress } from '../../shared/safe-fetch';
import { zText } from '../../shared/zod';
import { LlmService } from './llm.service';
import { KINDS, ModelInfo, ProviderKind, localUrl, pickModel, presets } from './presets';

export const ProviderInput = z.object({
  kind: z.enum(KINDS),
  name: zText(80).optional(),
  baseUrl: zText(300).optional(),
  apiKey: zText(400).optional(),
  model: zText(300).optional(),
});
export type ProviderInput = z.infer<typeof ProviderInput>;
export const ProviderPatch = z
  .object({
    name: zText(80),
    baseUrl: zText(300),
    apiKey: zText(400).nullable(),
    model: zText(300),
    enabled: z.boolean(),
  })
  .partial();
export type ProviderPatch = z.infer<typeof ProviderPatch>;

/** A home installation may use models on its own network; a public one may not probe it. */
function privateNetworkAllowed(): boolean {
  const flag = process.env.ALLOW_PRIVATE_AI?.trim().toLowerCase();
  if (flag) return flag === 'true' || flag === '1';
  const base = process.env.PUBLIC_URL?.trim();
  if (!base) return true;
  const host = new URL(base).hostname;
  return host === 'localhost' || host.endsWith('.local') || (isIP(host) > 0 && isPrivateAddress(host));
}

@Injectable()
export class ProvidersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly llm: LlmService,
    private readonly events: EventsService,
  ) {}

  view(p: AiProvider) {
    return {
      id: p.id,
      kind: p.kind,
      name: p.name,
      baseUrl: p.baseUrl,
      model: p.model,
      enabled: p.enabled,
      priority: p.priority,
      hasKey: Boolean(this.llm.key(p)),
      lastOkAt: p.lastOkAt,
      lastError: p.lastError,
    };
  }

  async list(tenantId: string) {
    await this.llm.ensureLocal(tenantId);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [rows, usage] = await Promise.all([
      this.prisma.aiProvider.findMany({ where: { tenantId }, orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.aiUsage.groupBy({
        by: ['providerName'],
        where: { tenantId, createdAt: { gte: since } },
        _count: true,
        _sum: { inputTokens: true, outputTokens: true },
        _avg: { ms: true },
      }),
    ]);
    return {
      providers: rows.map((p) => {
        const u = usage.find((x) => x.providerName === p.name);
        return {
          ...this.view(p),
          usage: {
            calls: u?._count ?? 0,
            tokens: (u?._sum.inputTokens ?? 0) + (u?._sum.outputTokens ?? 0),
            averageMs: Math.round(u?._avg.ms ?? 0),
          },
        };
      }),
      presets: presets(),
    };
  }

  private async own(tenantId: string, id: string) {
    const p = await this.prisma.aiProvider.findFirst({ where: { id, tenantId } });
    if (!p) throw notFound('Модель не найдена', 'Model not found');
    return p;
  }

  private async checkUrl(kind: ProviderKind, raw: string): Promise<string> {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
    } catch {
      throw badRequest('Адрес сервера неверный', 'The server address is invalid');
    }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password)
      throw badRequest('Адрес сервера неверный', 'The server address is invalid');
    const clean = url
      .toString()
      .replace(/[?#].*$/, '')
      .replace(/\/+$/, '');
    if (clean === localUrl()) return clean;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    let addresses: string[] = [];
    try {
      addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((r) => r.address);
    } catch {
      throw badRequest('Сервер с таким адресом не найден', 'No server was found at this address');
    }
    const internal = addresses.some(isPrivateAddress);
    if (internal && !privateNetworkAllowed()) {
      throw badRequest('Адреса внутренней сети здесь запрещены', 'Private network addresses are not allowed here');
    }
    if (!internal && url.protocol !== 'https:')
      throw badRequest('Для сервера в интернете нужен https://', 'A server on the internet needs https://');
    if (kind === 'local' && !internal)
      throw badRequest(
        'Это адрес в интернете. Добавьте его как «Другой сервер».',
        'This is an internet address. Add it as "Another server".',
      );
    return clean;
  }

  /** People paste `http://host:10100`; the path with the models is found for them. */
  private async findBase(p: AiProvider): Promise<{ baseUrl: string; models: ModelInfo[] }> {
    const root = p.baseUrl.replace(/\/(inference\/)?v1$/, '');
    const bases =
      p.kind === 'local' || p.kind === 'custom'
        ? [...new Set([p.baseUrl, `${root}/v1`, `${root}/inference/v1`, `${root}/api/v1`])]
        : [p.baseUrl];
    let first: unknown;
    for (const baseUrl of bases) {
      try {
        return { baseUrl, models: await this.llm.models({ ...p, baseUrl }) };
      } catch (error) {
        first ??= error;
        if (/^(401|403)/.test((error as Error).message)) {
          first = error;
          break;
        }
      }
    }
    throw first;
  }

  async create(tenantId: string, input: ProviderInput) {
    await this.llm.ensureLocal(tenantId);
    const preset = presets().find((p) => p.kind === input.kind)!;
    const baseUrl = await this.checkUrl(input.kind, (['local', 'custom'].includes(input.kind) && input.baseUrl) || preset.baseUrl);
    if (!['local', 'custom'].includes(input.kind) && !input.apiKey) throw badRequest('Вставьте ключ API', 'Paste the API key');
    const last = await this.prisma.aiProvider.findFirst({ where: { tenantId }, orderBy: { priority: 'desc' } });
    const row = await this.prisma.aiProvider.create({
      data: {
        tenantId,
        kind: input.kind,
        name: input.name || preset.name,
        baseUrl,
        model: input.model ?? '',
        apiKey: input.apiKey ? this.crypto.encrypt(input.apiKey) : null,
        priority: (last?.priority ?? -1) + 1,
      },
    });
    return this.test(tenantId, row.id);
  }

  async update(tenantId: string, id: string, patch: ProviderPatch) {
    const p = await this.own(tenantId, id);
    const { apiKey, baseUrl, ...rest } = patch;
    const nextUrl = baseUrl && ['local', 'custom'].includes(p.kind) ? await this.checkUrl(p.kind as ProviderKind, baseUrl) : p.baseUrl;
    const moved = new URL(nextUrl).origin !== new URL(p.baseUrl).origin;
    const row = await this.prisma.aiProvider.update({
      where: { id },
      data: {
        ...rest,
        baseUrl: nextUrl,
        // A saved key is never sent to a different server.
        ...(apiKey !== undefined ? { apiKey: apiKey ? this.crypto.encrypt(apiKey) : null } : moved ? { apiKey: null } : {}),
      },
    });
    this.events.emit(tenantId, 'ai');
    return this.view(row);
  }

  async remove(tenantId: string, id: string) {
    await this.own(tenantId, id);
    if ((await this.prisma.aiProvider.count({ where: { tenantId } })) === 1) {
      throw badRequest('Это последняя модель. Её можно выключить.', 'This is the last model. You can switch it off.');
    }
    await this.prisma.aiProvider.delete({ where: { id } });
    this.events.emit(tenantId, 'ai');
    return { ok: true };
  }

  async reorder(tenantId: string, ids: string[]) {
    await this.prisma.$transaction(
      ids.map((id, priority) => this.prisma.aiProvider.updateMany({ where: { id, tenantId }, data: { priority } })),
    );
    this.events.emit(tenantId, 'ai');
    return { ok: true };
  }

  /** Quick check: reaches the server, reads the model list and names the automatic choice. */
  async test(tenantId: string, id: string) {
    const p = await this.own(tenantId, id);
    try {
      const { baseUrl, models } = await this.findBase(p);
      const auto = pickModel(p.kind as ProviderKind, models);
      const known = !p.model || models.some((m) => m.id === p.model);
      const row = await this.prisma.aiProvider.update({
        where: { id },
        data: { baseUrl, lastOkAt: new Date(), lastError: known ? null : `model not found: ${p.model}`, ...(known ? {} : { model: '' }) },
      });
      this.events.emit(tenantId, 'ai');
      return { ok: true as const, provider: this.view(row), models, auto, needsKey: false, error: null };
    } catch (error) {
      const text = error instanceof Error ? error.message.slice(0, 200) : 'error';
      const needsKey = /^(401|403)/.test(text);
      const row = await this.prisma.aiProvider.update({ where: { id }, data: { lastError: text } });
      this.events.emit(tenantId, 'ai');
      return { ok: false as const, provider: this.view(row), models: [], auto: null, needsKey, error: text };
    }
  }
}
