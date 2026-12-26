import { ChannelsService } from '../src/modules/channels/channels.service';
import { parseCalendar } from '../src/modules/channels/ical';
import { addDays, toDay } from '../src/shared/dates';
import { PrismaService } from '../src/shared/prisma.service';
import { World } from './harness';

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
const today = toDay(new Date());
const ical = (events: { uid: string; start: string; end: string; summary?: string }[]) =>
  [
    'BEGIN:VCALENDAR',
    ...events.flatMap((e) => [
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTART;VALUE=DATE:${e.start.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${e.end.replace(/-/g, '')}`,
      `SUMMARY:${e.summary ?? 'Reserved'}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n');

describe('stays, money and channels', () => {
  const w = new World();
  beforeAll(() => w.start());
  afterAll(() => w.stop());

  it('refuses overlapping dates, also when two people save at once', async () => {
    const o = await w.owner();
    const unitId = await w.unit(o);
    const save = (startDate: string, endDate: string) => o.post('/bookings', { unitId, startDate, endDate, guestName: 'Г' });
    const both = await Promise.all([save('2027-05-01', '2027-05-05'), save('2027-05-03', '2027-05-07')]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const free = (await o.get('/bookings').expect(200)).body[0];
    await save(free.endDate, addDays(free.endDate, 2)).expect(201);
    await save('2027-05-20', '2027-05-20').expect(400);
  });

  it('keeps cleaning and income in step with the stay', async () => {
    const o = await w.owner();
    const unitId = await w.unit(o);
    const start = addDays(today, 3);
    const b = (
      await o
        .post('/bookings', {
          unitId,
          startDate: start,
          endDate: addDays(start, 2),
          guestName: 'Анна',
          guestPhone: '+380 50 111-22-33',
          price: 200,
          commission: 30,
          source: 'airbnb',
        })
        .expect(201)
    ).body;
    const month = `/finance?from=${start}&to=${addDays(start, 1)}`;
    expect((await o.get(month).expect(200)).body.map((t: { amount: number }) => t.amount).sort()).toEqual([200, 30].sort());
    expect((await o.get('/tasks').expect(200)).body).toHaveLength(1);
    const sum = (await o.get(`/finance/summary?from=${start}&to=${addDays(start, 1)}`).expect(200)).body;
    expect(sum).toMatchObject({ income: 200, expense: 30, profit: 170, nightsSold: 2, occupancy: 100, adr: 100 });

    await o.patch(`/bookings/${b.id}`, { price: 250 }).expect(200);
    const tx = (await o.get(month).expect(200)).body.find((t: { type: string }) => t.type === 'income');
    expect(tx.amount).toBe(250);
    await o.patch(`/finance/${tx.id}`, { amount: 1 }).expect(409);

    // The same phone in another spelling is the same guest.
    await o
      .post('/bookings', {
        unitId,
        startDate: addDays(start, 10),
        endDate: addDays(start, 12),
        guestName: 'Анна К.',
        guestPhone: '0501112233',
      })
      .expect(201);
    expect((await o.get('/clients').expect(200)).body).toHaveLength(1);

    await o.patch(`/bookings/${b.id}`, { status: 'cancelled' }).expect(200);
    expect((await o.get(month).expect(200)).body).toHaveLength(0);
    expect((await o.get('/tasks').expect(200)).body).toHaveLength(1);
  });

  it('turns paid work into an expense and takes it back', async () => {
    const o = await w.owner();
    const task = (await o.post('/tasks', { title: 'Кран', type: 'maintenance', cost: 40 }).expect(201)).body;
    await o.patch(`/tasks/${task.id}`, { status: 'resolved' }).expect(200);
    expect((await o.get(`/finance?from=${today}&to=${addDays(today, 1)}`)).body).toHaveLength(1);
    await o.patch(`/tasks/${task.id}`, { status: 'open' }).expect(200);
    expect((await o.get(`/finance?from=${today}&to=${addDays(today, 1)}`)).body).toHaveLength(0);
  });

  it('counts supplies and never goes below zero', async () => {
    const o = await w.owner();
    const item = (await o.post('/inventory', { name: 'Мыло', category: 'Ванная', quantity: 5, minQuantity: 3 }).expect(201)).body;
    await o.post(`/inventory/${item.id}/move`, { reason: 'use', amount: 6 }).expect(400);
    await o.post(`/inventory/${item.id}/move`, { reason: 'use', amount: 2 }).expect(201);
    expect((await o.get('/notifications').expect(200)).body[0].kind).toBe('inventory');
    await o.post(`/inventory/${item.id}/move`, { reason: 'purchase', amount: 10, price: 1.5 }).expect(201);
    expect((await o.get('/inventory').expect(200)).body[0].quantity).toBe(13);
    expect((await o.get(`/finance?from=${today}&to=${addDays(today, 1)}`)).body[0].amount).toBe(15);
  });

  it('gives every cleaning the checklist and the pay of the cleaner', async () => {
    const o = await w.owner();
    const cleaner = (await o.post('/team', { name: 'Ira', payRate: 350 }).expect(201)).body.id as string;
    const unitId = await w.unit(o, 'Loft', { assignedCleanerId: cleaner });
    await o.patch('/workspace', { cleaningChecklist: 'Linen\n\n Dishes ' }).expect(200);
    await o.post('/bookings', { unitId, startDate: addDays(today, 1), endDate: addDays(today, 3) }).expect(201);
    expect((await o.get('/tasks').expect(200)).body[0]).toMatchObject({
      assigneeId: cleaner,
      cost: 350,
      checklist: [
        { text: 'Linen', done: false },
        { text: 'Dishes', done: false },
      ],
    });
  });

  it('follows a channel calendar', async () => {
    const o = await w.owner();
    const unitId = await w.unit(o);
    const channels = w.app.get(ChannelsService);
    const prisma = w.app.get(PrismaService);
    const tenantId = (await o.get('/bootstrap').expect(200)).body.workspace.id;
    const d = (n: number) => addDays(today, n);
    let feed = await prisma.icalConnection.create({
      data: { id: `f-${Date.now()}`, unitId, importUrl: 'https://www.airbnb.com/calendar/ical/1.ics', channel: 'airbnb' },
    });
    const apply = async (events: Parameters<typeof ical>[0]) => {
      feed = await prisma.icalConnection.findUniqueOrThrow({ where: { id: feed.id } });
      return channels.apply(tenantId, feed, parseCalendar(ical(events))!);
    };
    const stays = async () => (await o.get('/bookings').expect(200)).body.filter((b: { status: string }) => b.status !== 'cancelled');

    const three = [
      { uid: 'a', start: d(5), end: d(8) },
      { uid: 'b', start: d(10), end: d(12) },
      { uid: 'c', start: d(20), end: d(22), summary: 'Airbnb (Not available)' },
    ];
    expect(await apply(three)).toMatchObject({ added: 3, moved: 0, cancelled: 0 });
    expect(await apply(three)).toMatchObject({ added: 0, moved: 0, cancelled: 0 });
    expect((await stays()).map((b: { source: string }) => b.source)).toEqual(['airbnb', 'airbnb', 'blocked']);
    await o.del(`/bookings/${(await stays())[0].id}`).expect(409);

    expect(await apply([{ ...three[0], end: d(9) }, three[2]])).toMatchObject({ added: 0, moved: 1, cancelled: 1 });
    await apply([{ ...three[0], end: d(9) }, three[1], three[2]]);
    expect(await stays()).toHaveLength(3);

    // An empty answer is treated as a failure the first time.
    expect((await apply([])).error).toBeTruthy();
    expect(await stays()).toHaveLength(3);
    expect(await apply([])).toMatchObject({ cancelled: 3, error: null });

    // A stay typed in by hand before the calendar was connected is recognised, not repeated.
    await o.post('/bookings', { unitId, startDate: d(40), endDate: d(43), guestName: 'Анна', source: 'airbnb' }).expect(201);
    expect(await apply([{ uid: 'k', start: d(40), end: d(43) }])).toMatchObject({ added: 0 });
    expect(await apply([{ uid: 'k', start: d(41), end: d(43) }])).toMatchObject({ added: 0, moved: 1 });
    expect((await stays()).at(-1)).toMatchObject({ guestName: 'Анна', startDate: d(41) });

    // A stay made here and a different one on the channel: both stay visible, with a warning.
    await o.post('/bookings', { unitId, startDate: d(30), endDate: d(33), guestName: 'Прямой' }).expect(201);
    await apply([{ uid: 'z', start: d(31), end: d(34) }]);
    expect((await o.get('/notifications').expect(200)).body.some((n: { kind: string }) => n.kind === 'conflict')).toBe(true);
  });

  it('publishes a calendar without personal data', async () => {
    const o = await w.owner();
    const unitId = await w.unit(o);
    await o
      .post('/bookings', {
        unitId,
        startDate: addDays(today, 1),
        endDate: addDays(today, 3),
        guestName: 'Секретный Гость',
        guestPhone: '+380501112233',
      })
      .expect(201);
    const list = (await o.get('/channels').expect(200)).body;
    const path = new URL(list.units[0].exportUrl).pathname.replace(/^\/api/, '');
    const text = (await w.session('').get(path).expect(200)).text;
    expect(text).toContain('BEGIN:VEVENT');
    expect(text).not.toMatch(/Секретный|380/);
    await w.session('').get('/ical/wrong.ics').expect(404);
    await o.post('/channels/feeds', { unitId, url: 'https://127.0.0.1/x.ics' }).expect(400);
    await o.post('/channels/feeds', { unitId, url: 'http://example.com/x.ics' }).expect(400);
  });
});
