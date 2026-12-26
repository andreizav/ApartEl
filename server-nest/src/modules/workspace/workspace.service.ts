import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { badRequest } from '../../shared/app-error';
import { toDay } from '../../shared/dates';
import { EventsService } from '../../shared/events.service';
import { tr } from '../../shared/lang';
import { PrismaService } from '../../shared/prisma.service';
import { zCurrency, zName, zText } from '../../shared/zod';
import { LlmService } from '../ai/llm.service';
import { Actor, allows } from '../auth/access';
import { TelegramService } from '../inbox/telegram.service';
import { WhatsappService } from '../inbox/whatsapp.service';
import { PropertiesService } from '../properties/properties.service';
import { TeamService } from '../team/team.service';

const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const zZone = z
  .string()
  .max(60)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, 'unknown time zone');

export const WorkspacePatch = z
  .object({
    name: zName,
    defaultCurrency: zCurrency,
    timezone: zZone,
    locale: z.enum(['ru', 'en']),
    checkInTime: zTime,
    checkOutTime: zTime,
    houseInfo: zText(8000),
    cleaningChecklist: zText(4000),
    autoCleaning: z.boolean(),
    autoIncome: z.boolean(),
    replyMode: z.enum(['off', 'draft', 'auto']),
    aiLocalOnly: z.boolean(),
    aiSystemPrompt: zText(2000),
  })
  .partial();
export type WorkspacePatch = z.infer<typeof WorkspacePatch>;
export const MePatch = z.object({ name: zName, language: z.enum(['ru', 'en']) }).partial();
export type MePatch = z.infer<typeof MePatch>;

@Injectable()
export class WorkspaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly properties: PropertiesService,
    private readonly team: TeamService,
    private readonly llm: LlmService,
    private readonly telegram: TelegramService,
    private readonly whatsapp: WhatsappService,
  ) {}

  /** Everything the interface needs at start. Keys and tokens never leave the server. */
  async bootstrap(actor: Actor) {
    const { tenantId } = actor;
    await this.llm.ensureLocal(tenantId);
    const manager = allows(actor.access, 'manager');
    const [t, groups, team, counts, model] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
      this.properties.list(tenantId),
      this.team.list(tenantId),
      this.counts(actor),
      this.prisma.aiProvider.findMany({ where: { tenantId, enabled: true }, orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    const wa = await this.whatsapp.status(tenantId);
    const usable = model.filter((m) => !t.aiLocalOnly || m.kind === 'local');
    return {
      me: actor,
      workspace: {
        id: t.id,
        name: t.name,
        defaultCurrency: t.defaultCurrency,
        timezone: t.timezone,
        locale: t.locale,
        checkInTime: t.checkInTime,
        checkOutTime: t.checkOutTime,
        ...(manager
          ? {
              houseInfo: t.houseInfo ?? '',
              cleaningChecklist: t.cleaningChecklist,
              autoCleaning: t.autoCleaning,
              autoIncome: t.autoIncome,
              replyMode: t.replyMode,
              aiLocalOnly: t.aiLocalOnly,
              aiSystemPrompt: t.aiSystemPrompt ?? '',
              syncMinutes: t.syncMinutes,
              lastSyncAt: t.lastSyncAt,
            }
          : {}),
      },
      groups: manager ? groups : await this.unitsForStaff(actor, groups),
      team: manager ? team : team.filter((s) => s.id === actor.id),
      counts,
      ai: { ready: usable.some((m) => m.lastOkAt && !m.lastError), configured: usable.length > 0, name: usable[0]?.name ?? null },
      telegram: { connected: t.tgEnabled, error: t.tgError },
      whatsapp: { connected: wa.status === 'connected', mode: wa.mode },
    };
  }

  /** A cleaner sees doors and Wi-Fi only of the homes in their unfinished tasks. */
  private async unitsForStaff(actor: Actor, groups: Awaited<ReturnType<PropertiesService['list']>>) {
    const mine = await this.prisma.serviceRequest.findMany({
      where: { tenantId: actor.tenantId, assigneeId: actor.id, unitId: { not: null } },
      select: { unitId: true, status: true },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });
    const all = new Set(mine.map((m) => m.unitId));
    const active = new Set(mine.filter((m) => ['open', 'in_progress'].includes(m.status)).map((m) => m.unitId));
    return groups
      .map((g) => ({
        id: g.id,
        name: g.name,
        units: g.units
          .filter((u) => all.has(u.id))
          .map((u) => ({
            id: u.id,
            groupId: u.groupId,
            name: u.name,
            status: u.status,
            officialAddress: u.officialAddress,
            photos: u.photos.slice(0, 1),
            ...(active.has(u.id)
              ? { accessCodes: u.accessCodes, wifiSsid: u.wifiSsid, wifiPassword: u.wifiPassword, checkInInfo: u.checkInInfo }
              : {}),
          })),
      }))
      .filter((g) => g.units.length);
  }

  private noticeScope(actor: Actor) {
    return { tenantId: actor.tenantId, OR: [{ staffId: actor.id }, ...(allows(actor.access, 'manager') ? [{ staffId: null }] : [])] };
  }

  private async counts(actor: Actor) {
    const { tenantId } = actor;
    const manager = allows(actor.access, 'manager');
    const [guests, team, notices, tasks, imports] = await Promise.all([
      manager ? this.prisma.client.aggregate({ where: { tenantId }, _sum: { unreadCount: true } }) : null,
      manager ? this.prisma.staff.aggregate({ where: { tenantId, id: { not: actor.id } }, _sum: { unreadCount: true } }) : null,
      this.prisma.notification.count({ where: { ...this.noticeScope(actor), readAt: null } }),
      this.prisma.serviceRequest.count({
        where: { tenantId, status: { in: ['open', 'in_progress'] }, ...(manager ? {} : { assigneeId: actor.id }) },
      }),
      manager ? this.prisma.importJob.count({ where: { tenantId, status: 'review' } }) : 0,
    ]);
    return { inbox: (guests?._sum.unreadCount ?? 0) + (team?._sum.unreadCount ?? 0), notifications: notices, tasks, imports };
  }

  async update(actor: Actor, patch: WorkspacePatch) {
    await this.prisma.tenant.update({ where: { id: actor.tenantId }, data: patch });
    this.events.emit(actor.tenantId, 'settings');
    return { ok: true };
  }

  async updateMe(actor: Actor, patch: MePatch) {
    await this.prisma.staff.update({ where: { id: actor.id }, data: patch });
    this.events.emit(actor.tenantId, 'team', actor.id);
    return { ok: true };
  }

  async integrations(tenantId: string) {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    return {
      telegram: {
        connected: t.tgEnabled,
        bot: t.tgBotName,
        error: t.tgError,
        group: Boolean(t.tgAdminGroupId),
        groupCode: t.tgEnabled ? t.tgLinkCode : null,
      },
      whatsapp: await this.whatsapp.status(tenantId),
      publicUrl: process.env.PUBLIC_URL?.trim().replace(/\/+$/, '') || null,
    };
  }

  testTelegram(actor: Actor) {
    return this.telegram.test(actor.tenantId, actor.language);
  }

  async notifications(actor: Actor) {
    const rows = await this.prisma.notification.findMany({ where: this.noticeScope(actor), orderBy: { createdAt: 'desc' }, take: 60 });
    return rows.map(({ tenantId: _t, staffId: _s, ...n }) => n);
  }

  async readNotifications(actor: Actor, id?: string) {
    await this.prisma.notification.updateMany({
      where: { ...this.noticeScope(actor), readAt: null, ...(id ? { id } : {}) },
      data: { readAt: new Date() },
    });
    this.events.emit(actor.tenantId, 'notifications');
    return { ok: true };
  }

  /** The whole workspace as one Excel file. */
  async exportAll(actor: Actor): Promise<Buffer> {
    const { tenantId } = actor;
    const L = (ru: string, en: string) => tr(actor.language, ru, en);
    const [units, bookings, clients, money, items, team] = await Promise.all([
      this.prisma.unit.findMany({ where: { group: { tenantId } }, include: { group: true }, orderBy: { name: 'asc' } }),
      this.prisma.booking.findMany({ where: { tenantId }, include: { unit: true }, orderBy: { startDate: 'asc' } }),
      this.prisma.client.findMany({ where: { tenantId }, orderBy: { name: 'asc' } }),
      this.prisma.transaction.findMany({ where: { tenantId }, include: { unit: true }, orderBy: { date: 'asc' } }),
      this.prisma.inventoryItem.findMany({ where: { category: { tenantId } }, include: { category: true, unit: true } }),
      this.prisma.staff.findMany({ where: { tenantId } }),
    ]);
    const book = XLSX.utils.book_new();
    const sheet = (name: string, head: string[], rows: (string | number | null | undefined)[][]) => {
      // A text that starts like a formula would be executed by Excel.
      const safe = rows.map((r) =>
        r.map((v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) && !/^\+?[\d\s()-]+$/.test(v) ? `'${v}` : (v ?? ''))),
      );
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([head, ...safe]), name);
    };
    // The titles are the ones the importer understands, so the file can be loaded back.
    sheet(
      L('Объекты', 'Properties'),
      [
        L('Название', 'Name'),
        L('Здание', 'Building'),
        L('Адрес', 'Address'),
        L('Цена за ночь', 'Base price'),
        L('Уборка', 'Cleaning fee'),
        L('Гостей', 'Max guests'),
        L('Спален', 'Bedrooms'),
        'WiFi',
        L('Пароль WiFi', 'WiFi password'),
        L('Код двери', 'Door code'),
        'Airbnb',
        'Booking',
        L('Заметки', 'Notes'),
      ],
      units.map((u) => [
        u.name,
        u.group.name,
        u.officialAddress,
        u.basePrice,
        u.cleaningFee,
        u.maxGuests,
        u.bedrooms,
        u.wifiSsid,
        u.wifiPassword,
        u.accessCodes,
        u.airbnbUrl,
        u.bookingUrl,
        u.notes,
      ]),
    );
    sheet(
      L('Брони', 'Bookings'),
      [
        L('Объект', 'Property'),
        L('Гость', 'Guest'),
        L('Телефон', 'Phone'),
        L('Заезд', 'Check in'),
        L('Выезд', 'Check out'),
        L('Сумма', 'Total'),
        L('Валюта', 'Currency'),
        L('Оплачено', 'Paid'),
        L('Комиссия', 'Commission'),
        L('Источник', 'Source'),
        L('Статус', 'Status'),
        L('Комментарий', 'Notes'),
      ],
      bookings.map((b) => [
        b.unit.name,
        b.guestName,
        b.guestPhone,
        toDay(b.startDate),
        toDay(b.endDate),
        b.price,
        b.currency,
        b.paid,
        b.commission,
        b.source,
        b.status,
        b.description,
      ]),
    );
    sheet(
      L('Гости', 'Guests'),
      [L('Имя', 'Name'), L('Телефон', 'Phone'), 'Email', L('Страна', 'Country'), L('Заметки', 'Notes')],
      clients.map((c) => [c.name, c.phoneNumber, c.email, c.country, c.notes]),
    );
    sheet(
      L('Операции', 'Transactions'),
      [
        L('Дата', 'Date'),
        L('Тип', 'Type'),
        L('Сумма', 'Amount'),
        L('Валюта', 'Currency'),
        L('Категория', 'Category'),
        L('Подкатегория', 'Subcategory'),
        L('Описание', 'Description'),
        L('Объект', 'Property'),
      ],
      money.map((t) => [
        toDay(t.date),
        t.type === 'income' ? L('Доход', 'Income') : L('Расход', 'Expense'),
        t.amount,
        t.currency,
        t.category,
        t.subCategory,
        t.description,
        t.unit?.name ?? t.property,
      ]),
    );
    sheet(
      L('Инвентарь', 'Supplies'),
      [
        L('Название', 'Item'),
        L('Категория', 'Category'),
        L('Количество', 'Quantity'),
        L('Минимум', 'Minimum'),
        L('Цена', 'Price'),
        L('Объект', 'Property'),
      ],
      items.map((i) => [i.name, i.category.name, i.quantity, i.minQuantity, i.price, i.unit?.name]),
    );
    sheet(
      L('Команда', 'Team'),
      [L('Имя', 'Name'), L('Должность', 'Role'), L('Телефон', 'Phone'), 'Email', L('Ставка', 'Pay')],
      team.map((s) => [s.name, s.role, s.phone, s.email, s.payRate]),
    );
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** Removes all records. With `account` the workspace itself disappears too. */
  async erase(actor: Actor, password: string, account: boolean) {
    const { tenantId } = actor;
    const me = await this.prisma.staff.findUniqueOrThrow({ where: { id: actor.id } });
    if (!me.password || !(await bcrypt.compare(password, me.password))) throw badRequest('Пароль неверный', 'The password is wrong');
    if (account) await Promise.all([this.telegram.disconnect(tenantId), this.whatsapp.disconnect(tenantId)]);
    const p = this.prisma;
    const units = { unit: { group: { tenantId } } };
    await p.$transaction([
      p.message.deleteMany({ where: { tenantId } }),
      p.serviceRequest.deleteMany({ where: { tenantId } }),
      p.transaction.deleteMany({ where: { tenantId } }),
      p.booking.deleteMany({ where: { tenantId } }),
      p.client.deleteMany({ where: { tenantId } }),
      p.inventoryItem.deleteMany({ where: { category: { tenantId } } }),
      p.inventoryCategory.deleteMany({ where: { tenantId } }),
      p.inventoryMovement.deleteMany({ where: { tenantId } }),
      p.channelMapping.deleteMany({ where: units }),
      p.icalConnection.deleteMany({ where: units }),
      p.unit.deleteMany({ where: { group: { tenantId } } }),
      p.portfolioGroup.deleteMany({ where: { tenantId } }),
      p.importJob.deleteMany({ where: { tenantId } }),
      p.storedFile.deleteMany({ where: { tenantId } }),
      p.notification.deleteMany({ where: { tenantId } }),
      p.assistantMessage.deleteMany({ where: { tenantId } }),
      p.aiUsage.deleteMany({ where: { tenantId } }),
      p.transactionCategory.deleteMany({ where: { tenantId } }),
      p.budget.deleteMany({ where: { tenantId } }),
      p.dayRate.deleteMany({ where: { tenantId } }),
      p.staff.deleteMany({ where: { tenantId, ...(account ? {} : { id: { not: actor.id } }) } }),
      ...(account
        ? [
            p.whatsappKey.deleteMany({ where: { tenantId } }),
            p.aiProvider.deleteMany({ where: { tenantId } }),
            p.tenant.delete({ where: { id: tenantId } }),
          ]
        : []),
    ]);
    for (const topic of ['settings', 'units', 'bookings', 'tasks', 'inbox', 'finance', 'inventory', 'imports', 'team'] as const)
      this.events.emit(tenantId, topic);
    return { ok: true };
  }
}
