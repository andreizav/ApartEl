import { fromDay, toDay } from '../../shared/dates';
import { round2 } from '../../shared/json';

const MONTHS: [RegExp, number][] = [
  [/^(янв|січ|jan)/, 1],
  [/^(фев|лют|feb)/, 2],
  [/^(мар|бер|mar)/, 3],
  [/^(апр|кві|apr)/, 4],
  [/^(ма[йя]|тра|may)/, 5],
  [/^(июн|чер|jun)/, 6],
  [/^(июл|лип|jul)/, 7],
  [/^(авг|сер|aug)/, 8],
  [/^(сен|вер|sep)/, 9],
  [/^(окт|жов|oct|okt)/, 10],
  [/^(ноя|лис|nov)/, 11],
  [/^(дек|гру|dec)/, 12],
];
export const monthOf = (word: string): number => MONTHS.find(([re]) => re.test(word.toLowerCase()))?.[1] ?? 0;

function make(y: number, m: number, d: number): string | null {
  const year = y < 100 ? 2000 + y : y;
  if (year < 2000 || year > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const day = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // 31.02 rolls over to March and is therefore refused.
  return toDay(fromDay(day)) === day ? day : null;
}

/** Is `a/b/yyyy` month first? Decided for a whole column, because one value may fit both. */
export function monthFirst(values: string[], fallback = false): boolean {
  let first = false;
  let second = false;
  for (const v of values) {
    const m = /^(\d{1,2})\/(\d{1,2})\/\d{2,4}/.exec(v.trim());
    if (!m) continue;
    if (Number(m[1]) > 12) first = true;
    if (Number(m[2]) > 12) second = true;
  }
  return first ? false : second ? true : fallback;
}

export function parseDate(raw: string, { usa = false, year = new Date().getFullYear() } = {}): string | null {
  const v = raw.trim().replace(/\s*(г\.?|року|года)\s*$/i, '');
  if (!v) return null;
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(v);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})([-./])(\d{1,2})(?:[-./](\d{2,4}))?(?!\d)/.exec(v);
  if (m) {
    const y = m[4] ? +m[4] : year;
    return m[2] === '/' && usa ? make(y, +m[1], +m[3]) : make(y, +m[3], +m[1]);
  }
  m = /^(\d{1,2})\s*[-\s]?\s*([A-Za-zА-Яа-яІіЇїЄє]{3,})\.?,?\s*(\d{4})?/.exec(v);
  if (m && monthOf(m[2])) return make(m[3] ? +m[3] : year, monthOf(m[2]), +m[1]);
  m = /^(?:[A-Za-z]{3,9},\s*)?([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?/.exec(v);
  if (m && monthOf(m[1])) return make(m[3] ? +m[3] : year, monthOf(m[1]), +m[2]);
  // An Excel day number that lost its date format.
  if (/^\d{5}(\.\d+)?$/.test(v) && +v > 36_500 && +v < 73_500) return toDay(new Date(Date.UTC(1899, 11, 30) + Math.floor(+v) * 86_400_000));
  return null;
}

const CURRENCIES: [RegExp, string][] = [
  [/грн|₴|uah|гривн/i, 'UAH'],
  [/₪|ils|nis|шек/i, 'ILS'],
  [/€|eur|евро|євро/i, 'EUR'],
  [/£|gbp/i, 'GBP'],
  [/zł|pln|злот/i, 'PLN'],
  [/₽|rub|руб/i, 'RUB'],
  [/₾|gel|лари/i, 'GEL'],
  [/₺|\btry\b/i, 'TRY'],
  [/\$|usd|долл?/i, 'USD'],
];
export const findCurrency = (raw: string): string | null => CURRENCIES.find(([re]) => re.test(raw))?.[1] ?? null;

/** `1 500,50 грн`, `$1,234.50`, `1.234,50`, `(300)` */
export function parseMoney(raw: string): { amount: number; currency: string | null } | null {
  const currency = findCurrency(raw);
  const digits = /[-(−]?\s*[\d][\d\s\u00a0\u202f.,'’]*/.exec(raw.replace(/^[^\d(−-]+(?=[\d(−-])/, (p) => (/[-−]/.test(p) ? '-' : '')))?.[0];
  if (!digits) return null;
  const negative = /^[-(−]/.test(digits.trim());
  let n = digits.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  const comma = n.lastIndexOf(',');
  const dot = n.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) n = comma > dot ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '');
  else if (comma >= 0) n = /^\d{1,3}(,\d{3})+$/.test(n) ? n.replace(/,/g, '') : n.replace(/,/g, '.');
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(n)) n = n.replace(/\./g, '');
  const amount = Number(n);
  return Number.isFinite(amount) ? { amount: round2(negative ? -amount : amount), currency } : null;
}

export const parseCount = (raw: string): number | null => {
  const m = /-?\d+(?:[.,]\d+)?/.exec(raw.replace(/\s/g, ''));
  return m ? Math.round(Number(m[0].replace(',', '.'))) : null;
};

export function parseSource(raw: string): string {
  const v = raw.toLowerCase();
  if (/airbnb|аирб|эйрб|абнб|ейрб/.test(v)) return 'airbnb';
  if (/booking|букинг|букінг/.test(v)) return 'booking';
  if (/vrbo|homeaway/.test(v)) return 'vrbo';
  if (/expedia/.test(v)) return 'expedia';
  if (/блок|ремонт|закрыт|закрит|block|closed|владел|owner/.test(v)) return 'blocked';
  return !v || /прям|direct|знаком|повтор|whats|telegram|телефон|звон/.test(v) ? 'direct' : 'other';
}

export const isCancelled = (raw: string): boolean => /cancel|отмен|скасов|no[\s_-]?show|незаезд/i.test(raw);

const letters = (text: string): string => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const plainName = (raw: string): string => {
  const text = raw.toLowerCase().replace(/ё/g, 'е');
  const short = text.replace(
    /(^|[\s.,(])(кв|квартира|апартаменты?|апарт|студия|номер|объект|apt|apartments?|unit|room|flat|№|#)(?=[\s.,)\d]|$)/g,
    '$1 ',
  );
  // "Студия" alone is a name, not a word before a name.
  return letters(short) || letters(text);
};

const apart = (name: string) => name.replace(/(\p{L})(?=\d)/gu, '$1 ');
const digitsOf = (name: string) => (name.match(/\d+/g) ?? []).join();

/** The same word with one letter left out or added; numbers must be equal. */
export function sameWord(a: string, b: string): boolean {
  if (apart(a) === apart(b)) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length < 4 || long.length !== short.length + 1 || digitsOf(a) !== digitsOf(b)) return false;
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return /\p{L}/u.test(long[i]) && short.slice(i) === long.slice(i + 1);
}

/** Finds the property a person meant: "кв. Аркадия 12" is "Аркадия 12", but never "Аркадия 1". */
export function matchName<T extends { name: string; aliases?: string }>(raw: string, list: T[]): T | null {
  const want = plainName(raw);
  if (!want) return null;
  const exact =
    list.find((x) => plainName(x.name) === want) ?? list.find((x) => x.aliases?.split('\n').some((a) => a && plainName(a) === want));
  if (exact) return exact;
  // "Lesi3" and "Lesi 3", "Rytm" and "Rythm", "Autentich" and "Autentic".
  const near = list.filter((x) => sameWord(plainName(x.name), want));
  if (near.length === 1) return near[0];
  const words = new Set(want.split(' '));
  const numbers = (s: Set<string>) =>
    [...s]
      .filter((w) => /\d/.test(w))
      .sort()
      .join();
  const close = list.filter((x) => {
    const have = new Set(plainName(x.name).split(' ').filter(Boolean));
    if (!have.size || numbers(have) !== numbers(words)) return false;
    const [small, big] = have.size <= words.size ? [have, words] : [words, have];
    return [...small].every((w) => big.has(w)) && [...small].join('').length >= 4;
  });
  return close.length === 1 ? close[0] : null;
}
