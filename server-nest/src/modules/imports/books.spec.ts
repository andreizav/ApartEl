import { readBooks } from './books';
import { isPerson, personKey } from './people';
import { sameWord } from './values';

// Every name and figure here is made up.
const HEAD = [
  'Дата',
  'Месяц',
  'Статья 1',
  'Статья 2',
  'Объект 1',
  'Объект 2',
  'Описание',
  'Приход',
  'Расход',
  'Валюта',
  'Курс',
  'Подотчетное лицо',
];
const journal = (rows: string[][], above: string[][] = []) => ({ name: 'Журнал', rows: [...above, HEAD, ...rows] });
const line = (date: string, month: string, item: string, sub: string, expense: string, income = '', what = 'x') => [
  date,
  month,
  item,
  sub,
  'Sunny House',
  'Blue',
  what,
  income,
  expense,
  'UAH',
  '25',
  'Оля',
];
const raws = (b: ReturnType<typeof readBooks>, entity: string) => b.found.filter((f) => f.entity === entity).map((f) => f.raw);

describe('cash journal', () => {
  it('separates people from items and keeps both levels of properties', () => {
    const b = readBooks(
      [
        journal([
          line('05.02.2024', 'февраль', 'Уборка', 'Марина', '150'),
          line('06.02.2024', 'февраль', 'Хозрасходы', 'МоющиеСредства', '80'),
        ]),
      ],
      'Costs 2024.xlsx',
    );
    const [clean, soap] = raws(b, 'transactions');
    expect(clean).toMatchObject({
      date: '2024-02-05',
      worker: 'Марина',
      subCategory: '',
      unit: 'Blue',
      group: 'Sunny House',
      accountable: 'Оля',
      rate: '25',
    });
    expect(soap).toMatchObject({ worker: '', subCategory: 'Моющие средства', expense: '80' });
    expect(raws(b, 'staff').map((s) => s.name)).toEqual(expect.arrayContaining(['Марина', 'Оля']));
  });

  it('repairs swapped and missing dates and says so', () => {
    const b = readBooks(
      [
        journal([
          line('05.02.2024', 'февраль', 'Интернет', '', '10'),
          line('02.07.2024', 'июль', 'Интернет', '', '10'),
          line('07.05.2024', 'июль', 'Интернет', '', '20'),
          line('', 'июль', 'Интернет', '', '30'),
        ]),
      ],
      'Costs 2024.xlsx',
    );
    const t = raws(b, 'transactions');
    expect(t[2]).toMatchObject({ date: '2024-07-05', note: 'swapped' });
    expect(t[3]).toMatchObject({ date: '2024-07-05', note: 'undated' });
    expect(b.notes.filter((n) => n.tone === 'warn')).toHaveLength(2);
  });

  it('starts the cash box from its opening balance and checks the closing one', () => {
    const rows = [line('01.03.2024', 'март', 'Внутренние поступления', '', '', '500'), line('02.03.2024', 'март', 'Ремонт', '', '200')];
    const file = 'Costs 2024_Vera.xlsx';
    const good = readBooks(
      [
        journal(rows, [
          ['Остаток на начало', '100'],
          ['Остаток на конец', '400'],
        ]),
      ],
      file,
    );
    expect(raws(good, 'transactions')[0]).toMatchObject({ income: '100', internal: '1', account: 'Vera', date: '2024-03-01' });
    expect(raws(good, 'transactions')[1]).toMatchObject({ income: '500', internal: '1' });
    expect(good.notes.some((n) => n.tone === 'good')).toBe(true);
    const bad = readBooks(
      [
        journal(rows, [
          ['Остаток на начало', '100'],
          ['Остаток на конец', '450'],
        ]),
      ],
      file,
    );
    expect(bad.notes.some((n) => n.tone === 'warn')).toBe(true);
  });
});

describe('lists, rates and reports', () => {
  it('reads a hierarchy of properties and items', () => {
    const b = readBooks(
      [
        {
          name: 'Лист1',
          rows: [
            ['Статья 1', 'Статья 2', 'Объект 1', 'Объект 2'],
            ['Costs Cleaning', '', 'Sunny House', 'Blue'],
            ['Уборка', 'Марина', '', 'Green'],
            ['Хозрасходы', 'Инвентарь', 'Moon House', 'White'],
            ['', 'Бытовая химия', '', 'Black'],
          ],
        },
      ],
      'Hierarchy.xlsx',
    );
    expect(raws(b, 'units').map((u) => [u.groupName, u.name])).toEqual([
      ['Sunny House', 'Blue'],
      ['Sunny House', 'Green'],
      ['Moon House', 'White'],
      ['Moon House', 'Black'],
    ]);
    expect(raws(b, 'categories')).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'Хозрасходы', section: 'Costs Cleaning' })]),
    );
    expect(raws(b, 'staff').map((s) => s.name)).toEqual(['Марина']);
  });

  it('turns rates into units of currency per dollar, whichever way they are written', () => {
    const b = readBooks(
      [
        {
          name: 'Rates',
          rows: [
            ['Date', 'Exchange Rate, UAH/USD', 'Exchange Rate, EUR/USD'],
            ['01.02.2024', '40', '1.25'],
            ['02.02.2024', '', ''],
          ],
        },
      ],
      'Rates.xlsx',
    );
    expect(raws(b, 'rates')).toEqual([
      { date: '2024-02-01', code: 'UAH', perUsd: '40' },
      { date: '2024-02-01', code: 'EUR', perUsd: '0.8' },
    ]);
  });

  it('reads plan and fact by months', () => {
    const b = readBooks(
      [
        {
          name: 'P&L 2024',
          rows: [
            ['', 'Январь', '', '', 'Февраль', '', '', 'Март', '', ''],
            ['', 'План', 'Факт', 'Откл', 'План', 'Факт', 'Откл', 'План', 'Факт', 'Откл'],
            ['Costs House', '', '', '', '', '', '', '', '', ''],
            ['Интернет', '100', '90', '10', '', '95', '', '', '', ''],
            ['Итого', '100', '90', '10', '', '95', '', '', '', ''],
          ],
        },
      ],
      'P&L.xlsx',
    );
    expect(raws(b, 'plans')).toEqual([
      { month: '2024-01-01', category: 'Интернет', type: 'expense', section: 'Costs House', plan: '100', fact: '90', note: '' },
      { month: '2024-02-01', category: 'Интернет', type: 'expense', section: 'Costs House', plan: '', fact: '95', note: '' },
    ]);
  });

  it('unfolds a pivot table and checks its total', () => {
    const rows = [
      ['Названия строк', '1/2/2024', '1/3/2024', '1/14/2024', 'Общий итог'],
      ['Марина', '150', '100', '', '250'],
      ['Blue', '150', '', '', '150'],
      ['Green', '', '100', '', '100'],
      ['Оля', '', '', '120', '120'],
      ['Blue', '', '', '120', '120'],
      ['Общий итог', '150', '100', '120', '370'],
    ];
    const b = readBooks([{ name: 'Лист1', rows }], 'Cleaning.xlsx');
    expect(raws(b, 'transactions').map((t) => [t.date, t.worker, t.unit, t.expense, t.category])).toEqual([
      ['2024-01-02', 'Марина', 'Blue', '150', 'Уборка'],
      ['2024-01-03', 'Марина', 'Green', '100', 'Уборка'],
      ['2024-01-14', 'Оля', 'Blue', '120', 'Уборка'],
    ]);
    expect(b.notes[0].tone).toBe('good');
  });

  it('leaves other tables to the usual reading', () => {
    const b = readBooks(
      [
        {
          name: 'Брони',
          rows: [
            ['Квартира', 'Гость', 'Заезд', 'Выезд'],
            ['Blue', 'Иван', '01.02.2024', '03.02.2024'],
          ],
        },
      ],
      'x.xlsx',
    );
    expect(b.used.size).toBe(0);
    expect(b.found).toEqual([]);
  });
});

describe('names', () => {
  it('knows one person in two alphabets', () => {
    expect(personKey('Аня')).toBe(personKey('Anya'));
    expect(isPerson('Марина')).toBe(true);
    expect(isPerson('Бытовая химия')).toBe(false);
  });
  it('forgives one missing letter, but not another number', () => {
    expect(sameWord('rytm', 'rythm')).toBe(true);
    expect(sameWord('room1', 'room12')).toBe(false);
  });
});
