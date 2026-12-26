import { addDays, fromDay } from '../../shared/dates';
import { findCurrency, monthOf, parseDate, parseMoney, plainName } from './values';

/** One sheet cell by cell. `area` names the merged block or the colour a cell belongs to. */
export interface Grid {
  name: string;
  text: string[][];
  area: string[][];
}
interface Stay {
  unit: string;
  text: string;
  start: string;
  /** Day after the last marked cell; empty when the sheet does not show how long the stay is. */
  end: string;
  money: string[];
}

const MIN_DAYS = 7;
const TOTALS = /^(итог|всего|разом|усього|total|sum|загруз|заполн|доход|расход|прибыл)/i;
const MARK = /^([xхv+*#✓✔-]|занято|зайнято|бронь|busy|booked|occupied)$/i;
const CLOSED = /^(закрыт|ремонт|блок|не сда|хозя|владел|зачинен|closed|blocked|repair|owner)/i;
const HEAD = ['Объект', 'Гость', 'Телефон', 'Заезд', 'Выезд', 'Сумма', 'Источник', 'Примечание'];

/** Month and year named in a title: "Январь 2027", "01.2027", "Jan". */
function period(text: string): { month: number; year: number } {
  const year = Number(/(?:^|\D)(20\d\d)(?!\d)/.exec(text)?.[1] ?? 0);
  const digits = /(?:^|\D)(0?[1-9]|1[0-2])[./-]20\d\d/.exec(text)?.[1];
  const word = (text.match(/[A-Za-zА-Яа-яІіЇїЄє]{3,}/g) ?? []).find((w) => monthOf(w));
  return { month: digits ? Number(digits) : word ? monthOf(word) : 0, year };
}

/** Days written across a row, by column. Bare numbers take their month from the title. */
function daysOf(row: string[], title: () => { month: number; year: number }): Map<number, string> | null {
  let best = new Map<number, string>();
  let run = new Map<number, string>();
  let last = '';
  const close = () => {
    if (run.size > best.size) best = run;
    run = new Map();
    last = '';
  };
  let named: { month: number; year: number } | undefined;
  for (const [c, raw] of row.entries()) {
    if (!raw) continue;
    const number = /^(?:[а-яіїєa-z]{2,3}\.?,?\s*)?(\d{1,2})(?:,?\s*[а-яіїєa-z]{2,3}\.?)?$/i.exec(raw);
    const next = last && addDays(last, 1);
    let day: string | null = null;
    if (/\d/.test(raw)) {
      const full = /\d{4}/.test(raw);
      day = parseDate(raw, full ? {} : { year: Number((next || `${(named ??= title()).year}`).slice(0, 4)) });
      if (!day && number) {
        const n = Number(number[1]);
        if (next) day = Number(next.slice(8)) === n ? next : null;
        else {
          named ??= title();
          if (named.month) day = parseDate(`${n}.${named.month}.${named.year}`);
        }
      }
    }
    if (!day) {
      close();
      continue;
    }
    if (next && day !== next) close();
    run.set(c, day);
    last = day;
  }
  close();
  return best.size >= MIN_DAYS ? best : null;
}

const common = (list: string[]): [string, number] => {
  const count = new Map<string, number>();
  for (const x of list) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
};

/** Colours of weekends and striped rows are decoration, not stays. */
function plainAreas(grid: Grid, rows: number[], cols: number[]): string[][] {
  const area = rows.map((r) => cols.map((c) => grid.area[r]?.[c] ?? ''));
  const colour = (a: string) => a.startsWith('#');
  const columns = cols.map((_, i) => {
    const [value, n] = common(area.map((line) => line[i]).filter(colour));
    return rows.length > 2 && n > rows.length * 0.6 ? value : '';
  });
  return area.map((line) => {
    const [value, n] = common(line.filter(colour));
    const stripe = n > cols.length * 0.9 ? value : '';
    return line.map((a, i) => (colour(a) && (a === columns[i] || a === stripe) ? '' : a));
  });
}

const amountOnly = (t: string) => /\d/.test(t) && !/\p{L}{2,}/u.test(t.replace(/грн|uah|usd|eur|ils|руб|pln|gel/gi, ''));

function readSection(grid: Grid, header: number, end: number, days: Map<number, string>): Stay[] {
  const cols = [...days.keys()];
  const body = Array.from({ length: end - header - 1 }, (_, i) => header + 1 + i);
  // The property is the side column with the most different names; plain numbers only if there is nothing else.
  let side = -1;
  let score = 0;
  for (let c = 0; c < cols[0]; c++) {
    const values = new Set(body.map((r) => grid.text[r]?.[c] ?? '').filter(Boolean));
    const words = [...values].filter((v) => /\p{L}/u.test(v)).length;
    const s = words * 1000 + values.size;
    if (s > score) [side, score] = [c, s];
  }
  if (side < 0) return [];
  const rows = body.filter((r) => grid.text[r]?.[side] && !TOTALS.test(grid.text[r][side]));
  const areas = plainAreas(grid, rows, cols);
  const stays: Stay[] = [];
  let measured = false;
  for (const [i, r] of rows.entries()) {
    let open: { stay: Stay; area: string; from: number; to: number } | null = null;
    for (const [k, c] of cols.entries()) {
      const text = grid.text[r][c] ?? '';
      const area = areas[i][k];
      const joined: boolean = Boolean(open && area && area === open.area);
      if (
        open &&
        ((joined && (!text || text === open.stay.text || amountOnly(text))) || (text && (text === open.stay.text || amountOnly(text))))
      ) {
        if (text && text !== open.stay.text) open.stay.money.push(text);
        open.to = k;
        open.stay.end = addDays(days.get(c)!, 1);
        measured = true;
        continue;
      }
      open = null;
      if (!text || amountOnly(text)) continue;
      const day = days.get(c)!;
      open = { stay: { unit: grid.text[r][side], text, start: day, end: addDays(day, 1), money: [] }, area, from: k, to: k };
      stays.push(open.stay);
      if (area) measured = true;
    }
  }
  // Names without any width: check-out has to be filled in by the person.
  if (!measured) for (const s of stays) s.end = '';
  return stays;
}

function readGrid(grid: Grid, file: string, year: number): Stay[] {
  const heads: [number, Map<number, string>][] = [];
  let after = 0;
  for (const [r, row] of grid.text.entries()) {
    const days = daysOf(row, () => {
      const near = [
        row.join(' '),
        ...grid.text
          .slice(Math.max(after, r - 3), r)
          .reverse()
          .map((x) => x.join(' ')),
        grid.name,
        file,
      ].map(period);
      return { month: near.find((p) => p.month)?.month ?? 0, year: near.find((p) => p.year)?.year ?? year };
    });
    if (days) {
      heads.push([r, days]);
      after = r + 1;
    }
  }
  return heads.flatMap(([r, days], i) => readSection(grid, r, heads[i + 1]?.[0] ?? grid.text.length, days));
}

const turn = (m: string[][]): string[][] =>
  Array.from({ length: Math.max(0, ...m.map((r) => r.length)) }, (_, c) => m.map((r) => r[c] ?? ''));

/** Splits "Иван Петров +380 67 111 22 33, 400$, букинг" into parts. */
function details(s: Stay): string[] {
  let rest = s.text;
  const take = (re: RegExp): string => {
    const found = re.exec(rest)?.[0] ?? '';
    if (found) rest = rest.replace(found, ' ');
    return found.trim();
  };
  const phone = take(/\+?\d[\d\s()-]{8,}\d/);
  const source = take(/airbnb|эйр\s?бнб|аир\s?бнб|air\s?bnb|booking(\.com)?|букинг/i);
  const written = take(/(?:[$€₴£₪]\s*\d[\d\s.,]*)|(?:\d[\d\s.,]*(?:грн|₴|\$|€|£|₪|uah|usd|eur|ils|pln|zł|gel|₾|долл?|евро|руб|₽)\.?)/i);
  // "Аня 4500": a bare number after the name is the sum.
  const price = written || (/\p{L}/u.test(rest) ? take(/(?<=\s)\d{3,6}(?=\s*$)/) : '');
  const sums = s.money.map(parseMoney).filter((m) => m !== null);
  const total =
    price || (sums.length ? `${sums.reduce((n, m) => n + m.amount, 0)} ${sums.find((m) => m.currency)?.currency ?? ''}`.trim() : '');
  const name = rest.replace(/[\s,;:/|()-]+/g, (x) => (x.includes('-') && !x.includes(' ') ? '-' : ' ')).trim();
  const closed = CLOSED.test(name);
  const guest = MARK.test(name) || closed ? '' : name;
  const channel = /b[o0]|бук/i.test(source) && !/air|эйр|аир/i.test(source) ? 'Booking.com' : source ? 'Airbnb' : '';
  const note = closed ? s.text : guest !== s.text && (phone || price) && findCurrency(s.text) !== null ? s.text : '';
  return [s.unit, guest, phone, s.start, s.end, total, closed ? 'blocked' : channel, note];
}

/**
 * Reads occupancy charts kept by hand: properties down the side, days across (or the
 * other way round), guests in the cells. Returns an ordinary table of stays and the
 * sheets it came from, or null when the book has no such charts.
 */
export function readBoards(grids: Grid[], file: string, now = new Date()): { rows: string[][]; sheets: Set<string> } | null {
  const title = file.replace(/\.[^.]+$/, '');
  const years = [title, ...grids.map((g) => g.name)].map((t) => period(t).year).filter(Boolean);
  const year = years[0] ?? now.getUTCFullYear();
  const all: Stay[] = [];
  const sheets = new Set<string>();
  for (const grid of grids) {
    let stays = readGrid(grid, title, year);
    if (!stays.length) stays = readGrid({ name: grid.name, text: turn(grid.text), area: turn(grid.area) }, title, year);
    if (stays.length) sheets.add(grid.name);
    all.push(...stays);
  }
  if (!all.length) return null;
  // A stay over the end of the month is written on two sheets.
  all.sort((a, b) => plainName(a.unit).localeCompare(plainName(b.unit)) || fromDay(a.start).getTime() - fromDay(b.start).getTime());
  const joined: Stay[] = [];
  for (const s of all) {
    const last = joined.at(-1);
    if (last && s.start.endsWith('-01') && last.end === s.start && plainName(last.unit) === plainName(s.unit) && last.text === s.text) {
      last.end = s.end;
      last.money.push(...s.money);
    } else joined.push(s);
  }
  return { rows: [HEAD, ...joined.map(details)], sheets };
}
