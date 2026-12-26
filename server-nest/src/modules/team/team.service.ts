import { Injectable } from '@nestjs/common';
import type { Staff } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { badRequest, forbidden, notFound } from '../../shared/app-error';
import { CryptoService } from '../../shared/crypto.service';
import { EventsService } from '../../shared/events.service';
import { PrismaService } from '../../shared/prisma.service';
import { zMoney, zName, zText } from '../../shared/zod';
import type { Actor } from '../auth/access';

export const MemberInput = z.object({
  name: zName,
  role: zText(80).default(''),
  phone: zText(60).default(''),
  email: zText(200).default(''),
  access: z.enum(['manager', 'staff']).default('staff'),
  language: z.enum(['ru', 'en', 'uk', 'he', 'es', 'pl', 'ka', 'tr']).default('ru'),
  payRate: zMoney.nullish(),
});
export type MemberInput = z.infer<typeof MemberInput>;
export const MemberPatch = z
  .object({
    name: zName,
    role: zText(80),
    phone: zText(60),
    email: zText(200),
    access: z.enum(['manager', 'staff']),
    language: MemberInput.shape.language.unwrap(),
    payRate: zMoney.nullable(),
    status: z.enum(['Active', 'Inactive']),
  })
  .partial();
export type MemberPatch = z.infer<typeof MemberPatch>;

const INVITE_DAYS = 7;

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly events: EventsService,
  ) {}

  view(s: Staff) {
    return {
      id: s.id,
      name: s.name,
      role: s.role,
      email: s.email,
      phone: s.phone ?? '',
      status: s.status,
      access: s.access,
      language: s.language,
      payRate: s.payRate,
      unreadCount: s.unreadCount,
      lastActive: s.lastActive,
      canSignIn: Boolean(s.password),
      telegram: Boolean(s.telegramId),
      invitePending: Boolean(s.inviteHash && s.inviteExpiresAt && s.inviteExpiresAt > new Date()),
    };
  }

  async list(tenantId: string) {
    const rows = await this.prisma.staff.findMany({ where: { tenantId }, orderBy: [{ status: 'asc' }, { name: 'asc' }] });
    return rows.map((s) => this.view(s));
  }

  async member(tenantId: string, id: string) {
    const row = await this.prisma.staff.findFirst({ where: { id, tenantId } });
    if (!row) throw notFound('Сотрудник не найден', 'Team member not found');
    return row;
  }

  async create(actor: Actor, input: MemberInput) {
    if (input.access === 'manager' && actor.access !== 'owner') throw forbidden();
    const row = await this.prisma.staff.create({
      data: { ...input, email: input.email.toLowerCase(), id: `s-${randomUUID()}`, tenantId: actor.tenantId, status: 'Active' },
    });
    this.events.emit(actor.tenantId, 'team', row.id);
    return this.view(row);
  }

  private async mayManage(actor: Actor, id: string) {
    const row = await this.member(actor.tenantId, id);
    if (row.access !== 'staff' && actor.access !== 'owner' && row.id !== actor.id) throw forbidden();
    return row;
  }

  async update(actor: Actor, id: string, patch: MemberPatch) {
    const row = await this.mayManage(actor, id);
    if (patch.access && patch.access !== row.access) {
      if (actor.access !== 'owner') throw forbidden();
      if (row.access === 'owner') throw badRequest('Владельца нельзя понизить', 'The owner cannot be demoted');
    }
    if (patch.status === 'Inactive' && row.id === actor.id) {
      throw badRequest('Нельзя отключить самого себя', 'You cannot switch yourself off');
    }
    if (patch.email !== undefined && row.password) {
      const email = patch.email.toLowerCase();
      const taken = await this.prisma.staff.findFirst({
        where: { id: { not: id }, password: { not: null }, email: { equals: email, mode: 'insensitive' } },
      });
      if (!z.email().safeParse(email).success || taken)
        throw badRequest('Эта почта не подходит или уже занята', 'This email is invalid or already in use');
    }
    const updated = await this.prisma.staff.update({
      where: { id },
      data: { ...patch, ...(patch.email !== undefined ? { email: patch.email.toLowerCase() } : {}) },
    });
    this.events.emit(actor.tenantId, 'team', id);
    return this.view(updated);
  }

  async remove(actor: Actor, id: string) {
    const row = await this.mayManage(actor, id);
    if (row.id === actor.id || row.access === 'owner') throw badRequest('Этот аккаунт удалить нельзя', 'This account cannot be deleted');
    await this.prisma.$transaction([
      this.prisma.unit.updateMany({ where: { assignedCleanerId: id }, data: { assignedCleanerId: null } }),
      this.prisma.staff.delete({ where: { id } }),
    ]);
    this.events.emit(actor.tenantId, 'team', id);
    this.events.emit(actor.tenantId, 'tasks');
    return { ok: true };
  }

  /** One-time link with which the member sets a password. The link itself is not stored. */
  async invite(actor: Actor, id: string, base: string) {
    const row = await this.mayManage(actor, id);
    if (row.access === 'owner') throw forbidden();
    const token = this.crypto.token();
    await this.prisma.staff.update({
      where: { id },
      data: { inviteHash: this.crypto.hash(token), inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) },
    });
    this.events.emit(actor.tenantId, 'team', id);
    return { url: `${base}/#/invite/${token}`, days: INVITE_DAYS };
  }

  /** Deep link that ties the member's Telegram to this card. */
  async telegramLink(actor: Actor, id: string) {
    await this.member(actor.tenantId, id);
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId } });
    if (!tenant.tgEnabled || !tenant.tgBotName)
      throw badRequest('Сначала подключите Telegram-бота в настройках', 'Connect the Telegram bot in Settings first');
    const linkCode = this.crypto.token(12);
    await this.prisma.staff.update({ where: { id }, data: { linkCode } });
    return { url: `https://t.me/${tenant.tgBotName}?start=${linkCode}` };
  }
}
