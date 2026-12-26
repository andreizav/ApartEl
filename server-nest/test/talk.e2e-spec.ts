import { createHmac } from 'node:crypto';
import request from 'supertest';
import { InboxService } from '../src/modules/inbox/inbox.service';
import { TelegramService } from '../src/modules/inbox/telegram.service';
import { addDays, toDay } from '../src/shared/dates';
import { CryptoService } from '../src/shared/crypto.service';
import { PrismaService } from '../src/shared/prisma.service';
import { Session, World, until } from './harness';

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
const today = toDay(new Date());

describe('messages and assistant', () => {
  const w = new World();
  const sent: { method: string; body: { chat_id?: string | number; text?: string } }[] = [];
  const real = global.fetch;
  beforeAll(async () => {
    await w.start();
    let n = 100;
    // Telegram answers from here; the stand-in model is reached as usual.
    global.fetch = (async (url: string | URL, init?: RequestInit) => {
      const u = url.toString();
      if (!u.startsWith('https://api.telegram.org/')) return real(url, init);
      const method = u.split('/').pop()!;
      sent.push({ method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : {} });
      return new Response(JSON.stringify({ ok: true, result: { message_id: n++, username: 'test_bot' } }));
    }) as typeof fetch;
  });
  afterAll(async () => {
    global.fetch = real;
    await w.stop();
  });

  const connect = async (o: Session) => {
    const tenantId = (await o.get('/bootstrap').expect(200)).body.workspace.id as string;
    const prisma = w.app.get(PrismaService);
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { tgEnabled: true, tgBotName: `bot${tenantId}`, tgBotToken: w.app.get(CryptoService).encrypt('1:x'), tgLinkCode: 'code1' },
    });
    return tenantId;
  };
  let update = 1;
  const guestSays = (t: string, chat: number, id: number, text: string) =>
    w.app.get(TelegramService).handle(t, {
      update_id: update++,
      message: {
        message_id: id,
        date: Date.now() / 1000,
        text,
        chat: { id: chat, type: 'private' },
        from: { id: chat, first_name: `Гость${chat}` },
      },
    });

  it('keeps messages of different guests apart and prepares a draft', async () => {
    const o = await w.owner();
    const t = await connect(o);
    w.model.brain = () => ({
      text: JSON.stringify({ reply: 'Здравствуйте! Заезд с 14:00.', language: 'ru', confident: true, needsHuman: false, task: null }),
    });
    // Telegram numbers messages separately in every chat, so equal ids are normal.
    await guestSays(t, 501, 7, 'Когда заезд?');
    await guestSays(t, 502, 7, 'Есть парковка?');
    await guestSays(t, 502, 7, 'Есть парковка?');
    const threads = (await o.get('/inbox').expect(200)).body.guests;
    expect(threads).toHaveLength(2);
    expect(threads.every((g: { unread: number }) => g.unread === 1)).toBe(true);
    const id = threads.find((g: { name: string }) => g.name === 'Гость501').id;
    const client = await until(async () => {
      const c = (await o.get(`/clients/${id}`)).body;
      return c.aiDraft && c;
    });
    expect(client.aiDraft).toContain('14:00');
    expect(sent.filter((s) => s.body.chat_id === '501')).toHaveLength(0);

    await o.post(`/inbox/guest/${id}`, { text: 'Добрый день <b>' }).expect(201);
    expect(sent.at(-1)).toMatchObject({ method: 'sendMessage', body: { chat_id: '501', text: 'Добрый день <b>' } });
    expect((await o.get(`/clients/${id}`)).body.aiDraft).toBeNull();
  });

  it('answers by itself only when allowed and certain', async () => {
    const o = await w.owner();
    const t = await connect(o);
    await o.patch('/workspace', { replyMode: 'auto' }).expect(200);
    const say = (confident: boolean, needsHuman: boolean) => {
      w.model.brain = () => ({
        text: JSON.stringify({
          reply: `ответ ${needsHuman}`,
          language: 'ru',
          confident,
          needsHuman,
          task: needsHuman ? { type: 'maintenance', title: 'Нет воды', priority: 'urgent' } : null,
        }),
      });
    };
    say(true, false);
    await guestSays(t, 601, 1, 'Есть фен?');
    await until(() => Promise.resolve(sent.find((s) => s.body.chat_id === '601')));
    say(true, true);
    await guestSays(t, 602, 1, 'Нет воды!');
    const task = await until(async () => (await o.get('/tasks')).body[0]);
    expect(task).toMatchObject({ title: 'Нет воды', priority: 'urgent', source: 'ai' });
    await until(async () =>
      (await o.get('/inbox')).body.guests.find((g: { name: string; hasDraft: boolean }) => g.name === 'Гость602' && g.hasDraft),
    );
    expect(sent.find((s) => s.body.chat_id === '602')).toBeUndefined();
  });

  it('lets a worker close a task from Telegram, but not a stranger', async () => {
    const o = await w.owner();
    const t = await connect(o);
    const tg = w.app.get(TelegramService);
    const member = (await o.post('/team', { name: 'Ира', role: 'Уборка' }).expect(201)).body.id;
    const link = (await o.post(`/team/${member}/telegram`).expect(201)).body.url as string;
    await guestSays(t, 701, 1, `/start ${link.split('start=')[1]}`);
    expect((await o.get('/team')).body.find((m: { id: string }) => m.id === member).telegram).toBe(true);
    const task = (await o.post('/tasks', { title: 'Уборка', assigneeId: member }).expect(201)).body.id;
    await until(() => Promise.resolve(sent.find((s) => s.body.chat_id === '701' && s.body.text?.includes('Уборка'))));
    const press = (from: number) =>
      tg.handle(t, { update_id: update++, callback_query: { id: 'q', data: `t:done:${task}`, from: { id: from } } });
    await press(999);
    expect((await o.get('/tasks')).body[0].status).toBe('open');
    await press(701);
    expect((await o.get('/tasks')).body[0].status).toBe('resolved');
    await guestSays(t, 701, 2, 'Закончила, всё хорошо');
    const inbox = (await o.get('/inbox')).body;
    expect(inbox.guests).toHaveLength(0);
    expect(inbox.team.find((m: { id: string }) => m.id === member).unread).toBe(1);
  });

  it('accepts WhatsApp messages only with a valid signature', async () => {
    const o = await w.owner();
    const t = (await o.get('/bootstrap')).body.workspace.id as string;
    const c = w.app.get(CryptoService);
    const phoneId = String(Date.now());
    await w.app.get(PrismaService).tenant.update({
      where: { id: t },
      data: {
        waMode: 'cloud',
        waCloudPhoneId: phoneId,
        waCloudToken: c.encrypt('t'),
        waCloudSecret: c.encrypt('s3cret'),
        waVerifyToken: `v${phoneId}`,
      },
    });
    const body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: phoneId },
                contacts: [{ wa_id: '380671112233', profile: { name: 'Олена' } }],
                messages: [{ id: 'wamid.1', from: '380671112233', timestamp: '1800000000', text: { body: 'Привіт' } }],
              },
            },
          ],
        },
      ],
    });
    const http = request(w.url);
    const hook = (sig: string) =>
      http.post('/api/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', sig).send(body);
    expect((await hook(`sha256=${'0'.repeat(64)}`).expect(200)).body.ok).toBe(false);
    expect((await o.get('/clients')).body).toHaveLength(0);
    expect((await hook(`sha256=${createHmac('sha256', 's3cret').update(body).digest('hex')}`).expect(200)).body.ok).toBe(true);
    expect((await o.get('/clients')).body[0]).toMatchObject({ name: 'Олена', phoneNumber: '+380671112233', platform: 'whatsapp' });
    expect((await http.get(`/api/webhooks/whatsapp?hub.verify_token=v${phoneId}&hub.challenge=42`).expect(200)).text).toBe('42');
    await http.get('/api/webhooks/whatsapp?hub.verify_token=no&hub.challenge=42').expect(403);
  });

  it('gives entry codes to the model only around the stay', async () => {
    const o = await w.owner();
    const t = (await o.get('/bootstrap')).body.workspace.id as string;
    const unitId = await w.unit(o, 'Аркадия 1', { accessCodes: 'CODE77', wifiSsid: 'net' });
    const inbox = w.app.get(InboxService);
    w.model.brain = () => ({ text: JSON.stringify({ reply: 'ок', language: 'ru', confident: true, needsHuman: false, task: null }) });
    const ask = async (phone: string, start: string) => {
      await o.post('/bookings', { unitId, startDate: start, endDate: addDays(start, 1), guestName: phone, guestPhone: phone }).expect(201);
      const id = (await o.get('/clients')).body.find((c: { phoneNumber: string }) => c.phoneNumber === phone).id;
      w.model.calls = [];
      await inbox.createDraft(t, id);
      return JSON.stringify(w.model.calls[0]);
    };
    expect(await ask('+380501110001', today)).toContain('CODE77');
    expect(await ask('+380501110002', addDays(today, 20))).not.toContain('CODE77');
  });

  it('proposes changes and makes them only after a confirmation', async () => {
    const o = await w.owner();
    await w.unit(o, 'Аркадия 12');
    let n = 0;
    w.model.brain = (body) => {
      n++;
      if (n === 1)
        return {
          tools: [
            { name: 'propose_task', args: { title: 'Починить кран', type: 'maintenance', property: 'Аркадия', date: addDays(today, 1) } },
          ],
        };
      if (n === 2) {
        // The wrong name came back as an explanation, and the model corrects itself.
        expect(JSON.stringify(body.messages.at(-1))).toContain('Аркадия 12');
        return {
          tools: [
            {
              name: 'propose_task',
              args: { title: 'Починить кран', type: 'maintenance', property: 'кв. Аркадия 12', date: addDays(today, 1), assignee: '' },
            },
          ],
        };
      }
      return { text: 'Подтвердите карточку.' };
    };
    const { answer } = (await o.post('/ai/assistant', { text: 'В Аркадии 12 течёт кран, поставь задачу на завтра' }).expect(200)).body;
    expect(answer.text).toBe('Подтвердите карточку.');
    expect(answer.actions).toHaveLength(1);
    expect((await o.get('/tasks')).body).toHaveLength(0);
    const press = () => o.post(`/ai/assistant/${answer.id}/${answer.actions[0].id}`, { accept: true });
    const both = await Promise.all([press(), press()]);
    expect(both.some((r) => r.status === 200)).toBe(true);
    expect((await o.get('/tasks')).body).toHaveLength(1);
    expect((await o.get('/ai/assistant')).body.at(-1).actions[0].status).toBe('done');
  });

  it('makes the model look at the data before it answers', async () => {
    const o = await w.owner();
    await w.unit(o, 'Аркадия 12');
    let n = 0;
    w.model.calls = [];
    w.model.brain = () => (n++ % 2 === 0 ? { tools: [{ name: 'properties', args: {} }] } : { text: 'Один объект.' });
    const first = (await o.post('/ai/assistant', { text: 'Сколько объектов?' }).expect(200)).body.answer;
    expect(first.sources).toEqual(['properties']);
    await o.post('/ai/assistant', { text: 'А теперь?' }).expect(200);
    const choice = w.model.calls.map((c) => (c as { tool_choice?: string }).tool_choice);
    expect(choice).toEqual(['required', undefined, 'required', undefined]);
    // The second question carries the lookup behind the first answer.
    expect(w.model.calls[2].messages.filter((m) => m.role === 'tool')).toHaveLength(1);
  });

  it('falls back to the next model and says so when all fail', async () => {
    const o = await w.owner();
    w.model.brain = () => ({ status: 500 });
    const res = await o.post('/ai/assistant', { text: 'привет' }).expect(503);
    expect(res.body.message).toMatch(/Модель не ответила/);
    expect((await o.get('/ai/assistant')).body).toEqual([]);
  });
});
