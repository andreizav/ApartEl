import { toDay } from '../../shared/dates';
import { round2 } from '../../shared/json';
import { Entity, applyMapping, mapRow, title } from './columns';
import { isPerson, personKey } from './people';
import type { Table } from './readers';
import { findCurrency, monthFirst, monthOf, parseDate, parseMoney, plainName, sameWord } from './values';

/** Remark about the file as a whole: what was checked, what does not add up. */
export interface Note {
  tone: 'good' | 'warn' | 'info';
  ru: string;
  en: string;
}
export interface Books {
  found: { entity: Entity; raw: Record<string, string> }[];
  notes: Note[];
  /** Sheets that need no further reading. */
  used: Set<Table>;
}

const OPENING = /остаток на начало|залишок на початок|opening balance/i;
const CLOSING = /остаток на конец|залишок на кінець|closing balance/i;
const INTERNAL = /^(внутренн|внутрішн|internal|перевод между|перемещение|transfer)/i;
const INCOME = /^(поступлен|надходжен|доход|дохід|выручк|компенсац|внутренние поступ|income|revenue)/i;
const CLEANING = /уборк|прибиран|clean/i;
const TOTAL = /^(общий итог|итог|итого|всего|разом|усього|grand total|total)(?!\p{L})/iu;
const BLANK = /^\((пусто|blank|порожньо)\)$/i;
/** "Costs Car", "Расходы Cleaning": a heading of a report section, not an item. */
const SECTION = /^(costs?|расходы)\s+[a-z]+$/i;

/** «МоющиеСредства» was written without a space only because of Excel lists. */
export const label = (raw: string): string => {
  const text = raw.trim();
  return /\s/.test(text) ? text : text.replace(/(\p{Ll})(\p{Lu})/gu, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);
};
export const categoryKey = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, '');
/** "Costs Cleaning" and "Расходы Cleaning" are one section. */
export const sectionKey = (raw: string): string => categoryKey(raw.replace(/^(costs?|расходы)\s+/i, ''));
export const isIncome = (category: string): boolean => INCOME.test(category.trim());
export const isInternal = (category: string): boolean => INTERNAL.test(category.trim());
/** "G59Mars", "G59(mars)" and "Art", "Art Apartments" are the same. */
export const groupKey = (raw: string): string => plainName(raw).replaceAll(' ', '');

const number = (v: string | undefined): number | null => (v && /^[-(−]?[\d\s.,]+\)?$/.test(v) ? (parseMoney(v)?.amount ?? null) : null);
const iso = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
const shown = (n: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(n);
const monthCell = (v = '') => (/^\p{L}{3,}\.?$/u.test(v) ? monthOf(v) : 0);
const yearIn = (text: string) => Number(/(?:^|\D)(20\d\d)(?!\d)/.exec(text)?.[1] ?? 0);
const usual = <T>(list: T[]): T | undefined => {
  const count = new Map<T, number>();
  for (const x of list) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/** Collects names met in any sheet, so that each is proposed once. */
class Lists {
  readonly units = new Map<string, { name: string; group: string }>();
  readonly groups = new Map<string, string>();
  readonly people = new Map<string, { name: string; cleaner: boolean }>();
  readonly categories = new Map<string, { name: string; section: string; subs: Map<string, string> }>();

  unit(name: string, group = '') {
    let key = groupKey(name);
    if (!key) return;
    const g = this.group(group);
    if (!this.units.has(key)) key = [...this.units.keys()].find((k) => sameWord(k, key)) ?? key;
    const have = this.units.get(key);
    if (!have) this.units.set(key, { name: name.trim(), group: g });
    else have.group ||= g;
  }
  group(name: string): string {
    const key = groupKey(name);
    if (!key) return '';
    // The full name wins: "Art Apartments" rather than "Art".
    if ((this.groups.get(key)?.length ?? 0) < name.trim().length) this.groups.set(key, name.trim());
    return this.groups.get(key)!;
  }
  person(name: string, cleaner = false): string {
    const key = personKey(name);
    if (!key) return '';
    const have = this.people.get(key);
    const shown = name.trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    if (!have) this.people.set(key, { name: shown, cleaner });
    else {
      have.cleaner ||= cleaner;
      // The interface is Russian first: "Аня" is kept rather than "Anya".
      if (/[а-яіїє]/i.test(name) && !/[а-яіїє]/i.test(have.name)) have.name = shown;
    }
    return this.people.get(key)!.name;
  }
  category(name: string, sub = '', section = ''): string {
    const key = categoryKey(name);
    if (!key) return '';
    const c = this.categories.get(key) ?? { name: label(name), section: '', subs: new Map<string, string>() };
    this.categories.set(key, c);
    c.section ||= section;
    if (sub.trim() && categoryKey(sub) !== key && !c.subs.has(categoryKey(sub))) c.subs.set(categoryKey(sub), label(sub));
    return c.name;
  }
}

interface Context {
  file: string;
  year: number;
  /** Whether the year was read from the file and not taken from its date. */
  sure: boolean;
  lists: Lists;
  out: Books['found'];
  notes: Note[];
  balance: Map<string, number>;
  totals: { rows: number; income: number; expense: number; currency: string; undated: number; swapped: number };
  closing: { file: number; ours: number; currency: string } | null;
  levels: boolean;
  /** First-level names from plain lists: known as groups only by name. */
  loose: string[];
}

interface Journal {
  table: Table;
  header: number;
  columns: Record<string, number>;
  rows: Record<string, string>[];
}

/** A cash journal: income and expense side by side, with levels of properties, items and people. */
function asJournal(table: Table): Journal | null {
  for (let r = 0; r < Math.min(table.rows.length - 1, 15); r++) {
    if (table.rows[r].filter(Boolean).length < 4) continue;
    const columns = mapRow(table.rows[r], 'transactions');
    const has = (f: string) => f in columns;
    if (!has('date') || !(has('income') || has('expense') || has('amount')) || !has('category')) continue;
    if (!['group', 'accountable', 'rate', 'oneOff', 'subCategory'].some(has)) continue;
    return { table, header: r, columns, rows: applyMapping(table.rows, { headerRow: r, columns }) };
  }
  return null;
}

export const isJournal = (table: Table): boolean => asJournal(table) !== null;

function balanceOf(rows: string[][], what: RegExp): number | null {
  for (const row of rows) {
    const at = row.findIndex((c) => what.test(c));
    if (at < 0) continue;
    // "Остаток на начало" without a number means zero.
    return number(row.slice(at + 1).find(Boolean)) ?? 0;
  }
  return null;
}

function readJournal(j: Journal, ctx: Context) {
  const { lists, totals } = ctx;
  const heads = j.table.rows[j.header];
  const above = j.table.rows.slice(0, j.header);
  const titled = ['income', 'expense', 'amount'].map((f) => (f in j.columns ? findCurrency(heads[j.columns[f]]) : null)).find(Boolean);
  const usa = monthFirst(j.rows.map((r) => r.date));
  const rows = j.rows.filter((r) => {
    const sum = number(r.income) || number(r.expense) || number(r.amount);
    // Rows prepared in advance carry only a date, a formula or a currency.
    return (sum || r.description || r.category) && !Object.values(r).some((v) => TOTAL.test(v));
  });
  const dates = rows.map((r) => parseDate(r.date, { usa, year: ctx.year }));
  const year = usual(dates.filter((d) => d !== null).map((d) => Number(d.slice(0, 4)))) ?? (yearIn(j.table.name) || ctx.year);
  const sheetMonth = monthOf(j.table.name.trim().toLowerCase());

  // Is the second level a person? Decided for a whole item, so that a rare name is understood too.
  const byItem = new Map<string, string[]>();
  for (const r of rows)
    if (r.subCategory) byItem.set(categoryKey(r.category), [...(byItem.get(categoryKey(r.category)) ?? []), r.subCategory]);
  const people = new Set([...byItem].filter(([k, v]) => CLEANING.test(k) || v.filter(isPerson).length >= v.length * 0.6).map(([k]) => k));

  const opening = balanceOf(above, OPENING);
  const closing = balanceOf(above, CLOSING);
  const account = opening === null && closing === null ? '' : accountOf(ctx.file);
  const cash =
    findCurrency(
      above
        .flat()
        .filter((c) => OPENING.test(c) || CLOSING.test(c) || /^[A-Z]{3}$/.test(c))
        .join(' '),
    ) ??
    titled ??
    '';
  let running = ctx.balance.get(account) ?? 0;
  const first = dates.find((d) => d !== null)?.slice(0, 7);
  if (opening !== null && Math.abs(opening - running) > 0.005) {
    const add = round2(opening - running);
    ctx.out.push({
      entity: 'transactions',
      raw: {
        date: first ? `${first}-01` : iso(year, sheetMonth || 1),
        [add > 0 ? 'income' : 'expense']: String(Math.abs(add)),
        currency: cash,
        category: 'Остаток на начало',
        description: j.table.name,
        internal: '1',
        account,
      },
    });
    running = opening;
  }

  let last: string | null = null;
  for (const [i, r] of rows.entries()) {
    const notes: string[] = [];
    let date = dates[i];
    const month = monthCell(r.month);
    if (date && month && Number(date.slice(5, 7)) !== month && Number(date.slice(8)) === month) {
      // Excel took 07.05 for the 5th of July, but the month next to it says May.
      date = `${date.slice(0, 5)}${date.slice(8)}-${date.slice(5, 7)}`;
      notes.push('swapped');
      totals.swapped++;
    }
    if (!date && (number(r.income) || number(r.expense) || number(r.amount))) {
      const wanted = month || (last ? 0 : sheetMonth);
      date = last && (!wanted || Number(last.slice(5, 7)) === wanted) ? last : wanted ? iso(year, wanted) : last;
      if (date) {
        notes.push('undated');
        totals.undated++;
      }
    } else if (date) last = date;

    const category = lists.category(r.category ?? '');
    const key = categoryKey(r.category ?? '');
    let sub = label(r.subCategory ?? '');
    let worker = r.worker ? lists.person(r.worker, true) : '';
    let accountable = r.accountable ? lists.person(r.accountable) : '';
    if (sub && people.has(key)) {
      if (CLEANING.test(key)) worker ||= lists.person(sub, true);
      else accountable ||= lists.person(sub);
      sub = '';
    }
    if (sub && !isInternal(category)) lists.category(r.category, sub);

    let unit = (r.unit ?? '').trim();
    let group = (r.group ?? '').trim();
    if (!unit && group && (!ctx.levels || lists.units.has(groupKey(group)))) [unit, group] = [group, ''];
    if (unit) lists.unit(unit, group);
    else if (group) group = lists.group(group);

    const currency = findCurrency(r.currency ?? '') ?? titled ?? cash;
    const income = number(r.income);
    const amount = number(r.amount);
    const expense = number(r.expense) ?? (amount && !isIncome(category) ? amount : null);
    const got = income ?? (amount && isIncome(category) ? amount : 0);
    const rate = number(r.rate);
    ctx.out.push({
      entity: 'transactions',
      raw: {
        date: date ?? r.date,
        income: got ? String(got) : '',
        expense: expense ? String(expense) : '',
        currency,
        rate: rate && rate > 0 && currency !== 'USD' ? String(rate) : '',
        category,
        subCategory: sub,
        description: r.description ?? '',
        unit,
        group,
        accountable,
        worker,
        oneOff: number(r.oneOff) ? '1' : '',
        internal: isInternal(category) ? '1' : '',
        account,
        note: notes.join(' '),
      },
    });
    if (!got && !expense) continue;
    totals.rows++;
    totals.currency ||= currency;
    if (currency === totals.currency) {
      totals.income += got;
      totals.expense += expense ?? 0;
    }
    if (!cash || currency === cash) running = round2(running + got - (expense ?? 0));
  }
  if (account) ctx.balance.set(account, running);
  if (closing !== null) ctx.closing = { file: closing, ours: running, currency: cash };
}

/** "Costs_2024_Vera.xlsx" is the cash box of Vera. */
function accountOf(file: string): string {
  const name = /20\d\d[\s_-]+(\p{L}{3,})$/u.exec(file.trim())?.[1];
  return name && !monthOf(name) ? name : 'Общая касса';
}

/** Lists for drop-down cells and hierarchies: properties, items of the report, people. */
function readLists(table: Table, ctx: Context): boolean {
  const kind = (v: string): string => {
    const t = title(v);
    if (/^(item|статья|категория)\p{L}*( .*)? 1$/u.test(t)) return 'item1';
    if (/^(item|статья|категория|подстатья)\p{L}*( .*)? 2$/u.test(t)) return 'item2';
    if (/^(appartment|apartment|объект|группа|номер|property|unit)\p{L}*( .*)? 1$/u.test(t)) return 'unit1';
    if (/^(appartment|apartment|объект|группа|номер|property|unit)\p{L}*( .*)? 2$/u.test(t)) return 'unit2';
    if (/^(accountable|подотчетн|ответственн)/.test(t)) return 'people';
    return '';
  };
  const header = table.rows.slice(0, 5).findIndex((r) => r.some((c) => kind(c)) && !r.some((c) => /date|дата/i.test(c)));
  if (header < 0) return false;
  const at: Record<string, number> = {};
  for (const [c, v] of table.rows[header].entries()) if (kind(v)) at[kind(v)] ??= c;
  const body = table.rows.slice(header + 1);
  const pairs = (a: number | undefined, b: number | undefined) =>
    body.map((r) => [a === undefined ? '' : r[a], b === undefined ? '' : r[b]]);
  /** In a hierarchy the first level stands once above its children; in plain lists the columns are independent. */
  const nested = (p: string[][]) => {
    const heads = p.flatMap(([a], i) => (a ? [i] : []));
    return (
      heads.length > 0 &&
      (heads.length === 1 || p.some(([a]) => SECTION.test(a)) || p.some(([a, b], i) => !a && b && i > heads[0] && i < heads.at(-1)!))
    );
  };

  const units = pairs(at.unit1, at.unit2);
  if (at.unit2 !== undefined && nested(units)) {
    let group = '';
    for (const [a, b] of units) {
      group = a || group;
      if (b) ctx.lists.unit(b, group);
    }
  } else {
    for (const [, b] of units) if (b) ctx.lists.unit(b);
    ctx.loose.push(...units.map(([a]) => a).filter(Boolean));
  }

  const items = pairs(at.item1, at.item2);
  const subs = items.map(([, b]) => b).filter(Boolean);
  if (at.item2 !== undefined && nested(items)) {
    let section = '';
    let item = '';
    for (const [a, b] of items) {
      if (a && SECTION.test(a)) {
        section = a;
        item = '';
        continue;
      }
      item = a || item;
      if (!item) continue;
      if (b && CLEANING.test(item) && isPerson(b)) ctx.lists.person(b, true);
      const own = b && !isPerson(b) && categoryKey(b) !== categoryKey(item) ? b : '';
      ctx.lists.category(item, own, section);
    }
  } else {
    for (const [a] of items) if (a) ctx.lists.category(a);
    if (subs.length && subs.filter(isPerson).length >= subs.length * 0.6) for (const s of subs) ctx.lists.person(s);
  }
  if (at.people !== undefined) for (const r of body) if (r[at.people]) ctx.lists.person(r[at.people]);
  return true;
}

/** "Date | Exchange Rate, UAH/USD | Exchange Rate, EUR/USD" */
function readRates(table: Table, ctx: Context): boolean {
  const head = table.rows[0] ?? [];
  const date = head.findIndex((h) => /^(date|дата)$/i.test(h));
  const codes = head
    .map((h) => /\b([A-Z]{3})\s*[/\\]\s*([A-Z]{3})\b/.exec(h))
    .map((m) => (m && m.includes('USD') ? (m[1] === 'USD' ? m[2] : m[1]) : ''));
  if (date < 0 || !codes.some(Boolean)) return false;
  let days = 0;
  const usa = monthFirst(table.rows.slice(1).map((r) => r[date]));
  for (const r of table.rows.slice(1)) {
    const day = parseDate(r[date], { usa });
    if (!day) continue;
    let any = false;
    for (const [c, code] of codes.entries()) {
      const v = code ? number(r[c]) : null;
      if (!v || v <= 0) continue;
      // The title does not say which way round it is; a euro and a pound are worth more than a dollar.
      const strong = /^(EUR|GBP|CHF|KWD)$/.test(code);
      const perUsd = strong === v < 1 ? v : 1 / v;
      ctx.out.push({ entity: 'rates', raw: { date: day, code, perUsd: String(Math.round(perUsd * 1e6) / 1e6) } });
      any = true;
    }
    if (any) days++;
  }
  const empty = table.rows.length - 1 - days;
  ctx.notes.push({
    tone: empty > 0 ? 'info' : 'good',
    ru: `Курсы: ${days} дней${empty > 0 ? `, ещё ${empty} дат в файле без курса` : ''}.`,
    en: `Rates: ${days} days${empty > 0 ? `, ${empty} more dates have no rate in the file` : ''}.`,
  });
  return true;
}

/** Profit and loss: items down the side, months across, each with plan, fact and difference. */
function readReport(table: Table, ctx: Context): boolean {
  const at = table.rows.slice(0, 8).findIndex((r) => r.filter((c) => monthCell(c)).length >= 3);
  if (at < 0) return false;
  if (/контрол|control|check/i.test(table.name)) {
    ctx.notes.push({
      tone: 'info',
      ru: `Лист «${table.name}» — проверочные формулы, данные из него не берутся.`,
      en: `Sheet "${table.name}" holds control formulas, nothing is taken from it.`,
    });
    return true;
  }
  const head = table.rows[at];
  const under = table.rows
    .slice(at + 1, at + 3)
    .findIndex((r) => r.filter((c) => /^(план|факт|plan|fact|budget|actual)$/i.test(c)).length >= 2);
  const kinds = under < 0 ? [] : table.rows[at + 1 + under];
  const months: { month: number; plan: number; fact: number }[] = [];
  for (const [c, v] of head.entries()) {
    const month = monthCell(v);
    if (!month) continue;
    const next = head.findIndex((x, i) => i > c && x);
    const span = Array.from({ length: (next < 0 ? head.length : next) - c }, (_, i) => c + i);
    months.push({
      month,
      plan: span.find((i) => /^(план|plan|budget)$/i.test(kinds[i] ?? '')) ?? -1,
      fact: span.find((i) => /^(факт|fact|actual)$/i.test(kinds[i] ?? '')) ?? (kinds.length ? -1 : c),
    });
  }
  const body = table.rows.slice(at + (under < 0 ? 1 : under + 2));
  let section = '';
  let income = false;
  let values = 0;
  for (const [i, r] of body.entries()) {
    const name = r[0]?.trim();
    if (!name || TOTAL.test(name) || name.startsWith('\\')) continue;
    const next = body[i + 1]?.[0]?.trim() ?? '';
    if (SECTION.test(name) || (isIncome(name) && categoryKey(name) === categoryKey(next))) {
      section = name;
      income = isIncome(name);
      continue;
    }
    ctx.lists.category(name, '', section);
    for (const m of months) {
      const plan = m.plan < 0 ? null : number(r[m.plan]);
      const fact = m.fact < 0 ? null : number(r[m.fact]);
      if (!plan && !fact) continue;
      values++;
      ctx.out.push({
        entity: 'plans',
        raw: {
          month: iso(ctx.year, m.month),
          category: label(name),
          type: income || isIncome(name) ? 'income' : 'expense',
          section,
          plan: plan ? String(Math.abs(plan)) : '',
          fact: fact ? String(Math.abs(fact)) : '',
          note: ctx.sure ? '' : 'year',
        },
      });
    }
  }
  if (!values)
    ctx.notes.push({
      tone: 'warn',
      ru: `В отчёте «${table.name}» нет ни одной суммы: его формулы ссылаются на другую книгу. Взяты только статьи и разделы, а сам отчёт система построит из журнала операций.`,
      en: `The report "${table.name}" has no amounts: its formulas refer to another workbook. Only items and sections are taken; the report itself is built from the journal.`,
    });
  return true;
}

/** Pivot table of Excel: days across, people and properties down the side. */
function readPivot(table: Table, ctx: Context): boolean {
  const at = table.rows
    .slice(0, 8)
    .findIndex((r) => r.slice(1).filter((c) => /\d{4}/.test(c) && (parseDate(c) || parseDate(c, { usa: true }))).length >= 3);
  if (at < 0) return false;
  const head = table.rows[at];
  const usa = monthFirst(head, true);
  const days = head.flatMap((c, i) => {
    const day = i && /\d{4}/.test(c) ? parseDate(c, { usa }) : null;
    return day ? [{ i, day }] : [];
  });
  const lines = table.rows.slice(at + 1).filter((r) => r[0] && !BLANK.test(r[0]));
  const cells = lines.flatMap((r) => days.map((d) => r[d.i]).filter(Boolean));
  // Words in the cells mean an occupancy chart, which is read elsewhere.
  if (cells.length < 3 || cells.some((c) => number(c) === null)) return false;
  const total = lines.find((r) => TOTAL.test(r[0]));
  const rows = lines.filter((r) => !TOTAL.test(r[0])).map((r) => ({ name: r[0], sums: days.map((d) => number(r[d.i]) ?? 0) }));

  // A parent line is the sum of the lines below it; when all lines fit, the levels are known for sure.
  const pairs: { outer: string; inner: string; sums: number[] }[] = [];
  let i = 0;
  while (i < rows.length) {
    const left = [...rows[i].sums];
    let k = i + 1;
    while (k < rows.length && left.some((v) => Math.abs(v) > 0.005)) {
      for (const [d, v] of rows[k].sums.entries()) left[d] -= v;
      if (left.some((v) => v < -0.005)) break;
      k++;
    }
    if (k === i + 1 || left.some((v) => Math.abs(v) > 0.005)) break;
    for (const r of rows.slice(i + 1, k)) pairs.push({ outer: rows[i].name, inner: r.name, sums: r.sums });
    i = k;
  }
  const nested = i >= rows.length;
  const names = (pick: 'outer' | 'inner') => [...new Set(pairs.map((p) => p[pick]))];
  const share = (list: string[]) => list.filter(isPerson).length / Math.max(1, list.length);
  const outerPeople = !nested || share(names('outer')) >= share(names('inner'));
  const lineup = nested ? pairs : rows.map((r) => ({ outer: '', inner: r.name, sums: r.sums }));
  const cleaning = CLEANING.test(`${ctx.file} ${table.name}`);
  let sum = 0;
  let count = 0;
  for (const p of lineup) {
    const [who, unit] = outerPeople ? [p.outer, p.inner] : [p.inner, p.outer];
    const worker = who ? ctx.lists.person(who, cleaning) : '';
    ctx.lists.unit(unit);
    for (const [d, v] of p.sums.entries()) {
      if (!v) continue;
      sum += v;
      count++;
      ctx.out.push({
        entity: 'transactions',
        raw: { date: days[d].day, expense: String(v), category: cleaning ? ctx.lists.category('Уборка') : '', unit, worker, note: 'pivot' },
      });
    }
  }
  const last = total?.filter((c) => number(c) !== null).at(-1);
  const wanted = head.some((c) => TOTAL.test(c)) ? number(last) : total ? days.reduce((n, d) => n + (number(total[d.i]) ?? 0), 0) : null;
  const ok = wanted === null || Math.abs(wanted - sum) < 0.01;
  ctx.notes.push({
    tone: ok ? 'good' : 'warn',
    ru: `Сводная таблица: ${count} записей на ${shown(sum)}${wanted === null ? '' : ok ? ', итог совпал с файлом' : `, а в файле итог ${shown(wanted)}`}.`,
    en: `Pivot table: ${count} records for ${shown(sum)}${wanted === null ? '' : ok ? ', the total matches the file' : `, but the file says ${shown(wanted)}`}.`,
  });
  return true;
}

/**
 * Reads management books of a rental business by rules, without a model: cash journals,
 * hierarchies of properties and items, day rates, plan/fact reports and pivot tables.
 */
export function readBooks(tables: Table[], fileName: string, made: Date | null = null): Books {
  const file = fileName.replace(/\.[^.]+$/, '');
  const used = new Set<Table>();
  const journals = tables.map(asJournal).filter((j) => j !== null);
  const written = usual(
    journals.flatMap((j) => j.rows.map((r) => parseDate(r.date ?? '', { year: 1 }))).flatMap((d) => (d ? [Number(d.slice(0, 4))] : [])),
  );
  const named = yearIn(file) || tables.map((t) => yearIn(t.name)).find(Boolean) || written || 0;
  const ctx: Context = {
    file,
    year: named || Number(toDay(made ?? new Date()).slice(0, 4)),
    sure: named > 0,
    lists: new Lists(),
    out: [],
    notes: [],
    balance: new Map(),
    totals: { rows: 0, income: 0, expense: 0, currency: '', undated: 0, swapped: 0 },
    closing: null,
    loose: [],
    levels: journals.some((j) => j.rows.some((r) => r.unit && r.group)),
  };
  // Names written on both levels are known before the first row is read.
  for (const j of journals) for (const r of j.rows) if (r.unit && r.group) ctx.lists.unit(r.unit, r.group);
  for (const j of journals) {
    readJournal(j, ctx);
    used.add(j.table);
  }
  for (const t of tables) {
    if (used.has(t)) continue;
    if (readRates(t, ctx) || readReport(t, ctx) || readPivot(t, ctx) || readLists(t, ctx)) used.add(t);
  }

  const { totals: s, closing } = ctx;
  if (s.rows)
    ctx.notes.unshift({
      tone: 'info',
      ru: `Журнал: ${s.rows} операций, поступления ${shown(s.income)}, расходы ${shown(s.expense)} ${s.currency}.`,
      en: `Journal: ${s.rows} transactions, income ${shown(s.income)}, expenses ${shown(s.expense)} ${s.currency}.`,
    });
  if (closing) {
    const ok = Math.abs(closing.file - closing.ours) < 0.01;
    ctx.notes.push({
      tone: ok ? 'good' : 'warn',
      ru: ok
        ? `Остаток кассы сошёлся с файлом: ${shown(closing.ours)} ${closing.currency}.`
        : `Остаток кассы не сошёлся: в файле ${shown(closing.file)}, по операциям ${shown(closing.ours)} ${closing.currency}.`,
      en: ok
        ? `The cash balance matches the file: ${shown(closing.ours)} ${closing.currency}.`
        : `The cash balance differs: ${shown(closing.file)} in the file, ${shown(closing.ours)} ${closing.currency} by transactions.`,
    });
  }
  if (s.undated)
    ctx.notes.push({
      tone: 'warn',
      ru: `У ${s.undated} операций в файле нет даты: поставлена дата соседней строки или начало месяца.`,
      en: `${s.undated} transactions have no date in the file: the date of the line above or the start of the month was used.`,
    });
  if (s.swapped)
    ctx.notes.push({
      tone: 'warn',
      ru: `У ${s.swapped} операций день и месяц были перепутаны: исправлено по столбцу «Месяц».`,
      en: `In ${s.swapped} transactions the day and month were swapped: corrected by the "Month" column.`,
    });

  for (const g of ctx.loose) if (ctx.lists.groups.has(groupKey(g))) ctx.lists.group(g);
  const alone = [...new Set(ctx.loose)].filter((g) => !ctx.lists.units.has(groupKey(g)) && !ctx.lists.groups.has(groupKey(g)));
  if (alone.length)
    ctx.notes.push({
      tone: 'info',
      ru: `Группы без номеров: ${alone.join(', ')}. Они появятся, когда к ним будут отнесены деньги или номера.`,
      en: `Groups without units: ${alone.join(', ')}. They appear once money or units belong to them.`,
    });

  const group = (name: string) => ctx.lists.groups.get(groupKey(name)) ?? name;
  const found: Books['found'] = [];
  for (const u of ctx.lists.units.values()) found.push({ entity: 'units', raw: { name: u.name, groupName: group(u.group) } });
  for (const p of ctx.lists.people.values()) found.push({ entity: 'staff', raw: { name: p.name, role: p.cleaner ? 'Уборка' : '' } });
  for (const c of ctx.lists.categories.values())
    found.push({
      entity: 'categories',
      raw: { name: c.name, type: isIncome(c.name) ? 'income' : 'expense', section: c.section, subs: [...c.subs.values()].join('; ') },
    });
  // One spelling of a person everywhere, whichever sheet it came from first.
  for (const f of ctx.out) {
    if (f.raw.group) f.raw.group = group(f.raw.group);
    for (const k of ['accountable', 'worker']) if (f.raw[k]) f.raw[k] = ctx.lists.people.get(personKey(f.raw[k]))?.name ?? f.raw[k];
  }
  return { found: [...found, ...ctx.out], notes: ctx.notes, used };
}
