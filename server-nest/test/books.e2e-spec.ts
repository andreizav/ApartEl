import * as XLSX from 'xlsx';
import { PrismaService } from '../src/shared/prisma.service';
import { FilesService } from '../src/shared/files.service';
import { ImportsService } from '../src/modules/imports/imports.service';
import { Session, World, until } from './harness';

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
const book = (sheets: Record<string, unknown[][]>) => {
  const b = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(b, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};
const HEAD = ['Дата', 'Статья 1', 'Статья 2', 'Объект 1', 'Объект 2', 'Описание', 'Приход', 'Расход', 'Валюта', 'Курс', 'Подотчетное лицо'];

// Every name and figure here is made up.
describe('management books', () => {
  const w = new World();
  beforeAll(() => w.start());
  afterAll(() => w.stop());

  const load = async (o: Session, name: string, sheets: Record<string, unknown[][]>) => {
    const id = (await o.post('/imports').attach('files', book(sheets), name).expect(201)).body[0].id as string;
    return until(async () => {
      const j = (await o.get(`/imports/${id}`).expect(200)).body;
      if (j.status === 'failed') throw new Error(j.error);
      return j.status === 'review' && j;
    });
  };
  const save = async (o: Session, id: string) => (await o.post(`/imports/${id}/commit`, {}).expect(201)).body.summary;
  const main = {
    Журнал: [
      HEAD,
      ['05.02.2024', 'Уборка', 'Марина', 'Sunny House', 'Blue', '', '', 400, 'UAH', 40, 'Оля'],
      ['06.02.2024', 'Интернет', '', 'Sunny House', 'Green', 'Провайдер', '', 800, 'UAH', 40, 'Оля'],
      ['07.02.2024', 'Хозрасходы', 'Инвентарь', 'Sunny House', 'Green', 'Швабра и ведро', '', 200, 'UAH', 40, 'Оля'],
      ['08.02.2024', 'Поступление от клиентов', '', 'Sunny House', 'Blue', 'Залог', 4000, '', 'UAH', 40, 'Оля'],
      ['09.02.2024', 'Поступление от клиентов', '', 'Sunny House', 'Blue', 'Возврат залога', '', 1200, 'UAH', 40, 'Оля'],
    ],
  };

  it('builds the report, the cleanings and the plan from a journal, and undoes everything', async () => {
    const o = await w.owner();
    w.model.calls = [];
    const j = await load(o, 'Costs 2024.xlsx', main);
    expect(w.model.calls).toHaveLength(0);
    const done = await save(o, j.id);
    expect(done.created).toMatchObject({ units: 2, transactions: 5 });

    expect((await o.get('/finance/years').expect(200)).body).toContain(2024);
    const report = async (costs = 'all') => (await o.get(`/finance/report?year=2024&currency=USD&costs=${costs}`).expect(200)).body;
    const feb = (r: { sections: { type: string; lines: { category: string; months: { fact: number; plan: number | null }[] }[] }[] }) =>
      Object.fromEntries(r.sections.flatMap((s) => s.lines.map((l) => [`${s.type} ${l.category}`, l.months[1]])));
    // Each amount uses the rate of its own row; the returned deposit lowers the income.
    expect(feb(await report())).toMatchObject({
      'income Поступление от клиентов': { fact: 70 },
      'expense Уборка': { fact: 10 },
      'expense Интернет': { fact: 20 },
      'expense Хозрасходы': { fact: 5 },
    });
    await o.put('/finance/plan', { month: '2024-02-01', type: 'expense', category: 'Интернет', plan: 15, currency: 'USD' }).expect(200);
    expect(feb(await report())['expense Интернет']).toMatchObject({ fact: 20, plan: 15 });
    await o.put('/finance/plan', { month: '2024-02-01', type: 'expense', category: 'Интернет', plan: null, currency: 'USD' }).expect(200);
    await o.get('/finance/report/export?year=2024&currency=USD').expect(200);

    const works = (await o.get('/finance/works?from=2024-02-01&to=2024-02-29').expect(200)).body;
    expect(works).toMatchObject({ count: 1, total: 400, people: [{ name: 'Марина', units: [{ name: 'Blue', total: 400 }] }] });

    await o.post(`/imports/${j.id}/undo`).expect(201);
    const boot = (await o.get('/bootstrap').expect(200)).body;
    expect(boot.groups.flatMap((g: { units: unknown[] }) => g.units)).toEqual([]);
    expect(boot.team).toHaveLength(1);
    expect((await o.get('/finance/categories')).body).toEqual([]);
  });

  it('counts a payment written in two journals once, and gives it the cash box', async () => {
    const o = await w.owner();
    await save(o, (await load(o, 'Costs 2024.xlsx', main)).id);
    const j = await load(o, 'Costs 2024_Vera.xlsx', {
      Февраль: [
        ['Остаток на начало', 1000],
        ['Остаток на конец', 700],
        HEAD,
        ['07.02.2024', 'Инвентарь', '', 'Sunny House', 'Green', 'швабра, ведро', '', 200, 'UAH', '', 'Вера'],
        ['10.02.2024', 'Ремонт', '', 'Sunny House', 'Blue', 'Замок', '', 100, 'UAH', '', 'Вера'],
      ],
    });
    expect(j.rows.filter((r: { entity: string; state: string }) => r.entity === 'transactions' && r.state === 'update')).toHaveLength(1);
    const cash = async () => (await o.get('/finance/cash').expect(200)).body;
    await save(o, j.id);
    expect(await cash()).toMatchObject([{ account: 'Vera', currency: 'UAH', balance: 700, count: 3 }]);
    // Money put into the box is not a profit.
    const s = (await o.get('/finance/summary?from=2024-02-01&to=2024-02-29&currency=UAH').expect(200)).body;
    expect(s.internal.income).toBe(1000);
    expect((await o.get('/finance?from=2024-02-01&to=2024-02-29')).body).toHaveLength(7);
    await o.post(`/imports/${j.id}/undo`).expect(201);
    expect(await cash()).toEqual([]);
    expect((await o.get('/finance?from=2024-02-01&to=2024-02-29')).body).toHaveLength(5);
  });

  it('lets a person join another name to a known property and choose the currency', async () => {
    const o = await w.owner();
    const unit = await w.unit(o, 'Лазурь');
    const j = await load(o, 'Cleaning 2024.xlsx', {
      Лист1: [
        ['Названия строк', '02.01.2024', '03.01.2024', '14.01.2024', 'Общий итог'],
        ['Марина', 150, 100, 120, 370],
        ['Blue', 150, 100, 120, 370],
        ['Общий итог', 150, 100, 120, 370],
      ],
    });
    await o.post(`/imports/${j.id}/rename`, { kind: 'units', from: 'Blue', to: 'Лазурь' }).expect(201);
    await o.post(`/imports/${j.id}/currency`, { currency: 'EUR' }).expect(201);
    expect((await save(o, j.id)).created.transactions).toBe(3);
    const list = (await o.get('/finance?from=2024-01-01&to=2024-01-31')).body as { unitId: string; currency: string }[];
    expect(list.map((t) => [t.unitId, t.currency])).toEqual(Array(3).fill([unit, 'EUR']));
  });

  it('compares a ready report with the journal and keeps a plan', async () => {
    const o = await w.owner();
    await save(o, (await load(o, 'Costs 2024.xlsx', main)).id);
    const j = await load(o, 'P&L 2024.xlsx', {
      Отчёт: [
        ['', 'Январь', '', 'Февраль', '', 'Март', ''],
        ['', 'План', 'Факт', 'План', 'Факт', 'План', 'Факт'],
        ['Costs House', '', '', '', '', '', ''],
        ['Уборка', '', '', '', 10, '', ''],
        ['Интернет', '', '', 18, 20, '', 30],
      ],
    });
    const plans = j.rows.filter((r: { entity: string }) => r.entity === 'plans');
    expect(plans.map((r: { state: string; data: { fact: number; currency: string } }) => [r.state, r.data.fact, r.data.currency])).toEqual([
      ['duplicate', 10, 'USD'],
      ['new', 20, 'USD'],
      ['new', 30, 'USD'],
    ]);
    expect(j.notes[0]).toMatchObject({ tone: 'warn', en: expect.stringContaining('2 of 3 amounts match') });
    await save(o, j.id);
    const { sections } = (await o.get('/finance/report?year=2024&currency=USD').expect(200)).body;
    const net = sections
      .flatMap((s: { lines: { category: string }[] }) => s.lines)
      .find((l: { category: string }) => l.category === 'Интернет');
    // February comes from the journal, March only from the report.
    expect(net.months.slice(1, 3)).toEqual([
      { plan: 18, fact: 20, file: false },
      { plan: null, fact: 30, file: true },
    ]);
  });

  it('does not let a second server overwrite an upload that is already saved', async () => {
    const o = await w.owner();
    const j = await load(o, 'Costs 2024.xlsx', main);
    await save(o, j.id);
    const db = w.app.get(PrismaService).importJob;
    const files = w.app.get(FilesService);
    const read = files.read.bind(files);
    const { summary } = await db.findUniqueOrThrow({ where: { id: j.id } });
    await db.update({ where: { id: j.id }, data: { status: 'reading' } });
    // The other server finishes while this one is still opening the file.
    const spy = jest.spyOn(files, 'read').mockImplementationOnce(async (...args) => {
      await db.update({ where: { id: j.id }, data: { status: 'done' } });
      return read(...args);
    });
    const imports = w.app.get(ImportsService);
    await imports['process'](j.id);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    expect(await db.findUniqueOrThrow({ where: { id: j.id } })).toMatchObject({ status: 'done', summary });
    await o.post(`/imports/${j.id}/undo`).expect(201);
  });

  it('keeps reports of one workspace from another and from cleaners', async () => {
    const [a, b] = [await w.owner(), await w.owner()];
    await save(a, (await load(a, 'Costs 2024.xlsx', main)).id);
    expect((await b.get('/finance/report?year=2024&currency=USD').expect(200)).body.sections).toEqual([]);
    expect((await b.get('/finance/works?from=2024-02-01&to=2024-02-29').expect(200)).body.people).toEqual([]);
    const cleaner = (await a.post('/team', { name: 'Ира', role: 'Уборка' }).expect(201)).body.id;
    const url = (await a.post(`/team/${cleaner}/invite`).expect(201)).body.url as string;
    const token = (
      await b.post(`/auth/invite/${url.split('/').pop()}`, { email: `r${Date.now()}@example.com`, password: 'password-2' }).expect(201)
    ).body.token;
    const s = w.session(token);
    for (const p of [
      '/finance/report?year=2024&currency=USD',
      '/finance/works?from=2024-02-01&to=2024-02-29',
      '/finance/cash',
      '/finance/years',
    ])
      await s.get(p).expect(403);
  });
});
