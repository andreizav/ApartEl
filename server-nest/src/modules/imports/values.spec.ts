import { applyMapping, detect } from './columns';
import { readContents, readHtml, rtfText, tabbed } from './readers';
import { findCurrency, isCancelled, matchName, monthFirst, parseDate, parseMoney, parseSource } from './values';

describe('dates', () => {
  it.each([
    ['01.05.2027', '2027-05-01'],
    ['1.5.27', '2027-05-01'],
    ['2027-05-01', '2027-05-01'],
    ['2027-05-01T14:00:00', '2027-05-01'],
    ['1 мая 2027 г.', '2027-05-01'],
    ['12 травня 2027', '2027-05-12'],
    ['May 3, 2027', '2027-05-03'],
    ['Mon, 3 May 2027'.slice(5), '2027-05-03'],
    ['31/12/2027', '2027-12-31'],
    ['46508', '2027-05-01'],
    ['01.05', '2030-05-01'],
    ['31.02.2027', null],
    ['скоро', null],
    ['', null],
  ])('%s', (raw, want) => expect(parseDate(raw, { year: 2030 })).toBe(want));

  it('tells American order from the whole column', () => {
    expect(monthFirst(['5/3/2027', '6/13/2027'])).toBe(true);
    expect(monthFirst(['13/6/2027', '5/3/2027'], true)).toBe(false);
    expect(parseDate('5/3/2027', { usa: true })).toBe('2027-05-03');
    expect(parseDate('5/3/2027')).toBe('2027-03-05');
  });
});

describe('money', () => {
  it.each([
    ['1 500,50 грн', 1500.5, 'UAH'],
    ['$1,234.50', 1234.5, 'USD'],
    ['1.234,50 €', 1234.5, 'EUR'],
    ['12,500', 12500, null],
    ['12,5', 12.5, null],
    ['1\u00a0000 ₪', 1000, 'ILS'],
    ['-300', -300, null],
    ['(300)', -300, null],
    ['UAH 8000', 8000, 'UAH'],
    ['1.250.000', 1250000, null],
  ])('%s', (raw, amount, currency) => expect(parseMoney(raw)).toEqual({ amount, currency }));
  it('knows what is not money', () => {
    expect(parseMoney('нет')).toBeNull();
    expect(findCurrency('Сумма, грн.')).toBe('UAH');
  });
});

describe('names', () => {
  const units = [{ name: 'Аркадия 1' }, { name: 'Аркадия 12' }, { name: 'Sea View' }, { name: 'Студия' }];
  it.each([
    ['кв. Аркадия 12', 'Аркадия 12'],
    ['аркадия №1', 'Аркадия 1'],
    ['Аркадия', undefined],
    ['Аркадия 2', undefined],
    ['SEA VIEW apartment', 'Sea View'],
    ['Студия', 'Студия'],
    ['', undefined],
  ])('%s', (raw, want) => expect(matchName(raw, units)?.name).toBe(want));
  it('recognises sources and cancellations', () => {
    expect(['Эйрбнб', 'Airbnb', 'Букинг', 'ремонт', 'по телефону', 'сосед'].map(parseSource)).toEqual([
      'airbnb',
      'airbnb',
      'booking',
      'blocked',
      'direct',
      'other',
    ]);
    expect(['Отменено', 'cancelled_by_guest', 'ok', 'No-show'].map(isCancelled)).toEqual([true, true, false, true]);
  });
});

describe('tables', () => {
  it('finds the title row and the kind of records', () => {
    const rows = [
      ['Отчёт за май', '', ''],
      ['Дата', 'Приход', 'Расход', 'Комментарий'],
      ['01.05', '100', '', ''],
    ];
    const m = detect(rows)!;
    expect(m).toMatchObject({ entity: 'transactions', headerRow: 1, columns: { date: 0, income: 1, expense: 2, description: 3 } });
    expect(applyMapping(rows, m)).toEqual([{ date: '01.05', income: '100', expense: '', description: '' }]);
    expect(
      detect([
        ['a', 'b'],
        ['1', '2'],
      ]),
    ).toBeNull();
  });
  it('takes tables and text out of a Word page', () => {
    const c = readHtml(
      '<p>Цены &amp; условия</p><table><tr><th>Объект</th><th>Цена</th></tr><tr><td>Аркадия&nbsp;1</td><td>1500</td></tr></table>',
    );
    expect(c.tables[0].rows).toEqual([
      ['Объект', 'Цена'],
      ['Аркадия 1', '1500'],
    ]);
    expect(c.text).toBe('Цены & условия');
  });
  it('reads an old Windows-1251 CSV', async () => {
    const bytes = Buffer.from([0xc4, 0xe0, 0xf2, 0xe0, 0x3b, 0xd1, 0xf3, 0xec, 0xec, 0xe0, 0x0a, 0x30, 0x31, 0x2e, 0x30, 0x35, 0x3b, 0x35]);
    expect((await readContents('x.csv', bytes)).tables[0].rows).toEqual([
      ['Дата', 'Сумма'],
      ['01.05', '5'],
    ]);
  });
  it('reads RTF from Word, from a Mac and with old code pages', () => {
    const rtf = (body: string) => rtfText(Buffer.from(`{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}{\\*\\generator X;}${body}}`, 'latin1'));
    expect(rtf("\\f0\\u1040?\\u1073? 12\\par \\'c4\\'e0")).toBe('Аб 12\nДа');
    expect(rtf('\\uc0\\u1040 \\u1073  12\\\nB')).toBe('Аб 12\nB');
    expect(rtf("\\u1040\\'c0\\u1073\\'e1 ok")).toBe('Аб ok');
  });
  it('turns tabbed lines of an old Word file into a table once', () => {
    const c = tabbed('Журнал\nДата\tСумма\n01.05\t5\n02.05\t6');
    expect(c.tables[0].rows).toHaveLength(3);
    expect(c.text).toBe('Журнал');
  });
});
