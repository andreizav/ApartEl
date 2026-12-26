import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Staff } from '@prisma/client';
import { badRequest, errorText } from '../../shared/app-error';
import { CryptoService } from '../../shared/crypto.service';
import { EventsService } from '../../shared/events.service';
import { FilesService, MAX_FILE_BYTES } from '../../shared/files.service';
import { parseJson } from '../../shared/json';
import { asLang, tr } from '../../shared/lang';
import { NotifyService } from '../../shared/notify.service';
import type { Notice } from '../../shared/notify.service';
import { PrismaService } from '../../shared/prisma.service';
import { publicBase } from '../../shared/public-base';
import { RepliesService } from '../ai/replies.service';
import { allows } from '../auth/access';
import { TasksService } from '../tasks/tasks.service';
import { Attachment, InboxService, Outgoing } from './inbox.service';

interface TgFile {
  file_id: string;
  file_size?: number;
  file_name?: string;
  mime_type?: string;
}
interface TgMessage {
  message_id: number;
  date: number;
  text?: string;
  caption?: string;
  chat: { id: number; type: string };
  from?: { id: number; first_name?: string; last_name?: string; username?: string; is_bot?: boolean; language_code?: string };
  photo?: TgFile[];
  document?: TgFile;
  voice?: TgFile;
  video?: TgFile;
  contact?: { phone_number: string };
}
interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: { id: string; data?: string; from: { id: number }; message?: TgMessage };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

class TelegramError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
  }
}

@Injectable()
export class TelegramService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private readonly loops = new Map<string, AbortController>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly files: FilesService,
    private readonly events: EventsService,
    private readonly notify: NotifyService,
    private readonly inbox: InboxService,
    private readonly tasks: TasksService,
    private readonly replies: RepliesService,
  ) {
    inbox.register('telegram', (tenantId, chat, message) => this.deliver(tenantId, chat, message));
  }

  async onApplicationBootstrap() {
    const tenants = await this.prisma.tenant.findMany({
      where: { tgBotToken: { not: null } },
      select: { id: true, tgBotToken: true, tgEnabled: true },
    });
    for (const t of tenants) {
      // Earlier versions stored the token as plain text.
      if (t.tgBotToken && !this.crypto.isEncrypted(t.tgBotToken)) {
        await this.prisma.tenant.update({ where: { id: t.id }, data: { tgBotToken: this.crypto.encrypt(t.tgBotToken) } });
      }
      if (t.tgEnabled) this.start(t.id);
    }
  }

  onModuleDestroy() {
    for (const c of this.loops.values()) c.abort();
  }

  private async token(tenantId: string): Promise<string> {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { tgBotToken: true } });
    const token = this.crypto.decrypt(t.tgBotToken);
    if (!token) throw new Error('Telegram is not connected');
    return token;
  }

  private async api<T>(token: string, method: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        signal: signal ?? AbortSignal.timeout(30_000),
        ...(body instanceof FormData ? { body } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
      });
    } catch (error) {
      // The original error may contain the address together with the token.
      if (signal?.aborted) throw error;
      throw new TelegramError('no connection to Telegram', 0);
    }
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string; error_code?: number };
    if (!json.ok) throw new TelegramError(json.description ?? `error ${res.status}`, json.error_code ?? res.status);
    return json.result as T;
  }

  async connect(tenantId: string, rawToken: string) {
    const token = rawToken.trim();
    if (!/^\d{5,}:[\w-]{30,}$/.test(token))
      throw badRequest(
        'Токен выглядит как 123456789:AA… — скопируйте его целиком у @BotFather',
        'The token looks like 123456789:AA… — copy all of it from @BotFather',
      );
    let me: { username: string };
    try {
      me = await this.api<{ username: string }>(token, 'getMe');
      await this.api(token, 'deleteWebhook');
    } catch (error) {
      const offline = error instanceof TelegramError && error.code === 0;
      throw badRequest(
        offline ? 'Нет связи с Telegram' : 'Telegram не принял токен',
        offline ? 'No connection to Telegram' : 'Telegram rejected the token',
      );
    }
    const others = await this.prisma.tenant.findMany({
      where: { id: { not: tenantId }, tgEnabled: true, tgBotName: me.username },
      select: { id: true },
    });
    if (others.length)
      throw badRequest('Этот бот уже подключён к другой организации', 'This bot is already connected to another workspace');
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        tgBotToken: this.crypto.encrypt(token),
        tgBotName: me.username,
        tgEnabled: true,
        tgError: null,
        tgLinkCode: this.crypto.token(6),
        tgLastUpdateId: 0,
      },
    });
    this.start(tenantId);
    this.events.emit(tenantId, 'settings');
    return { bot: me.username };
  }

  async disconnect(tenantId: string) {
    this.loops.get(tenantId)?.abort();
    this.loops.delete(tenantId);
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { tgEnabled: false, tgBotToken: null, tgBotName: null, tgAdminGroupId: null, tgError: null },
    });
    this.events.emit(tenantId, 'settings');
    return { ok: true };
  }

  /** Listens for messages while the bot is connected; Telegram holds each request open for 25 s. */
  private start(tenantId: string) {
    this.loops.get(tenantId)?.abort();
    const control = new AbortController();
    this.loops.set(tenantId, control);
    void (async () => {
      let pause = 3000;
      while (!control.signal.aborted) {
        try {
          const t = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
          if (!t?.tgEnabled) return;
          const updates = await this.api<TgUpdate[]>(
            await this.token(tenantId),
            'getUpdates',
            {
              offset: t.tgLastUpdateId + 1,
              timeout: 25,
              allowed_updates: ['message', 'callback_query'],
            },
            AbortSignal.any([control.signal, AbortSignal.timeout(40_000)]),
          );
          for (const u of updates) {
            try {
              await this.handle(tenantId, u);
            } catch (error) {
              this.logger.warn(`Telegram update was not processed: ${errorText(error)}`);
            }
            await this.prisma.tenant.update({ where: { id: tenantId }, data: { tgLastUpdateId: u.update_id } });
          }
          pause = 3000;
          if (t.tgError) await this.setError(tenantId, null);
        } catch (error) {
          if (control.signal.aborted) return;
          const code = error instanceof TelegramError ? error.code : 0;
          await this.setError(tenantId, code === 409 ? 'conflict' : code === 401 || code === 404 ? 'token' : 'offline').catch(
            () => undefined,
          );
          await new Promise((r) => setTimeout(r, pause));
          pause = Math.min(pause * 2, 60_000);
        }
      }
    })();
  }

  private async setError(tenantId: string, tgError: string | null) {
    // `not` alone would skip rows where the column is NULL.
    const differs = tgError ? { OR: [{ tgError: null }, { tgError: { not: tgError } }] } : { tgError: { not: null } };
    const { count } = await this.prisma.tenant.updateMany({ where: { id: tenantId, ...differs }, data: { tgError } });
    if (count) this.events.emit(tenantId, 'settings');
  }

  /** Sends a test line to the connected group. */
  async test(tenantId: string, lang: string) {
    const target = await this.adminChat(tenantId);
    if (!target) throw badRequest('Сначала подключите группу командой /connect', 'Connect a group with /connect first');
    try {
      await this.say(tenantId, target.chat, tr(lang, '✅ Связь работает', '✅ The connection works'));
    } catch (error) {
      const why = error instanceof Error ? error.message : 'error';
      throw badRequest(`Telegram ответил: ${why}`, `Telegram answered: ${why}`);
    }
    return { ok: true };
  }

  private async deliver(tenantId: string, chat: string, m: Outgoing): Promise<string> {
    const token = await this.token(tenantId);
    let sent: { message_id: number };
    if (m.file) {
      const picture = /^image\/(jpeg|png|webp)$/.test(m.file.mime);
      const form = new FormData();
      form.append('chat_id', chat);
      if (m.text) form.append('caption', m.text.slice(0, 1024));
      form.append(picture ? 'photo' : 'document', new Blob([new Uint8Array(m.file.data)], { type: m.file.mime }), m.file.name);
      sent = await this.api(token, picture ? 'sendPhoto' : 'sendDocument', form);
    } else {
      sent = await this.api(token, 'sendMessage', { chat_id: chat, text: m.text.slice(0, 4096) });
    }
    return `${chat}:${sent.message_id}`;
  }

  private async fetchFile(tenantId: string, m: TgMessage): Promise<Attachment | undefined> {
    const picked = m.photo?.at(-1) ?? m.document ?? m.voice ?? m.video;
    if (!picked || (picked.file_size ?? 0) > MAX_FILE_BYTES) return undefined;
    try {
      const token = await this.token(tenantId);
      const info = await this.api<{ file_path: string }>(token, 'getFile', { file_id: picked.file_id });
      const res = await fetch(`https://api.telegram.org/file/bot${token}/${info.file_path}`, { signal: AbortSignal.timeout(60_000) });
      const data = Buffer.from(await res.arrayBuffer());
      if (!res.ok) return undefined;
      const saved = m.photo
        ? await this.files.savePhoto(tenantId, { name: 'photo.jpg', mime: 'image/jpeg', data })
        : await this.files.save(tenantId, {
            name: picked.file_name ?? (m.voice ? 'voice.ogg' : 'file'),
            mime: picked.mime_type ?? 'application/octet-stream',
            data,
          });
      return { fileId: saved.id, name: saved.name, mime: saved.mime, size: saved.size };
    } catch {
      this.logger.warn('A Telegram file could not be downloaded');
      return undefined;
    }
  }

  private async say(tenantId: string, chat: string | number, html: string, buttons?: { text: string; data?: string; url?: string }[][]) {
    return this.api<{ message_id: number }>(await this.token(tenantId), 'sendMessage', {
      chat_id: chat,
      text: html.slice(0, 4000),
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...(buttons
        ? {
            reply_markup: {
              inline_keyboard: buttons.map((r) =>
                r.map((b) => ({ text: b.text, ...(b.url ? { url: b.url } : { callback_data: b.data }) })),
              ),
            },
          }
        : {}),
    });
  }

  async handle(tenantId: string, u: TgUpdate): Promise<void> {
    if (u.callback_query) return this.press(tenantId, u.callback_query);
    const m = u.message;
    if (!m?.from || m.from.is_bot) return;
    const text = (m.text ?? m.caption ?? '').trim();
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });

    if (m.chat.type !== 'private') {
      const code = /^\/connect(?:@\w+)?\s+(\S+)/.exec(text)?.[1];
      if (code && code === tenant.tgLinkCode) {
        await this.prisma.tenant.update({
          where: { id: tenantId },
          data: { tgAdminGroupId: String(m.chat.id), tgLinkCode: this.crypto.token(6) },
        });
        this.events.emit(tenantId, 'settings');
        await this.say(
          tenantId,
          m.chat.id,
          tr(
            tenant.locale,
            '✅ Группа подключена. Сюда будут приходить брони, сообщения гостей и готовые задачи.',
            '✅ Group connected. Bookings, guest messages and finished tasks will arrive here.',
          ),
        );
      }
      return;
    }

    const start = /^\/start(?:\s+(\S+))?$/.exec(text);
    if (start?.[1]) {
      const member = await this.prisma.staff.findFirst({ where: { tenantId, linkCode: start[1] } });
      if (member) {
        await this.prisma.staff.update({ where: { id: member.id }, data: { telegramId: String(m.from.id), linkCode: null } });
        this.events.emit(tenantId, 'team', member.id);
        await this.say(
          tenantId,
          m.chat.id,
          tr(
            member.language,
            `Здравствуйте, ${esc(member.name)}! Сюда будут приходить ваши задачи. Можно отвечать текстом и фото.`,
            `Hello ${esc(member.name)}! Your tasks will arrive here. You can answer with text and photos.`,
          ),
        );
        return;
      }
    }

    const at = new Date(m.date * 1000);
    const externalId = `${m.chat.id}:${m.message_id}`;
    const member = await this.prisma.staff.findFirst({ where: { tenantId, telegramId: String(m.from.id), status: 'Active' } });
    if (member) {
      if (start) return;
      const file = await this.fetchFile(tenantId, m);
      await this.inbox.receiveFromTeam(member, { externalId, text, file, at });
      if (file?.mime.startsWith('image/')) await this.attachToTask(member, file, m.chat.id);
      return;
    }
    if (start) {
      await this.say(
        tenantId,
        m.chat.id,
        tr(
          m.from.language_code ?? tenant.locale,
          `Здравствуйте! Это ${esc(tenant.name)}. Напишите ваш вопрос.`,
          `Hello! This is ${esc(tenant.name)}. Write your question.`,
        ),
      );
      return;
    }
    const name = [m.from.first_name, m.from.last_name].filter(Boolean).join(' ') || m.from.username || 'Telegram';
    const file = await this.fetchFile(tenantId, m);
    if (!text && !file && !m.contact) return;
    await this.inbox.receive(tenantId, {
      platform: 'telegram',
      platformId: String(m.chat.id),
      externalId,
      name,
      phone: m.contact?.phone_number,
      text: text || m.contact?.phone_number || '',
      file,
      at,
    });
  }

  /** A photo from a worker is the proof for the task they are doing now. */
  private async attachToTask(member: Staff, file: Attachment, chat: number) {
    const task = await this.prisma.serviceRequest.findFirst({
      where: { tenantId: member.tenantId, assigneeId: member.id, status: 'in_progress' },
      orderBy: { startedAt: 'desc' },
    });
    if (!task) return;
    const photos = [...parseJson<string[]>(task.photos, []), file.fileId].slice(-30);
    await this.prisma.serviceRequest.update({ where: { id: task.id }, data: { photos: JSON.stringify(photos) } });
    this.events.emit(member.tenantId, 'tasks', task.id);
    await this.say(member.tenantId, chat, `📎 ${esc(task.title)}`, [
      [{ text: tr(member.language, '✅ Готово', '✅ Done'), data: `t:done:${task.id}` }],
    ]);
  }

  private async press(tenantId: string, q: NonNullable<TgUpdate['callback_query']>) {
    const [kind, action, id] = (q.data ?? '').split(':');
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const member = await this.prisma.staff.findFirst({ where: { tenantId, telegramId: String(q.from.id), status: 'Active' } });
    const lang = member?.language ?? tenant.locale;
    let note = tr(lang, 'Готово', 'Done');
    if (kind === 't' && id) {
      const task = await this.prisma.serviceRequest.findFirst({ where: { id, tenantId } });
      if (!task) note = tr(lang, 'Задача удалена', 'The task was deleted');
      else if (!member || (task.assigneeId !== member.id && !allows(member.access, 'manager')))
        note = tr(lang, 'Это не ваша задача', 'This is not your task');
      else {
        await this.tasks.apply(tenantId, task, { status: action === 'done' ? 'resolved' : 'in_progress' }, member.id);
        if (action !== 'done') note = tr(lang, 'Начато. Пришлите фото, когда закончите.', 'Started. Send photos when you finish.');
        if (q.message) {
          await this.api(await this.token(tenantId), 'editMessageReplyMarkup', {
            chat_id: q.message.chat.id,
            message_id: q.message.message_id,
            reply_markup: {
              inline_keyboard: action === 'done' ? [] : [[{ text: tr(lang, '✅ Готово', '✅ Done'), callback_data: `t:done:${id}` }]],
            },
          }).catch(() => undefined);
        }
      }
    } else if (kind === 'd' && id && q.message && String(q.message.chat.id) === tenant.tgAdminGroupId) {
      const client = await this.prisma.client.findFirst({ where: { id, tenantId } });
      if (!client?.aiDraft) note = tr(lang, 'Черновик уже не актуален', 'The draft is no longer current');
      else {
        const sent = await this.inbox.sendToGuest(
          tenantId,
          id,
          { text: client.aiDraft },
          { id: member?.id ?? '', name: member?.name ?? 'Telegram' },
        );
        note = sent.status === 'sent' ? tr(lang, 'Отправлено гостю', 'Sent to the guest') : tr(lang, 'Не отправилось', 'Not sent');
        if (sent.status === 'sent') {
          await this.api(await this.token(tenantId), 'editMessageReplyMarkup', {
            chat_id: q.message.chat.id,
            message_id: q.message.message_id,
            reply_markup: { inline_keyboard: [] },
          }).catch(() => undefined);
        }
      }
    }
    await this.api(await this.token(tenantId), 'answerCallbackQuery', { callback_query_id: q.id, text: note }).catch(() => undefined);
  }

  private async adminChat(tenantId: string): Promise<{ chat: string; lang: string } | null> {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    return t?.tgEnabled && t.tgAdminGroupId ? { chat: t.tgAdminGroupId, lang: t.locale } : null;
  }

  @OnEvent('notice.managers', { async: true })
  async onNotice({ tenantId, notice }: { tenantId: string; notice: Notice }) {
    try {
      const target = await this.adminChat(tenantId);
      if (target) await this.say(tenantId, target.chat, `<b>${esc(notice.title)}</b>${notice.body ? `\n${esc(notice.body)}` : ''}`);
    } catch (error) {
      this.logger.warn(`Notice was not sent to Telegram: ${errorText(error)}`);
    }
  }

  @OnEvent('draft.ready', { async: true })
  async onDraft(e: { tenantId: string; clientId: string; name: string; draft: string }) {
    try {
      const target = await this.adminChat(e.tenantId);
      if (!target) return;
      await this.say(
        e.tenantId,
        target.chat,
        `<b>${tr(target.lang, 'Черновик ответа', 'Draft reply')} · ${esc(e.name)}</b>\n${esc(e.draft)}`,
        [[{ text: tr(target.lang, '📨 Отправить', '📨 Send'), data: `d:send:${e.clientId}` }]],
      );
    } catch (error) {
      this.logger.warn(`Draft was not sent to Telegram: ${errorText(error)}`);
    }
  }

  @OnEvent('task.assigned', { async: true })
  async onTask({ tenantId, taskId }: { tenantId: string; taskId: string }) {
    try {
      const task = await this.prisma.serviceRequest.findFirst({
        where: { id: taskId, tenantId },
        include: { unit: true, assignee: true, tenant: true },
      });
      const who = task?.assignee;
      if (!task || !who) return;
      const when = task.dueDate?.toLocaleString(asLang(who.language) === 'en' ? 'en-GB' : 'ru-RU', {
        timeZone: task.tenant.timezone,
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      });
      await this.notify.send(tenantId, {
        kind: 'task',
        staffId: who.id,
        title: task.title,
        body: [task.unit?.name, when].filter(Boolean).join(' · '),
        link: `/tasks?task=${task.id}`,
      });
      if (!who.telegramId || !task.tenant.tgEnabled) return;
      let body = [task.title, task.description].filter(Boolean).join('\n');
      if (who.language !== task.tenant.locale) {
        body = await this.replies.translate(tenantId, body, who.language).catch(() => body);
      }
      const base = publicBase();
      await this.say(
        tenantId,
        who.telegramId,
        [
          `<b>${esc(body)}</b>`,
          task.unit ? `🏠 ${esc(task.unit.name)}` : '',
          task.unit?.officialAddress ? `📍 ${esc(task.unit.officialAddress)}` : '',
          when ? `🕒 ${esc(when)}` : '',
          task.unit?.accessCodes ? `🔑 ${esc(task.unit.accessCodes)}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        [
          [
            { text: tr(who.language, '▶️ Начать', '▶️ Start'), data: `t:start:${task.id}` },
            { text: tr(who.language, '✅ Готово', '✅ Done'), data: `t:done:${task.id}` },
          ],
          ...(process.env.PUBLIC_URL && base.startsWith('https://')
            ? [[{ text: tr(who.language, 'Открыть', 'Open'), url: `${base}/#/tasks?task=${task.id}` }]]
            : []),
        ],
      );
    } catch (error) {
      this.logger.warn(`Task was not sent to Telegram: ${errorText(error)}`);
    }
  }
}
