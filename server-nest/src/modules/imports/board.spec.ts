import * as XLSX from 'xlsx';
import { Grid, readBoards } from './board';
import { detect } from './columns';
import { readContents } from './readers';

const grid = (name: string, text: string[][], area: Record<string, string> = {}): Grid => ({
  name,
  text,
  area: text.map((r, i) => r.map((_, c) => area[`${i}:${c}`] ?? '')),
});
const days = (n: number, from = 1) => Array.from({ length: n }, (_, i) => String(from + i));
const line = (n: number, cells: Record<number, string>) => Array.from({ length: n }, (_, i) => cells[i] ?? '');
/** Unit, guest, check-in, check-out, sum. */
const short = (rows: string[][]) => rows.slice(1).map((r) => [r[0], r[1], r[3], r[4], r[5]]);

describe('occupancy charts', () => {
  it('reads merged blocks, sums and phones, and joins a stay over the end of the month', async () => {
    const book = XLSX.utils.book_new();
    const jan = XLSX.utils.aoa_to_sheet([
      ['Квартира', ...Array.from({ length: 31 }, (_, i) => i + 1)],
      ['Аркадия 11', null, 'Иван Петров +380 67 111 22 33', null, null, null, 'Мария, 400$'],
      ['Аркадия 12', ...Array<null>(28).fill(null), 'John Smith'],
      ['Итого', 5],
    ]);
    jan['!merges'] = ['C2:F2', 'G2:H2', 'AD3:AF3'].map((x) => XLSX.utils.decode_range(x));
    const feb = XLSX.utils.aoa_to_sheet([
      ['Квартира', ...Array.from({ length: 28 }, (_, i) => i + 1)],
      ['Аркадия 12', 'John Smith'],
    ]);
    feb['!merges'] = [XLSX.utils.decode_range('B2:C2')];
    XLSX.utils.book_append_sheet(book, jan, 'Январь');
    XLSX.utils.book_append_sheet(book, feb, 'Февраль');
    const file = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const { tables } = await readContents('Шахматка 2027.xlsx', file);
    expect(tables).toHaveLength(1);
    expect(detect(tables[0].rows)?.entity).toBe('bookings');
    expect(short(tables[0].rows)).toEqual([
      ['Аркадия 11', 'Иван Петров', '2027-01-02', '2027-01-06', ''],
      ['Аркадия 11', 'Мария', '2027-01-06', '2027-01-08', '400$'],
      ['Аркадия 12', 'John Smith', '2027-01-29', '2027-02-03', ''],
    ]);
    expect(tables[0].rows[1][2]).toBe('+380 67 111 22 33');
  });

  it('reads colours, and does not take weekend shading for a stay', () => {
    const area: Record<string, string> = { '1:2': '#a', '1:3': '#a', '1:4': '#a', '2:1': '#b', '2:2': '#b' };
    for (const r of [1, 2, 3]) for (const c of [6, 7]) area[`${r}:${c}`] = '#weekend';
    const text = [
      ['Объект', ...days(10)],
      ['Студия', ...line(10, { 1: 'Олег букинг' })],
      ['Лофт', ...line(10, { 0: 'ремонт', 4: 'Аня 4500' })],
      ['Дом', ...line(10, {})],
    ];
    const found = readBoards([grid('Март 2027', text, area)], 'x.xlsx')!;
    expect(short(found.rows)).toEqual([
      ['Лофт', '', '2027-03-01', '2027-03-03', ''],
      ['Лофт', 'Аня', '2027-03-05', '2027-03-06', '4500'],
      ['Студия', 'Олег', '2027-03-02', '2027-03-05', ''],
    ]);
    expect(found.rows[1][6]).toBe('blocked');
    expect(found.rows[3][6]).toBe('Booking.com');
  });

  it('reads days written down the side', () => {
    const text = [
      ['Дата', 'Дом 1', 'Дом 2'],
      ...days(9).map((d) => [`2027-03-0${d}`, Number(d) < 4 ? 'Анна' : '', Number(d) === 4 ? 'Lena' : '']),
    ];
    expect(short(readBoards([grid('Лист1', text)], 'x.xlsx')!.rows)).toEqual([
      ['Дом 1', 'Анна', '2027-03-01', '2027-03-04', ''],
      ['Дом 2', 'Lena', '2027-03-04', '2027-03-05', ''],
    ]);
  });

  it('asks for the check-out when the sheet does not show how long a stay is', () => {
    const text = [
      ['Квартира', ...days(9).map((d) => `0${d}.03`)],
      ['12', ...line(9, { 1: 'Иван' })],
    ];
    expect(short(readBoards([grid('Лист1', text)], 'Март 2027.csv')!.rows)).toEqual([['12', 'Иван', '2027-03-02', '', '']]);
  });

  it('leaves ordinary tables alone', () => {
    const text = [['Объект', 'Гость', 'Заезд'], ...days(9).map((d) => ['Дом', `Гость ${d}`, `2027-03-0${d}`])];
    expect(readBoards([grid('Брони', text)], 'x.xlsx')).toBeNull();
    // Numbered rows without a month are not a calendar.
    expect(
      readBoards(
        [
          grid('Лист', [
            ['№', ...days(12)],
            ['a', ...days(12)],
          ]),
        ],
        'x.xlsx',
      ),
    ).toBeNull();
  });
});
