import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Client, Message, Staff } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { badRequest, forbidden, notFound, errorText } from '../../shared/app-error';
import { EventsService } from '../../shared/events.service';
import { FilesService } from '../../shared/files.service';
import { parseJson } from '../../shared/json';
import { tr } from '../../shared/lang';
import { NotifyService } from '../../shared/notify.service';
import { PrismaService } from '../../shared/prisma.service';
import { zName, zText } from '../../shared/zod';
import { RepliesService } from '../ai/replies.service';
import { Actor, allows } from '../auth/access';
import { phoneDigits } from '../bookings/bookings.service';
import { TasksService } from '../tasks/tasks.service';

export type Platform = 'telegram' | 'whatsapp';
export interface Attachment {
  fileId: string;
  name: string;
  mime: string;
  size: number;
}
export interface Outgoing {
  text: string;
  file?: Attachment & { data: Buffer };
}
/** A messenger registers how to deliver a message; it returns the id given by the messenger. */
export type Sender = (tenantId: string, recipient: string, message: Outgoing) => Promise<string>;

export interface Incoming {
  platform: Platform;
  platformId: string;
  externalId: string;
  name: string;
  phone?: string;
  text: string;
  file?: Attachment;
  at?: Date;
}

export const ClientInput = z.object({
  name: zName,
  phoneNumber: zText(60).default(''),
  email: zText(200).default(''),
  country: zText(80).default(''),
  notes: zText(4000).default(''),
  language: zText(12).default(''),
});
export type ClientInput = z.infer<typeof ClientInput>;
export const ClientPatch = z
  .object({
    name: zName,
    phoneNumber: zText(60),
    email: zText(200),
    country: zText(80),
    notes: zText(4000),
    language: zText(12),
    aiMuted: z.boolean(),
    status: z.enum(['New', 'Replied', 'Archived']),
  })
  .partial();
export type ClientPatch = z.infer<typeof ClientPatch>;

@Injectable()
export class InboxService implements OnModuleDestroy {
  /** Guests often split one thought into several messages, so the answer waits a little. */
  static pauseMs = 4000;
  private readonly logger = new Logger(InboxService.name);
  private readonly senders = new Map<Platform, Sender>();
  private readonly pending = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly events: EventsService,
    private readonly notify: NotifyService,
    private readonly replies: RepliesService,
    private readonly tasks: TasksService,
    private readonly bus: EventEmitter2,
  ) {}

  onModuleDestroy() {
    for (const t of this.pending.values()) clearTimeout(t);
  }

  register(platform: Platform, sender: Sender) {
    this.senders.set(platform, sender);
  }

  view(m: Message) {
    const file = parseJson<Attachment | null>(m.attachment, null);
    return {
      id: m.id,
      text: m.text,
      sender: m.sender,
      at: m.timestamp,
      platform: m.platform,
      status: m.status,
      error: m.error,
      author: m.authorName,
      file: file?.fileId
        ? { name: file.name, mime: file.mime, size: file.size, url: this.files.link(file.fileId) }
        : file?.name
          ? { name: file.name, mime: '', size: 0, url: null }
          : null,
    };
  }

  clientView(c: Client) {
    const { tenantId: _t, importId: _i, avatar: _a, online: _o, previousBookings: _p, ...rest } = c;
    return rest;
  }

  /** Conversations with their last message, most recent first. */
  async threads(actor: Actor) {
    if (!allows(actor.access, 'manager')) return { guests: [], team: [] };
    const tenantId = actor.tenantId;
    const [clients, staff, last] = await Promise.all([
      this.prisma.client.findMany({ where: { tenantId, messages: { some: {} } }, orderBy: { lastActive: 'desc' }, take: 500 }),
      this.prisma.staff.findMany({ where: { tenantId, status: 'Active', id: { not: actor.id } }, orderBy: { name: 'asc' } }),
      this.prisma.$queryRaw<{ key: string; text: string; sender: string; at: Date }[]>`
        SELECT DISTINCT ON (COALESCE("clientId", "staffId")) COALESCE("clientId", "staffId") AS key, "text", "sender", "timestamp" AS at
        FROM "Message" WHERE "tenantId" = ${tenantId} ORDER BY COALESCE("clientId", "staffId"), "timestamp" DESC`,
    ]);
    const lastOf = new Map(last.map((l) => [l.key, { text: l.text.slice(0, 140), sender: l.sender, at: l.at }]));
    return {
      guests: clients.map((c) => ({
        id: c.id,
        name: c.name,
        platform: c.platform,
        unread: c.unreadCount,
        archived: c.status === 'Archived',
        hasDraft: Boolean(c.aiDraft),
        last: lastOf.get(c.id) ?? null,
      })),
      team: staff.map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        unread: s.unreadCount,
        telegram: Boolean(s.telegramId),
        last: lastOf.get(s.id) ?? null,
      })),
    };
  }

  async client(tenantId: string, id: string) {
    const c = await this.prisma.client.findFirst({ where: { id, tenantId } });
    if (!c) throw notFound('Гость не найден', 'Guest not found');
    return c;
  }

  private async staffThread(actor: Actor, id: string): Promise<Staff> {
    // A cleaner has one conversation: with the management.
    if (!allows(actor.access, 'manager') && id !== actor.id) throw forbidden();
    const s = await this.prisma.staff.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!s) throw notFound('Сотрудник не найден', 'Team member not found');
    return s;
  }

  async messages(actor: Actor, kind: 'guest' | 'team', id: string, before?: string) {
    let where: { clientId: string } | { staffId: string };
    if (kind === 'guest') {
      if (!allows(actor.access, 'manager')) throw forbidden();
      await this.client(actor.tenantId, id);
      where = { clientId: id };
    } else {
      await this.staffThread(actor, id);
      where = { staffId: id };
    }
    const rows = await this.prisma.message.findMany({
      where: { ...where, ...(before ? { timestamp: { lt: new Date(before) } } : {}) },
      orderBy: { timestamp: 'desc' },
      take: 60,
    });
    return { messages: rows.reverse().map((m) => this.view(m)), more: rows.length === 60 };
  }

  async markRead(actor: Actor, kind: 'guest' | 'team', id: string) {
    if (kind === 'guest') {
      if (!allows(actor.access, 'manager')) throw forbidden();
      await this.prisma.client.updateMany({ where: { id, tenantId: actor.tenantId }, data: { unreadCount: 0 } });
    } else if (allows(actor.access, 'manager')) {
      await this.prisma.staff.updateMany({ where: { id, tenantId: actor.tenantId }, data: { unreadCount: 0 } });
    }
    this.events.emit(actor.tenantId, 'inbox', id);
    return { ok: true };
  }

  async sendToGuest(tenantId: string, clientId: string, out: Outgoing, by: { id: string; name: string } | null, via?: Platform) {
    const client = await this.client(tenantId, clientId);
    if (!out.text.trim() && !out.file) throw badRequest('Напишите сообщение', 'Write a message');
    let platform = client.platform as Platform | null;
    let recipient = client.platformId;
    if (via === 'whatsapp' && platform !== 'whatsapp') {
      const digits = phoneDigits(client.phoneNumber);
      if (digits.length < 8) throw badRequest('У гостя нет номера телефона', 'The guest has no phone number');
      platform = 'whatsapp';
      recipient = digits;
    }
    const sender = platform ? this.senders.get(platform) : undefined;
    if (!platform || !sender || !recipient) {
      throw badRequest(
        'Гость ещё не писал в Telegram или WhatsApp. Напишите ему по номеру через WhatsApp.',
        'The guest has not written yet. Message their number through WhatsApp.',
      );
    }
    const row = await this.prisma.message.create({
      data: {
        id: `m-${randomUUID()}`,
        tenantId,
        clientId,
        text: out.text.trim(),
        sender: by ? 'agent' : 'bot',
        platform,
        status: 'sending',
        authorId: by?.id,
        authorName: by?.name,
        attachment: out.file ? JSON.stringify({ ...out.file, data: undefined }) : null,
      },
    });
    try {
      const externalId = await sender(tenantId, recipient, out);
      // The messenger's id replaces ours, so an echo of the same message is recognised.
      const id = externalId ? `${platform}:${tenantId}:${externalId}` : row.id;
      const sent = await this.prisma.message.update({ where: { id: row.id }, data: { id, status: 'sent' } });
      await this.prisma.client.update({
        where: { id: clientId },
        data: {
          status: 'Replied',
          lastActive: new Date(),
          unreadCount: 0,
          aiDraft: null,
          aiDraftAt: null,
          ...(platform !== client.platform ? { platform, platformId: recipient } : {}),
        },
      });
      this.events.emit(tenantId, 'inbox', clientId);
      return this.view(sent);
    } catch (error) {
      const text = error instanceof Error ? error.message.slice(0, 300) : 'error';
      const failed = await this.prisma.message.update({ where: { id: row.id }, data: { status: 'failed', error: text } });
      this.events.emit(tenantId, 'inbox', clientId);
      return this.view(failed);
    }
  }

  async sendToTeam(actor: Actor, staffId: string, out: Outgoing) {
    const member = await this.staffThread(actor, staffId);
    if (!out.text.trim() && !out.file) throw badRequest('Напишите сообщение', 'Write a message');
    const own = member.id === actor.id;
    let status = 'sent';
    let error: string | null = null;
    if (!own && member.telegramId) {
      try {
        await this.senders.get('telegram')?.(actor.tenantId, member.telegramId, { ...out, text: `${actor.name}: ${out.text}` });
      } catch (e) {
        status = 'failed';
        error = e instanceof Error ? e.message.slice(0, 300) : 'error';
      }
    }
    const row = await this.prisma.message.create({
      data: {
        id: `m-${randomUUID()}`,
        tenantId: actor.tenantId,
        staffId,
        text: out.text.trim(),
        sender: own ? 'staff' : 'agent',
        platform: 'app',
        status,
        error,
        authorId: actor.id,
        authorName: actor.name,
        attachment: out.file ? JSON.stringify({ ...out.file, data: undefined }) : null,
      },
    });
    if (own) await this.prisma.staff.update({ where: { id: staffId }, data: { unreadCount: { increment: 1 } } });
    this.events.emit(actor.tenantId, 'inbox', staffId);
    return this.view(row);
  }

  /** A message from a member of the team that arrived through Telegram. */
  async receiveFromTeam(member: Staff, input: { externalId: string; text: string; file?: Attachment; at?: Date }) {
    const id = `telegram:${member.tenantId}:${input.externalId}`;
    if (await this.prisma.message.findUnique({ where: { id }, select: { id: true } })) return;
    await this.prisma.message.create({
      data: {
        id,
        tenantId: member.tenantId,
        staffId: member.id,
        text: input.text,
        sender: 'staff',
        platform: 'telegram',
        status: 'read',
        authorId: member.id,
        authorName: member.name,
        timestamp: input.at ?? new Date(),
        attachment: input.file ? JSON.stringify(input.file) : null,
      },
    });
    await this.prisma.staff.update({ where: { id: member.id }, data: { unreadCount: { increment: 1 }, lastActive: new Date() } });
    this.events.emit(member.tenantId, 'inbox', member.id);
  }

  /** A message from a guest. Repeated deliveries of the same message are ignored. */
  async receive(tenantId: string, input: Incoming): Promise<void> {
    const id = `${input.platform}:${tenantId}:${input.externalId}`;
    if (await this.prisma.message.findUnique({ where: { id }, select: { id: true } })) return;
    let client = await this.prisma.client.findFirst({ where: { tenantId, platform: input.platform, platformId: input.platformId } });
    if (!client && input.phone) {
      // The person may already be known from a booking.
      const digits = phoneDigits(input.phone).slice(-9);
      const known = await this.prisma.client.findMany({
        where: { tenantId, phoneNumber: { not: null }, OR: [{ platformId: null }, { platformId: '' }] },
      });
      const match = known.find((c) => digits.length >= 9 && phoneDigits(c.phoneNumber).endsWith(digits));
      if (match)
        client = await this.prisma.client.update({
          where: { id: match.id },
          data: { platform: input.platform, platformId: input.platformId },
        });
    }
    const at = input.at ?? new Date();
    client ??= await this.prisma.client.create({
      data: {
        tenantId,
        name: input.name || input.phone || 'Гость',
        phoneNumber: input.phone ?? null,
        platform: input.platform,
        platformId: input.platformId,
        status: 'New',
        lastActive: at,
      },
    });
    try {
      await this.prisma.message.create({
        data: {
          id,
          tenantId,
          clientId: client.id,
          text: input.text,
          sender: 'client',
          timestamp: at,
          platform: input.platform,
          status: 'read',
          attachment: input.file ? JSON.stringify(input.file) : null,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') return;
      throw error;
    }
    await this.prisma.client.update({
      where: { id: client.id },
      data: { lastActive: at, unreadCount: { increment: 1 }, aiDraft: null, ...(client.status === 'Archived' ? { status: 'New' } : {}) },
    });
    this.events.emit(tenantId, 'inbox', client.id);
    this.think(tenantId, client.id);
  }

  private think(tenantId: string, clientId: string) {
    clearTimeout(this.pending.get(clientId));
    this.pending.set(
      clientId,
      setTimeout(() => {
        this.pending.delete(clientId);
        this.respond(tenantId, clientId).catch((e: unknown) => this.logger.warn(`Reply was not prepared: ${errorText(e)}`));
      }, InboxService.pauseMs),
    );
  }

  private async respond(tenantId: string, clientId: string) {
    const [tenant, client] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
      this.client(tenantId, clientId),
    ]);
    const last = await this.prisma.message.findFirst({ where: { clientId }, orderBy: { timestamp: 'desc' } });
    if (last?.sender !== 'client') return;
    let draft: string | null = null;
    if (tenant.replyMode !== 'off' && !client.aiMuted && last.text.trim()) {
      try {
        const reply = await this.replies.draft(tenantId, clientId);
        if (reply.task && reply.task.type !== 'inquiry') await this.suggestTask(tenantId, clientId, reply);
        await this.prisma.client.update({ where: { id: clientId }, data: { language: reply.language.slice(0, 12) } });
        const newest = await this.prisma.message.findFirst({ where: { clientId }, orderBy: { timestamp: 'desc' } });
        // Somebody answered, or the guest wrote again, while the model was thinking.
        if (newest?.id !== last.id) return;
        if (tenant.replyMode === 'auto' && reply.confident && !reply.needsHuman) {
          const sent = await this.sendToGuest(tenantId, clientId, { text: reply.reply }, null);
          if (sent.status === 'sent') return;
        }
        draft = reply.reply;
        await this.prisma.client.update({ where: { id: clientId }, data: { aiDraft: draft, aiDraftAt: new Date() } });
        this.events.emit(tenantId, 'inbox', clientId);
      } catch (error) {
        this.logger.warn(`Draft failed: ${errorText(error)}`);
      }
    }
    await this.notify.send(tenantId, {
      kind: 'message',
      title: `${tr(tenant.locale, 'Сообщение', 'Message')}: ${client.name}`,
      body: last.text || tr(tenant.locale, 'Файл', 'File'),
      link: `/inbox?guest=${clientId}`,
    });
    if (draft) this.bus.emit('draft.ready', { tenantId, clientId, name: client.name, question: last.text, draft });
  }

  private async suggestTask(tenantId: string, clientId: string, reply: Awaited<ReturnType<RepliesService['draft']>>) {
    const task = reply.task!;
    const open = await this.prisma.serviceRequest.findFirst({
      where: { tenantId, clientId, type: task.type, status: { in: ['open', 'in_progress'] } },
    });
    if (open) return;
    await this.tasks.create(
      tenantId,
      { title: task.title, type: task.type, priority: task.priority, clientId, unitId: reply.unitId, bookingId: reply.bookingId },
      'ai',
    );
  }

  async createDraft(tenantId: string, clientId: string) {
    const reply = await this.replies.draft(tenantId, clientId);
    await this.prisma.client.update({
      where: { id: clientId },
      data: { aiDraft: reply.reply, aiDraftAt: new Date(), language: reply.language.slice(0, 12) },
    });
    this.events.emit(tenantId, 'inbox', clientId);
    return { draft: reply.reply, needsHuman: reply.needsHuman, provider: reply.provider };
  }

  async listClients(tenantId: string) {
    const rows = await this.prisma.client.findMany({
      where: { tenantId },
      orderBy: { lastActive: { sort: 'desc', nulls: 'last' } },
      take: 5000,
      include: { _count: { select: { bookings: true, messages: true } } },
    });
    return rows.map(({ _count, ...c }) => ({ ...this.clientView(c), stays: _count.bookings, hasMessages: _count.messages > 0 }));
  }

  async createClient(tenantId: string, input: ClientInput) {
    const digits = phoneDigits(input.phoneNumber);
    if (digits.length >= 7) {
      const all = await this.prisma.client.findMany({
        where: { tenantId, phoneNumber: { not: null } },
        select: { name: true, phoneNumber: true },
      });
      const twin = all.find((c) => phoneDigits(c.phoneNumber) === digits);
      if (twin) throw badRequest(`Этот номер уже записан: ${twin.name}`, `This number is already saved: ${twin.name}`);
    }
    const row = await this.prisma.client.create({
      data: { ...input, tenantId, platform: 'direct', status: 'New', lastActive: new Date() },
    });
    this.events.emit(tenantId, 'inbox', row.id);
    return this.clientView(row);
  }

  async updateClient(tenantId: string, id: string, patch: ClientPatch) {
    await this.client(tenantId, id);
    const row = await this.prisma.client.update({ where: { id }, data: patch });
    this.events.emit(tenantId, 'inbox', id);
    return this.clientView(row);
  }

  async removeClient(tenantId: string, id: string) {
    await this.client(tenantId, id);
    await this.prisma.client.delete({ where: { id } });
    this.events.emit(tenantId, 'inbox', id);
    return { ok: true };
  }
}
