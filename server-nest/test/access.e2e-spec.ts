import request from 'supertest';
import { World } from './harness';

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument */
describe('access and isolation', () => {
  const w = new World();
  beforeAll(() => w.start());
  afterAll(() => w.stop());

  it('refuses requests without a sign-in, but answers the health check', async () => {
    const http = request(w.app.getHttpServer());
    for (const p of ['/api/units', '/api/bookings', '/api/bootstrap', '/api/ai/providers', '/api/finance?from=2027-01-01&to=2027-01-31'])
      await http.get(p).expect(401);
    await http.get('/api/health').expect(200, { status: 'ok', database: 'ok' });
    await http.get('/api/units').set('authorization', 'Bearer nonsense').expect(401);
  });

  it('signs in with any letter case and refuses a wrong password', async () => {
    const o = await w.owner();
    const http = request(w.app.getHttpServer());
    await http.post('/api/auth/login').send({ email: o.email.toUpperCase(), password: 'password-1' }).expect(201);
    const bad = await http.post('/api/auth/login').set('x-lang', 'en').send({ email: o.email, password: 'nope' }).expect(401);
    expect(bad.body.message).toBe('Wrong email or password');
    await http.post('/api/auth/register').send({ orgName: 'X', email: o.email, password: 'password-1' }).expect(409);
  });

  it('keeps workspaces apart', async () => {
    const [a, b] = [await w.owner(), await w.owner()];
    const unit = await w.unit(a);
    const booking = (
      await a.post('/bookings', { unitId: unit, startDate: '2027-03-01', endDate: '2027-03-03', guestPhone: '+380501112233' }).expect(201)
    ).body.id;
    const task = (await a.post('/tasks', { title: 'T' }).expect(201)).body.id;
    const client = (await a.get('/clients').expect(200)).body[0].id;
    expect((await b.get('/units').expect(200)).body).toEqual([]);
    await b.patch(`/units/${unit}`, { name: 'stolen' }).expect(404);
    await b.del(`/units/${unit}`).expect(404);
    await b.patch(`/bookings/${booking}`, { price: 1 }).expect(404);
    await b.del(`/bookings/${booking}`).expect(404);
    await b.patch(`/tasks/${task}`, { title: 'x' }).expect(404);
    await b.get(`/clients/${client}`).expect(404);
    await b.get(`/inbox/guest/${client}`).expect(404);
    await b.post('/bookings', { unitId: unit, startDate: '2027-04-01', endDate: '2027-04-03' }).expect(404);
    await b.post('/finance', { date: '2027-01-01', type: 'expense', amount: 5, unitId: unit }).expect(400);
    await b.post('/tasks', { title: 'x', unitId: unit }).expect(400);
  });

  it('gives a cleaner only their own work', async () => {
    const o = await w.owner();
    const unit = await w.unit(o, 'Аркадия 1', { accessCodes: '1234#' });
    const other = await w.unit(o, 'Аркадия 2', { accessCodes: '9999#' });
    const cleaner = (await o.post('/team', { name: 'Ира', role: 'Уборка' }).expect(201)).body.id;
    const invite = (await o.post(`/team/${cleaner}/invite`).expect(201)).body.url as string;
    const token = invite.split('/').pop();
    const http = request(w.app.getHttpServer());
    expect((await http.get(`/api/auth/invite/${token}`).expect(200)).body.name).toBe('Ира');
    const email = `c${Date.now()}@example.com`;
    const s = w.session((await http.post(`/api/auth/invite/${token}`).send({ email, password: 'password-2' }).expect(201)).body.token);
    await http.post(`/api/auth/invite/${token}`).send({ email, password: 'password-3' }).expect(400);

    const mine = (await o.post('/tasks', { title: 'Моя', unitId: unit, assigneeId: cleaner }).expect(201)).body.id;
    const foreign = (await o.post('/tasks', { title: 'Чужая', unitId: other }).expect(201)).body.id;
    expect((await s.get('/tasks').expect(200)).body.map((t: { title: string }) => t.title)).toEqual(['Моя']);
    await s.patch(`/tasks/${foreign}`, { status: 'resolved' }).expect(403);
    await s.patch(`/tasks/${mine}`, { status: 'in_progress', title: 'другое' }).expect(200);
    expect((await o.get('/tasks').expect(200)).body.find((t: { id: string }) => t.id === mine).title).toBe('Моя');
    for (const p of [
      '/finance?from=2027-01-01&to=2027-01-31',
      '/clients',
      '/bookings',
      '/units',
      '/ai/providers',
      '/integrations',
      '/imports',
      '/team',
    ])
      expect([p, (await s.get(p)).status]).toEqual([p, 403]);
    await s.patch('/workspace', { name: 'hack' }).expect(403);

    const boot = (await s.get('/bootstrap').expect(200)).body;
    const text = JSON.stringify(boot);
    expect(text).toContain('1234#');
    expect(text).not.toContain('9999#');
    await s.patch(`/tasks/${mine}`, { status: 'resolved' }).expect(200);
    expect(JSON.stringify((await s.get('/bootstrap').expect(200)).body)).not.toContain('1234#');

    await o.patch(`/team/${cleaner}`, { status: 'Inactive' }).expect(200);
    await s.get('/tasks').expect(401);
  });

  it('never returns stored keys', async () => {
    const o = await w.owner();
    w.model.brain = () => ({ text: 'ok' });
    const made = (
      await o
        .post('/ai/providers', { kind: 'custom', name: 'Мой', baseUrl: process.env.LOCAL_AI_URL, apiKey: 'sk-very-secret' })
        .expect(201)
    ).body;
    expect(made.ok).toBe(true);
    const list = await o.get('/ai/providers').expect(200);
    expect(JSON.stringify(list.body)).not.toContain('sk-very-secret');
    expect(list.body.providers.map((p: { kind: string }) => p.kind)).toEqual(['local', 'custom']);
    expect(list.body.providers[1].hasKey).toBe(true);
  });

  it('erases records only with the password', async () => {
    const o = await w.owner();
    await w.unit(o);
    await o.post('/workspace/erase', { password: 'wrong' }).expect(400);
    await o.post('/workspace/erase', { password: 'password-1' }).expect(200);
    expect((await o.get('/units').expect(200)).body).toEqual([]);
    await o.post('/workspace/erase', { password: 'password-1', account: true }).expect(200);
    await o.get('/units').expect(401);
  });
});
