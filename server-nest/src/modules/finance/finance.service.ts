import { Injectable } from '@nestjs/common';
import type { Transaction } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../../shared/app-error';
import { addDays, fromDay, nights, toDay } from '../../shared/dates';
import { EventsService } from '../../shared/events.service';
import { FilesService } from '../../shared/files.service';
import { round2 } from '../../shared/json';
import { tr } from '../../shared/lang';
import { PrismaService } from '../../shared/prisma.service';
import { RatesService } from '../../shared/rates.service';
import { zCurrency, zDay, zMoney, zRef, zText } from '../../shared/zod';

export const TxInput = z.object({
  date: zDay,
  type: z.enum(['income', 'expense']),
  amount: zMoney.refine((v) => v > 0, '> 0'),
  currency: zCurrency.optional(),
  category: zText(120).default(''),
  subCategory: zText(120).default(''),
  description: zText(1000).default(''),
  unitId: zRef.default(null),
  staffId: zRef.default(null),
  workerId: zRef.default(null),
  account: zText(80).nullable().default(null),
  oneOff: z.boolean().default(false),
  internal: z.boolean().default(false),
  fileId: zRef.default(null),
});
export type TxInput = z.infer<typeof TxInput>;
export const TxPatch = z
  .object({
    date: zDay,
    type: z.enum(['income', 'expense']),
    amount: zMoney.refine((v) => v > 0, '> 0'),
    currency: zCurrency,
    category: zText(120),
    subCategory: zText(120),
    description: zText(1000),
    unitId: zRef,
    staffId: zRef,
    workerId: zRef,
    account: zText(80).nullable(),
    oneOff: z.boolean(),
    internal: z.boolean(),
  })
  .partial();
export type TxPatch = z.infer<typeof TxPatch>;

export interface Period {
  from: string;
  to: string;
  unitId?: string;
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: RatesService,
    private readonly files: FilesService,
    private readonly events: EventsService,
  ) {}

  view(t: Transaction) {
    const { tenantId: _t, sourceRef: _s, importId: _i, fileId, ...rest } = t;
    return { ...rest, date: toDay(t.date), receipt: fileId ? this.files.link(fileId) : null };
  }

  private rows(tenantId: string, p: Period) {
    return this.prisma.transaction.findMany({
      where: {
        tenantId,
        date: { gte: fromDay(p.from), lt: fromDay(addDays(p.to, 1)) },
        ...(p.unitId ? { unitId: p.unitId } : {}),
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 20_000,
    });
  }

  async list(tenantId: string, p: Period) {
    return (await this.rows(tenantId, p)).map((t) => this.view(t));
  }

  /** Totals, breakdowns and hotel metrics for a period in one currency. */
  async summary(tenantId: string, p: Period & { currency?: string }) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const currency = p.currency ?? tenant.defaultCurrency;
    const [rows, { convert, updatedAt }, units, groups, stays] = await Promise.all([
      this.rows(tenantId, p),
      this.rates.history(tenantId),
      this.prisma.unit.findMany({
        where: { group: { tenantId }, ...(p.unitId ? { id: p.unitId } : {}) },
        select: { id: true, name: true, status: true },
      }),
      this.prisma.portfolioGroup.findMany({ where: { tenantId }, select: { id: true, name: true } }),
      this.prisma.booking.findMany({
        where: {
          tenantId,
          status: { not: 'cancelled' },
          source: { not: 'blocked' },
          ...(p.unitId ? { unitId: p.unitId } : {}),
          startDate: { lt: fromDay(addDays(p.to, 1)) },
          endDate: { gt: fromDay(p.from) },
        },
        select: { unitId: true, startDate: true, endDate: true, price: true, currency: true, source: true },
      }),
    ]);

    let income = 0;
    let expense = 0;
    const internal = { income: 0, expense: 0 };
    const missing = new Set<string>();
    const categories = new Map<string, { type: string; name: string; amount: number }>();
    const byUnit = new Map<string, { income: number; expense: number; nights: number }>();
    const byMonth = new Map<string, { income: number; expense: number }>();
    for (const t of rows) {
      const value = convert({ ...t, day: toDay(t.date) }, currency);
      if (value === null) {
        missing.add(t.currency);
        continue;
      }
      const kind = t.type === 'income' ? 'income' : 'expense';
      // Money moved between own pockets is neither earned nor spent.
      if (t.internal) {
        internal[kind] += value;
        continue;
      }
      if (kind === 'income') income += value;
      else expense += value;
      const name = t.category || '—';
      const c = categories.get(`${kind}:${name}`) ?? { type: kind, name, amount: 0 };
      c.amount += value;
      categories.set(`${kind}:${name}`, c);
      const u = byUnit.get(t.unitId ?? t.groupId ?? '') ?? { income: 0, expense: 0, nights: 0 };
      u[kind] += value;
      byUnit.set(t.unitId ?? t.groupId ?? '', u);
      const month = toDay(t.date).slice(0, 7);
      const m = byMonth.get(month) ?? { income: 0, expense: 0 };
      m[kind] += value;
      byMonth.set(month, m);
    }

    const end = addDays(p.to, 1);
    let sold = 0;
    let roomRevenue = 0;
    const sources = new Map<string, number>();
    for (const s of stays) {
      const start = toDay(s.startDate);
      const finish = toDay(s.endDate);
      const inside = nights(start < p.from ? p.from : start, finish > end ? end : finish);
      sold += inside;
      sources.set(s.source, (sources.get(s.source) ?? 0) + inside);
      const u = byUnit.get(s.unitId) ?? { income: 0, expense: 0, nights: 0 };
      u.nights += inside;
      byUnit.set(s.unitId, u);
      const price = convert({ amount: s.price, currency: s.currency ?? tenant.defaultCurrency, day: start }, currency);
      if (price) roomRevenue += (price * inside) / Math.max(1, nights(start, finish));
    }
    // An office and archived apartments are not for sale.
    const available = units.filter((u) => !['Archived', 'Office'].includes(u.status)).length * nights(p.from, end);
    const names = new Map([...groups, ...units].map((u) => [u.id, u.name]));
    const buildings = new Set(groups.map((g) => g.id));
    return {
      currency,
      income: round2(income),
      expense: round2(expense),
      profit: round2(income - expense),
      internal: { income: round2(internal.income), expense: round2(internal.expense) },
      nightsSold: sold,
      nightsAvailable: available,
      occupancy: available ? round2((sold / available) * 100) : 0,
      adr: sold ? round2(roomRevenue / sold) : 0,
      revpar: available ? round2(roomRevenue / available) : 0,
      categories: [...categories.values()].map((c) => ({ ...c, amount: round2(c.amount) })).sort((a, b) => b.amount - a.amount),
      units: [...byUnit]
        .map(([id, v]) => ({
          unitId: id && !buildings.has(id) ? id : null,
          name: names.get(id) ?? null,
          income: round2(v.income),
          expense: round2(v.expense),
          profit: round2(v.income - v.expense),
          nights: v.nights,
        }))
        .sort((a, b) => b.profit - a.profit),
      months: [...byMonth]
        .map(([month, v]) => ({ month, income: round2(v.income), expense: round2(v.expense) }))
        .sort((a, b) => a.month.localeCompare(b.month)),
      sources: [...sources].map(([source, n]) => ({ source, nights: n })).sort((a, b) => b.nights - a.nights),
      ratesUpdatedAt: updatedAt,
      missingRates: [...missing],
    };
  }

  /** People and cash boxes a transaction may name must belong to the workspace. */
  private async checkPeople(tenantId: string, ids: (string | null | undefined)[]) {
    const wanted = [...new Set(ids.filter((x): x is string => Boolean(x)))];
    if (wanted.length && (await this.prisma.staff.count({ where: { tenantId, id: { in: wanted } } })) !== wanted.length)
      throw badRequest('Сотрудник не найден', 'Team member not found');
  }

  /** Categories already used, most frequent first: suggestions while typing. */
  async categories(tenantId: string) {
    const [used, saved] = await Promise.all([
      this.prisma.transaction.groupBy({ by: ['type', 'category'], where: { tenantId, category: { not: '' } }, _count: true }),
      this.prisma.transactionCategory.findMany({ where: { tenantId } }),
    ]);
    const list = used.sort((a, b) => b._count - a._count).map((c) => ({ type: c.type, name: c.category ?? '' }));
    for (const s of saved) if (!list.some((l) => l.type === s.type && l.name === s.name)) list.push({ type: s.type, name: s.name });
    return list;
  }

  private async checkUnit(tenantId: string, unitId?: string | null) {
    if (!unitId) return null;
    const unit = await this.prisma.unit.findFirst({ where: { id: unitId, group: { tenantId } } });
    if (!unit) throw badRequest('Объект не найден', 'Property not found');
    return unit;
  }

  async create(tenantId: string, input: TxInput, source = 'manual') {
    const [unit, tenant] = await Promise.all([
      this.checkUnit(tenantId, input.unitId),
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
    ]);
    await this.checkPeople(tenantId, [input.staffId, input.workerId]);
    if (input.fileId) await this.files.read(tenantId, input.fileId);
    const row = await this.prisma.transaction.create({
      data: {
        ...input,
        id: `tx-${randomUUID()}`,
        tenantId,
        date: fromDay(input.date),
        currency: input.currency ?? tenant.defaultCurrency,
        property: unit?.name ?? '',
        source: input.fileId ? 'receipt' : source,
      },
    });
    this.events.emit(tenantId, 'finance', row.id);
    return this.view(row);
  }

  private async own(tenantId: string, id: string) {
    const row = await this.prisma.transaction.findFirst({ where: { id, tenantId } });
    if (!row) throw notFound('Операция не найдена', 'Transaction not found');
    if (row.source === 'booking') {
      throw conflict(
        'Эта сумма берётся из брони — измените её в календаре',
        'This amount comes from a booking — change it in the calendar',
      );
    }
    return row;
  }

  async update(tenantId: string, id: string, patch: TxPatch) {
    const before = await this.own(tenantId, id);
    const unit = await this.checkUnit(tenantId, patch.unitId);
    await this.checkPeople(tenantId, [patch.staffId, patch.workerId]);
    const row = await this.prisma.transaction.update({
      where: { id },
      data: {
        ...patch,
        ...(patch.date ? { date: fromDay(patch.date) } : {}),
        ...(patch.unitId !== undefined ? { property: unit?.name ?? '', ...(patch.unitId ? { groupId: null } : {}) } : {}),
        // The written rate belongs to the currency it was written for.
        ...(patch.currency && patch.currency !== before.currency ? { rate: null } : {}),
      },
    });
    this.events.emit(tenantId, 'finance', id);
    return this.view(row);
  }

  async remove(tenantId: string, id: string) {
    await this.own(tenantId, id);
    await this.prisma.transaction.delete({ where: { id } });
    this.events.emit(tenantId, 'finance', id);
    return { ok: true };
  }

  async excel(tenantId: string, p: Period, lang: string): Promise<Buffer> {
    const [rows, sum, units, team] = await Promise.all([
      this.rows(tenantId, p),
      this.summary(tenantId, p),
      this.prisma.unit.findMany({ where: { group: { tenantId } }, select: { id: true, name: true } }),
      this.prisma.staff.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    ]);
    const people = new Map(team.map((x) => [x.id, x.name]));
    const names = new Map(units.map((u) => [u.id, u.name]));
    const h = (ru: string, en: string) => tr(lang, ru, en);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        [h('Период', 'Period'), `${p.from} — ${p.to}`],
        [h('Валюта', 'Currency'), sum.currency],
        [h('Доход', 'Income'), sum.income],
        [h('Расход', 'Expense'), sum.expense],
        [h('Прибыль', 'Profit'), sum.profit],
        [h('Загрузка, %', 'Occupancy, %'), sum.occupancy],
        [],
        [h('Категория', 'Category'), h('Тип', 'Type'), h('Сумма', 'Amount')],
        ...sum.categories.map((c) => [safeCell(c.name), c.type === 'income' ? h('Доход', 'Income') : h('Расход', 'Expense'), c.amount]),
      ]),
      h('Итоги', 'Summary'),
    );
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        [
          h('Дата', 'Date'),
          h('Тип', 'Type'),
          h('Сумма', 'Amount'),
          h('Валюта', 'Currency'),
          h('Категория', 'Category'),
          h('Подкатегория', 'Subcategory'),
          h('Описание', 'Description'),
          h('Объект', 'Property'),
          h('Ответственный', 'Accountable'),
          h('Исполнитель', 'Worker'),
          h('Касса', 'Cash box'),
          h('Курс', 'Exchange rate'),
          h('Разовый расход', 'One off'),
        ],
        ...rows.map((t) => [
          toDay(t.date),
          t.type === 'income' ? h('Доход', 'Income') : h('Расход', 'Expense'),
          t.amount,
          t.currency,
          ...[t.category, t.subCategory, t.description, names.get(t.unitId ?? '') ?? t.property].map(safeCell),
          ...[people.get(t.staffId ?? ''), people.get(t.workerId ?? ''), t.account].map(safeCell),
          t.rate,
          t.oneOff ? 1 : '',
        ]),
      ]),
      h('Операции', 'Transactions'),
    );
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}

/** A text that starts like a formula would be executed by Excel. */
const safeCell = (v: string | null | undefined): string => (/^[=+\-@\t\r]/.test(v ?? '') ? `'${v}` : (v ?? ''));
