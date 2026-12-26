import { Injectable, Logger } from '@nestjs/common';
import { errorText } from './app-error';
import { PrismaService } from './prisma.service';

const SOURCE = 'https://open.er-api.com/v6/latest/USD';
const DAY = 86_400_000;

/** Exchange rates, refreshed at most once a day when somebody opens the finances. */
@Injectable()
export class RatesService {
  private readonly logger = new Logger(RatesService.name);
  private loading?: Promise<void>;
  private triedAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<{ rates: Record<string, number>; updatedAt: string | null }> {
    let rows = await this.prisma.exchangeRate.findMany();
    const newest = Math.max(0, ...rows.map((r) => r.updatedAt.getTime()));
    if (Date.now() - newest > DAY && Date.now() - this.triedAt > 600_000) {
      this.loading ??= this.refresh().finally(() => (this.loading = undefined));
      // With older rates at hand nobody waits for the network.
      if (!rows.length) {
        await this.loading;
        rows = await this.prisma.exchangeRate.findMany();
      }
    }
    return {
      rates: Object.fromEntries([['USD', 1], ...rows.map((r) => [r.code, r.perUsd] as const)]),
      updatedAt: rows.length ? new Date(Math.max(...rows.map((r) => r.updatedAt.getTime()))).toISOString() : null,
    };
  }

  /**
   * Converts past money at the rate of its own day: written next to the sum, then kept by the
   * workspace for a day not further than 45 days away, then today's rate.
   */
  async history(tenantId: string) {
    const [{ rates, updatedAt }, rows] = await Promise.all([
      this.get(),
      this.prisma.dayRate.findMany({ where: { tenantId }, orderBy: { date: 'asc' } }),
    ]);
    const byCode = new Map<string, { at: number; perUsd: number }[]>();
    for (const r of rows) byCode.set(r.code, [...(byCode.get(r.code) ?? []), { at: r.date.getTime(), perUsd: r.perUsd }]);
    const on = (code: string, day: string): number | null => {
      if (code === 'USD') return 1;
      const at = Date.parse(day);
      let best: { at: number; perUsd: number } | null = null;
      for (const r of byCode.get(code) ?? []) if (!best || Math.abs(r.at - at) < Math.abs(best.at - at)) best = r;
      return best && Math.abs(best.at - at) <= 45 * DAY ? best.perUsd : (rates[code] ?? null);
    };
    const convert = (t: { amount: number; currency: string; rate?: number | null; day: string }, to: string): number | null => {
      if (t.currency === to) return t.amount;
      const from = t.rate || on(t.currency, t.day);
      const into = on(to, t.day);
      return from && into ? (t.amount / from) * into : null;
    };
    return { convert, updatedAt };
  }

  private async refresh(): Promise<void> {
    this.triedAt = Date.now();
    try {
      const res = await fetch(SOURCE, { signal: AbortSignal.timeout(8000) });
      const body = (await res.json()) as { result?: string; rates?: Record<string, number> };
      const list = Object.entries(body.rates ?? {}).filter(([c, v]) => /^[A-Z]{3}$/.test(c) && Number.isFinite(v) && v > 0);
      if (body.result !== 'success' || !list.length) throw new Error('unexpected answer');
      const updatedAt = new Date();
      await this.prisma.$transaction([
        this.prisma.exchangeRate.deleteMany(),
        this.prisma.exchangeRate.createMany({ data: list.map(([code, perUsd]) => ({ code, perUsd, updatedAt })) }),
      ]);
    } catch (error) {
      this.logger.warn(`Exchange rates were not refreshed: ${errorText(error)}`);
    }
  }

  /** Returns `null` when a rate is missing: a wrong sum is worse than an absent one. */
  static convert(amount: number, from: string, to: string, rates: Record<string, number>): number | null {
    if (from === to) return amount;
    const a = rates[from];
    const b = rates[to];
    return a && b ? (amount / a) * b : null;
  }
}
