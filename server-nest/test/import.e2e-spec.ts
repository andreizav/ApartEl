import * as XLSX from 'xlsx';
import { PrismaService } from '../src/shared/prisma.service';
import { Session, World, until } from './harness';

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
const book = (sheets: Record<string, unknown[][]>) => {
  const b = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(b, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};

describe('documents', () => {
  const w = new World();
  beforeAll(() => w.start());
  afterAll(() => w.stop());

  const load = async (o: Session, name: string, data: Buffer, want = 'review') => {
    const res = await o.post('/imports').attach('files', data, name).expect(201);
    const id = res.body[0].id as string;
    return until(async () => {
      const j = (await o.get(`/imports/${id}`).expect(200)).body;
      if (j.status === 'failed' && want !== 'failed') throw new Error(j.error);
      return j.status === want && j;
    });
  };

  it('fills the workspace from an Excel file without a model, and undoes it', async () => {
    const o = await w.owner();
    w.model.calls = [];
    const file = book({
      Брони: [
        ['Журнал бронирований 2026'],
        ['Квартира', 'Гость', 'Телефон', 'Заезд', 'Выезд', 'Сумма, грн', 'Источник'],
        ['Аркадия 12', 'Иван Петров', '+380501112233', '01.05.2027', '05.05.2027', '8 000,50', 'Airbnb'],
        ['Аркадия 12', 'Олег', '', '04.05.2027', '07.05.2027', 5000, 'прямая'],
        ['Аркадия 1', 'Мария', '', new Date(Date.UTC(2027, 4, 1)), new Date(Date.UTC(2027, 4, 3)), 3000, 'Booking'],
        ['', 'Итого', '', '', '', 16000.5, ''],
        ['Аркадия 1', 'Без даты', '', 'скоро', '', 100, ''],
      ],
      Расходы: [
        ['Дата', 'Категория', 'Расход', 'Комментарий'],
        ['02.05.2027', 'Уборка', 400, 'Ира'],
        ['03.05.2027', 'Интернет', 250, ''],
      ],
      Склад: [
        ['Наименование', 'Кол-во', 'Минимум'],
        ['Полотенца', 24, 6],
      ],
    });
    const j = await load(o, 'журнал.xlsx', file);
    expect(w.model.calls).toHaveLength(0);
    expect(j.fileName).toBe('журнал.xlsx');
    const stays = j.rows.filter((r: { entity: string }) => r.entity === 'bookings');
    expect(stays.map((r: { state: string }) => r.state)).toEqual(['new', 'duplicate', 'new', 'error']);
    expect(stays[0].data).toMatchObject({
      unit: 'Аркадия 12',
      startDate: '2027-05-01',
      endDate: '2027-05-05',
      price: 8000.5,
      currency: 'UAH',
      source: 'airbnb',
    });
    expect(stays[2].data).toMatchObject({ unit: 'Аркадия 1', startDate: '2027-05-01', endDate: '2027-05-03' });

    // The person repairs a row right in the review.
    const fixed = (
      await o
        .patch(`/imports/${j.id}`, { rows: [{ id: stays[3].id, data: { startDate: '2027-06-01', endDate: '2027-06-02' } }] })
        .expect(200)
    ).body;
    expect(fixed.rows.find((r: { id: string }) => r.id === stays[3].id)).toMatchObject({ state: 'new', include: true });

    const done = (await o.post(`/imports/${j.id}/commit`, { bookingIncome: true }).expect(201)).body;
    expect(done.summary.created).toEqual({ units: 2, bookings: 3, transactions: 2, inventory: 1 });
    await o.post(`/imports/${j.id}/commit`, {}).expect(400);
    expect((await o.get('/bookings')).body).toHaveLength(3);
    expect((await o.get('/finance?from=2027-05-01&to=2027-05-31')).body).toHaveLength(4);

    // The same file again brings nothing new.
    const again = await load(o, 'журнал.xlsx', file);
    expect(again.rows.filter((r: { include: boolean }) => r.include)).toHaveLength(0);

    await o.post(`/imports/${j.id}/undo`).expect(201);
    for (const p of ['/bookings', '/units', '/inventory', '/clients', '/finance?from=2027-01-01&to=2027-12-31'])
      expect((await o.get(p)).body).toEqual([]);
  });

  it('understands an Airbnb export with American dates', async () => {
    const o = await w.owner();
    const csv =
      'Confirmation code,Status,Guest name,Contact,# of adults,Start date,End date,# of nights,Booked,Listing,Earnings\nHM123,Confirmed,Ann Lee,+1 202 555 0100,2,5/3/2027,5/9/2027,6,2027-01-02,Sea View,"$1,234.50"\nHM124,Canceled by guest,Bob,,1,6/13/2027,6/15/2027,2,2027-01-02,Sea View,$0.00\n';
    const j = await load(o, 'reservations.csv', Buffer.from(csv));
    expect(j.rows).toHaveLength(2);
    expect(j.rows[0].data).toMatchObject({
      unit: 'Sea View',
      startDate: '2027-05-03',
      endDate: '2027-05-09',
      price: 1234.5,
      currency: 'USD',
      source: 'airbnb',
      externalRef: 'HM123',
    });
    expect(j.rows[1].data.status).toBe('cancelled');
  });

  it('completes calendar stays with names and prices from a channel report', async () => {
    const o = await w.owner();
    const unitId = await w.unit(o, 'Аркадия 12');
    const prisma = w.app.get(PrismaService);
    const tenantId = (await o.get('/bootstrap').expect(200)).body.workspace.id as string;
    const day = (d: string) => new Date(`${d}T00:00:00Z`);
    // What a calendar gives: dates and a code, no name and no price.
    await prisma.booking.create({
      data: {
        id: `b-${tenantId}`,
        tenantId,
        unitId,
        guestName: 'Airbnb',
        startDate: day('2027-05-03'),
        endDate: day('2027-05-09'),
        status: 'confirmed',
        price: 0,
        source: 'airbnb',
        externalRef: 'HM123',
      },
    });
    const csv =
      'Confirmation code,Status,Guest name,Contact,Start date,End date,Listing,Earnings\nHM123,Confirmed,Ann Lee,+1 202 555 0100,5/3/2027,5/9/2027,Cozy Sea View Studio,"$1,234.50"\nHM123,Confirmed,Ann Lee,+1 202 555 0100,5/3/2027,5/9/2027,Cozy Sea View Studio,"$1,234.50"\n';
    const j = await load(o, 'airbnb.csv', Buffer.from(csv));
    expect(j.rows.map((r: { state: string }) => r.state)).toEqual(['update', 'duplicate']);
    expect(j.rows[0].data.unit).toBe('Аркадия 12');

    await o.post(`/imports/${j.id}/commit`, { bookingIncome: true }).expect(201);
    const stays = (await o.get('/bookings').expect(200)).body;
    expect(stays).toHaveLength(1);
    expect(stays[0]).toMatchObject({ guestName: 'Ann Lee', price: 1234.5, currency: 'USD' });
    expect(stays[0].clientId).toBeTruthy();
    const money = () => o.get('/finance?from=2027-05-01&to=2027-05-31').expect(200);
    expect((await money()).body.map((t: { amount: number }) => t.amount)).toEqual([1234.5]);
    expect((await o.get('/bootstrap').expect(200)).body.groups.flatMap((g: { units: unknown[] }) => g.units)).toHaveLength(1);

    await o.post(`/imports/${j.id}/undo`).expect(201);
    expect((await o.get('/bookings').expect(200)).body[0]).toMatchObject({ guestName: 'Airbnb', price: 0, clientId: null });
    expect((await money()).body).toHaveLength(0);
  });

  it('asks the model only for the layout of an unusual table', async () => {
    const o = await w.owner();
    w.model.calls = [];
    w.model.brain = () => ({
      text: JSON.stringify({
        layout: 'table',
        entity: 'bookings',
        headerRow: 0,
        columns: { guestName: 0, startDate: 1, endDate: 2, price: 3 },
        unit: 'Дача',
        currency: 'EUR',
        year: 2027,
      }),
    });
    const rows = Array.from({ length: 40 }, (_, i) => [
      `Гость ${i}`,
      `${(i % 28) + 1}.${1 + Math.floor(i / 28)}`,
      `${(i % 28) + 2}.${1 + Math.floor(i / 28)}`,
      100 + i,
    ]);
    const j = await load(o, 'дача.xlsx', book({ Лист1: [['кто', 'приехал', 'съехал', 'денег'], ...rows.slice(0, 27)] }));
    expect(w.model.calls).toHaveLength(1);
    expect(j).toMatchObject({ method: 'ai' });
    expect(j.rows).toHaveLength(27);
    expect(j.rows[26].data).toMatchObject({ unit: 'Дача', guestName: 'Гость 26', startDate: '2027-01-27', price: 126, currency: 'EUR' });
  });

  it('reads free text with the model and survives an unusable answer', async () => {
    const o = await w.owner();
    let n = 0;
    w.model.brain = () =>
      n++ === 0
        ? { text: 'не знаю' }
        : { text: '```json\n{"units":[{"name":"Студия у моря","basePrice":"1500 грн","wifiPassword":"sea123"}],"bookings":[]}\n```' };
    const j = await load(o, 'заметки.txt', Buffer.from('Студия у моря, сутки 1500 грн, пароль вайфая sea123'));
    expect(j.rows[0]).toMatchObject({ entity: 'units', data: { name: 'Студия у моря', basePrice: 1500, wifiPassword: 'sea123' } });
  });

  it('explains files that cannot be read', async () => {
    const o = await w.owner();
    const broken = await load(o, 'x.xlsx', Buffer.from('PK\u0003\u0004 broken'), 'failed');
    expect(JSON.parse(broken.error)[0]).toMatch(/файл/i);
    const wrong = await load(o, 'virus.exe', Buffer.from('MZ'), 'failed');
    expect(JSON.parse(wrong.error)[0]).toContain('.exe');
    await o.del(`/imports/${wrong.id}`).expect(200);
  });
});
