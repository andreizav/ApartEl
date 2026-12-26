import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { addDays, fromDay, toDay } from '../../shared/dates';
import { EventsService } from '../../shared/events.service';
import { round2 } from '../../shared/json';
import { tr } from '../../shared/lang';
import { PrismaService } from '../../shared/prisma.service';
import { RatesService } from '../../shared/rates.service';
import { zCurrency, zDay, zMoney } from '../../shared/zod';
import { categoryKey, isIncome } from '../imports/books';

export const PlanInput = z.object({
  month: zDay,
  type: z.enum(['income', 'expense']),
  category: z.string().trim().min(1).max(120),
  plan: zMoney.nullable(),
  currency: zCurrency,
});
export type PlanInput = z.infer<typeof PlanInput>;
export type Costs = 'all' | 'regular' | 'oneoff';

interface Cell {
  plan: number | null;
  fact: number;
  /** The figure comes from a loaded report: there are no transactions for this month. */
  file: boolean;
}
interface Line {
  category: string;
  months: Cell[];
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: RatesService,
    private readonly events: EventsService,
  ) {}

  /** Years that have money or plans, newest first. */
  async years(tenantId: string): Promise<number[]> {
    const [money, plans] = await Promise.all([
      this.prisma.transaction.findMany({ where: { tenantId }, select: { date: true }, distinct: ['date'] }),
      this.prisma.budget.findMany({ where: { tenantId }, select: { month: true }, distinct: ['month'] }),
    ]);
    return [...new Set([...money.map((x) => x.date), ...plans.map((x) => x.month)].map((d) => d.getUTCFullYear()))].sort((a, b) => b - a);
  }

  /** Profit and loss by sections and items: plan, fact and months. */
  async profit(tenantId: string, year: number, wanted: string | undefined, costs: Costs) {
    const period = { gte: fromDay(`${year}-01-01`), lt: fromDay(`${year + 1}-01-01`) };
    const [tenant, history, money, plans, items] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
      this.rates.history(tenantId),
      this.prisma.transaction.findMany({
        where: { tenantId, date: period, internal: false },
        select: { date: true, type: true, amount: true, currency: true, rate: true, category: true, oneOff: true },
      }),
      this.prisma.budget.findMany({ where: { tenantId, month: period } }),
      this.prisma.transactionCategory.findMany({ where: { tenantId }, select: { name: true, type: true, section: true } }),
    ]);
    const currency = wanted ?? tenant.defaultCurrency;
    const missing = new Set<string>();
    const lines = new Map<string, Line & { type: string }>();
    const line = (type: string, category: string) => {
      const key = `${type}|${categoryKey(category)}`;
      let l = lines.get(key);
      if (!l) lines.set(key, (l = { type, category, months: Array.from({ length: 12 }, () => ({ plan: null, fact: 0, file: false })) }));
      return l;
    };
    const kept = new Set<number>();
    for (const t of money) {
      const month = t.date.getUTCMonth();
      kept.add(month);
      if (t.type !== 'income' && !isIncome(t.category ?? '') && costs !== 'all' && t.oneOff !== (costs === 'oneoff')) continue;
      const value = history.convert({ ...t, day: toDay(t.date) }, currency);
      if (value === null) missing.add(t.currency);
      // A returned deposit lowers the income it came from.
      else if (t.type !== 'income' && isIncome(t.category ?? '')) line('income', t.category!).months[month].fact -= value;
      else line(t.type === 'income' ? 'income' : 'expense', t.category || '').months[month].fact += value;
    }
    for (const p of plans) {
      const month = p.month.getUTCMonth();
      const cell = line(p.type, p.category).months[month];
      const to = (amount: number) => history.convert({ amount, currency: p.currency, day: toDay(p.month) }, currency);
      if (p.plan !== null) cell.plan = to(p.plan);
      // A ready report stands in only where the journal is silent for the whole month.
      if (p.fact !== null && !kept.has(month) && costs === 'all') Object.assign(cell, { fact: to(p.fact) ?? 0, file: true });
    }
    const sectionOf = new Map(items.map((i) => [`${i.type}|${categoryKey(i.name)}`, i.section]));
    const sections = new Map<string, { type: string; name: string | null; lines: Line[] }>();
    for (const [key, { type, category, months }] of lines) {
      const name = sectionOf.get(key) ?? null;
      const s = sections.get(`${type}|${name}`) ?? { type, name, lines: [] };
      s.lines.push({
        category,
        months: months.map((m) => ({ ...m, plan: m.plan === null ? null : round2(m.plan), fact: round2(m.fact) })),
      });
      sections.set(`${type}|${name}`, s);
    }
    const size = (l: Line) => l.months.reduce((n, m) => n + m.fact + (m.plan ?? 0), 0);
    return {
      year,
      currency,
      sections: [...sections.values()]
        .map((s) => ({ ...s, lines: s.lines.sort((a, b) => size(b) - size(a)) }))
        .sort((a, b) => b.type.localeCompare(a.type) || Number(!a.name) - Number(!b.name) || (a.name ?? '').localeCompare(b.name ?? '')),
      missingRates: [...missing],
    };
  }

  async plan(tenantId: string, p: PlanInput) {
    const key = { tenantId, month: fromDay(`${p.month.slice(0, 7)}-01`), type: p.type, category: p.category };
    const have = await this.prisma.budget.findUnique({ where: { tenantId_month_type_category: key } });
    let fact = have?.fact ?? null;
    if (have && fact !== null && have.currency !== p.currency) {
      // Both figures of a month are kept in one currency.
      const { convert } = await this.rates.history(tenantId);
      fact = convert({ amount: fact, currency: have.currency, day: toDay(key.month) }, p.currency);
    }
    const value = { plan: p.plan, fact, currency: p.currency };
    await this.prisma.budget.upsert({
      where: { tenantId_month_type_category: key },
      create: { id: randomUUID(), ...key, ...value },
      update: value,
    });
    await this.prisma.budget.deleteMany({ where: { ...key, plan: null, fact: null } });
    this.events.emit(tenantId, 'finance');
    return { ok: true };
  }

  /** Who cleaned what and when: people, their properties, days. */
  async works(tenantId: string, from: string, to: string, wanted?: string) {
    const [tenant, history, rows] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
      this.rates.history(tenantId),
      this.prisma.transaction.findMany({
        where: { tenantId, type: 'expense', workerId: { not: null }, date: { gte: fromDay(from), lt: fromDay(addDays(to, 1)) } },
        include: { worker: { select: { id: true, name: true } }, unit: { select: { name: true } }, group: { select: { name: true } } },
        orderBy: { date: 'asc' },
      }),
    ]);
    // One currency in all rows is shown as it was paid.
    const used = new Set(rows.map((r) => r.currency));
    const currency = wanted ?? (used.size === 1 ? [...used][0] : tenant.defaultCurrency);
    type Row = { name: string; count: number; total: number; days: Record<string, number> };
    const people = new Map<string, Row & { units: Map<string, Row> }>();
    const fresh = (name: string): Row => ({ name, count: 0, total: 0, days: {} });
    for (const r of rows) {
      const day = toDay(r.date);
      const value = history.convert({ ...r, day }, currency) ?? 0;
      const person = people.get(r.worker!.id) ?? { ...fresh(r.worker!.name), units: new Map<string, Row>() };
      people.set(r.worker!.id, person);
      const name = r.unit?.name ?? r.group?.name ?? r.property ?? '';
      const unit = person.units.get(name) ?? fresh(name);
      person.units.set(name, unit);
      for (const x of [person, unit]) {
        x.count++;
        x.total = round2(x.total + value);
        x.days[day] = round2((x.days[day] ?? 0) + value);
      }
    }
    const list = [...people.values()].map((p) => ({ ...p, units: [...p.units.values()].sort((a, b) => a.name.localeCompare(b.name)) }));
    return {
      currency,
      days: [...new Set(rows.map((r) => toDay(r.date)))],
      total: round2(list.reduce((n, p) => n + p.total, 0)),
      count: rows.length,
      people: list.sort((a, b) => b.total - a.total),
    };
  }

  /** Balance of every cash box, by currency. */
  async cash(tenantId: string) {
    const rows = await this.prisma.transaction.groupBy({
      by: ['account', 'currency', 'type'],
      where: { tenantId, account: { not: null } },
      _sum: { amount: true },
      _count: true,
      _max: { date: true },
    });
    const boxes = new Map<string, { account: string; currency: string; income: number; expense: number; count: number; last: string }>();
    for (const r of rows) {
      const key = `${r.account}|${r.currency}`;
      const b = boxes.get(key) ?? { account: r.account!, currency: r.currency, income: 0, expense: 0, count: 0, last: '' };
      b[r.type === 'income' ? 'income' : 'expense'] = round2(r._sum.amount ?? 0);
      b.count += r._count;
      const last = r._max.date ? toDay(r._max.date) : '';
      if (last > b.last) b.last = last;
      boxes.set(key, b);
    }
    return [...boxes.values()]
      .map((b) => ({ ...b, balance: round2(b.income - b.expense) }))
      .sort((a, b) => a.account.localeCompare(b.account));
  }

  /** The same layout people keep by hand: plan, fact and difference for each month. */
  async excel(tenantId: string, year: number, currency: string | undefined, costs: Costs, lang: string): Promise<Buffer> {
    const report = await this.profit(tenantId, year, currency, costs);
    const h = (ru: string, en: string) => tr(lang, ru, en);
    const names = Array.from({ length: 12 }, (_, i) =>
      new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ru-RU', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year, i, 1))),
    );
    const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
    type Sum = { plan: number | null; fact: number; diff: number | null };
    const single = (m: Pick<Cell, 'plan' | 'fact'>): Sum => ({
      plan: m.plan,
      fact: m.fact,
      diff: m.plan === null ? null : m.fact - m.plan,
    });
    // Only what was planned is compared: a plan for one month says nothing about the year.
    const total = (list: Sum[], signs: number[] = list.map(() => 1)): Sum => {
      const of = (key: 'plan' | 'diff') =>
        list.some((m) => m[key] !== null) ? list.reduce((n, m, k) => n + (m[key] ?? 0) * signs[k], 0) : null;
      return { plan: of('plan'), fact: list.reduce((n, m, k) => n + m.fact * signs[k], 0), diff: of('diff') };
    };
    const row = (name: string, sign: number, months: Sum[]) => {
      const all = [...months, total(months)];
      return [
        safe(name),
        ...all.flatMap((m) => [
          m.plan === null ? null : round2(m.plan * sign),
          round2(m.fact * sign),
          m.diff === null ? null : round2(m.diff * sign),
        ]),
      ];
    };
    const sum = (lines: Line[], signs?: number[]) =>
      Array.from({ length: 12 }, (_, i) =>
        total(
          lines.map((l) => single(l.months[i])),
          signs,
        ),
      );
    const every = report.sections.flatMap((s) => s.lines.map((l) => ({ l, sign: s.type === 'income' ? 1 : -1 })));
    const rows = [
      [`${h('Прибыль и убытки', 'Profit and loss')} ${year}, ${report.currency}`],
      [null, ...[...names, h('Итого', 'Total')].flatMap((n) => [n, null, null])],
      [h('Статьи', 'Items'), ...Array.from({ length: 13 }, () => [h('план', 'plan'), h('факт', 'fact'), h('откл', 'diff')]).flat()],
      ...report.sections.flatMap((s) => {
        const sign = s.type === 'income' ? 1 : -1;
        const title = s.name ?? (sign > 0 ? h('Доход', 'Income') : h('Прочие статьи', 'Other items'));
        return [
          row(title, sign, sum(s.lines)),
          ...s.lines.map((l) => row(`   ${l.category || h('Без статьи', 'No item')}`, sign, l.months.map(single))),
        ];
      }),
      row(
        h('Итого', 'Total'),
        1,
        sum(
          every.map((x) => x.l),
          every.map((x) => x.sign),
        ),
      ),
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!merges'] = Array.from({ length: 13 }, (_, i) => ({ s: { r: 1, c: 1 + i * 3 }, e: { r: 1, c: 3 + i * 3 } }));
    sheet['!cols'] = [{ wch: 34 }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, `P&L ${year}`);
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
