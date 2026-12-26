import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Booking, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../../shared/app-error';
import { fromDay, showStay, toDay, zonedTime } from '../../shared/dates';
import { EventsService } from '../../shared/events.service';
import { round2 } from '../../shared/json';
import { tr } from '../../shared/lang';
import { PrismaService } from '../../shared/prisma.service';
import { zCurrency, zDay, zId, zMoney, zText } from '../../shared/zod';

export const SOURCES = ['direct', 'airbnb', 'booking', 'vrbo', 'expedia', 'other', 'blocked'] as const;
export const STATUSES = ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled'] as const;

export const BookingInput = z.object({
  unitId: zId,
  startDate: zDay,
  endDate: zDay,
  guestName: zText(160).default(''),
  guestPhone: zText(60).nullish(),
  guests: z.coerce.number().int().min(0).max(100).nullish(),
  source: z.enum(SOURCES).default('direct'),
  status: z.enum(STATUSES).default('confirmed'),
  price: zMoney.default(0),
  currency: zCurrency.optional(),
  commission: zMoney.default(0),
  paid: zMoney.default(0),
  description: zText(4000).nullish(),
  externalRef: zText(120).nullish(),
});
export type BookingInput = z.infer<typeof BookingInput>;
/** `BookingInput.partial()` would re-apply defaults and wipe fields that were not sent. */
export const BookingPatch = z
  .object({
    unitId: zId,
    startDate: zDay,
    endDate: zDay,
    guestName: zText(160),
    guestPhone: zText(60).nullable(),
    guests: z.coerce.number().int().min(0).max(100).nullable(),
    source: z.enum(SOURCES),
    status: z.enum(STATUSES),
    price: zMoney,
    currency: zCurrency,
    commission: zMoney,
    paid: zMoney,
    description: zText(4000).nullable(),
    externalRef: zText(120).nullable(),
  })
  .partial();
export type BookingPatch = z.infer<typeof BookingPatch>;

type Db = Prisma.TransactionClient;

export const phoneDigits = (v: string | null | undefined): string => (v ?? '').replace(/\D/g, '');

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly bus: EventEmitter2,
  ) {}

  view(b: Booking) {
    const { assignedCleanerId: _c, tenantId: _t, importId: _i, ...rest } = b;
    return { ...rest, startDate: toDay(b.startDate), endDate: toDay(b.endDate) };
  }

  async list(tenantId: string, q: { from?: string; to?: string; unitId?: string; clientId?: string }) {
    const rows = await this.prisma.booking.findMany({
      where: {
        tenantId,
        ...(q.unitId ? { unitId: q.unitId } : {}),
        ...(q.clientId ? { clientId: q.clientId } : {}),
        ...(q.from ? { endDate: { gte: fromDay(q.from) } } : {}),
        ...(q.to ? { startDate: { lte: fromDay(q.to) } } : {}),
      },
      orderBy: { startDate: 'asc' },
      take: 5000,
    });
    return rows.map((b) => this.view(b));
  }

  findOverlap(tenantId: string, unitId: string, start: string, end: string, exceptId?: string, db: Db = this.prisma) {
    return db.booking.findFirst({
      where: {
        tenantId,
        unitId,
        status: { not: 'cancelled' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
        startDate: { lt: fromDay(end) },
        endDate: { gt: fromDay(start) },
      },
    });
  }

  private async assertFree(db: Db, tenantId: string, unitId: string, start: string, end: string, exceptId?: string) {
    if (start >= end) throw badRequest('Дата выезда должна быть позже заезда', 'Check-out must be after check-in');
    // Two people saving the same dates at once must not both succeed.
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${unitId}))`;
    const other = await this.findOverlap(tenantId, unitId, start, end, exceptId, db);
    if (other) {
      throw conflict(
        `Даты заняты: ${other.guestName || 'закрыто'}, ${showStay(other.startDate, other.endDate, 'ru')}`,
        `Dates are taken: ${other.guestName || 'closed'}, ${showStay(other.startDate, other.endDate, 'en')}`,
      );
    }
  }

  async create(tenantId: string, input: BookingInput, extra: Partial<Prisma.BookingUncheckedCreateInput> = {}) {
    const unit = await this.prisma.unit.findFirst({ where: { id: input.unitId, group: { tenantId } } });
    if (!unit) throw notFound('Объект не найден', 'Property not found');
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const booking = await this.prisma.$transaction(async (db) => {
      if (input.status !== 'cancelled') {
        await this.assertFree(db, tenantId, input.unitId, input.startDate, input.endDate);
      }
      const row = await db.booking.create({
        data: {
          ...input,
          id: `b-${randomUUID()}`,
          tenantId,
          currency: input.currency ?? tenant.defaultCurrency,
          startDate: fromDay(input.startDate),
          endDate: fromDay(input.endDate),
          clientId: await this.linkClient(db, tenantId, input),
          ...extra,
        },
      });
      await this.applyEffects(db, row);
      return row;
    });
    this.changed(tenantId, booking.id);
    if (booking.source !== 'blocked') this.bus.emit('booking.created', { tenantId, bookingId: booking.id });
    return this.view(booking);
  }

  async update(tenantId: string, id: string, patch: BookingPatch) {
    const before = await this.prisma.booking.findFirst({ where: { id, tenantId } });
    if (!before) throw notFound('Бронь не найдена', 'Booking not found');
    if (patch.unitId && patch.unitId !== before.unitId) {
      const unit = await this.prisma.unit.findFirst({ where: { id: patch.unitId, group: { tenantId } } });
      if (!unit) throw notFound('Объект не найден', 'Property not found');
    }
    const next = {
      unitId: patch.unitId ?? before.unitId,
      start: patch.startDate ?? toDay(before.startDate),
      end: patch.endDate ?? toDay(before.endDate),
      status: patch.status ?? before.status,
    };
    const moved =
      next.unitId !== before.unitId ||
      next.start !== toDay(before.startDate) ||
      next.end !== toDay(before.endDate) ||
      (before.status === 'cancelled' && next.status !== 'cancelled');
    const booking = await this.prisma.$transaction(async (db) => {
      if (moved && next.status !== 'cancelled') {
        await this.assertFree(db, tenantId, next.unitId, next.start, next.end, id);
      }
      const { startDate, endDate, ...rest } = patch;
      const guestChanged = patch.guestName !== undefined || patch.guestPhone !== undefined;
      const row = await db.booking.update({
        where: { id },
        data: {
          ...rest,
          ...(startDate ? { startDate: fromDay(startDate) } : {}),
          ...(endDate ? { endDate: fromDay(endDate) } : {}),
          ...(guestChanged && !before.clientId
            ? {
                clientId: await this.linkClient(db, tenantId, {
                  guestName: patch.guestName ?? before.guestName,
                  guestPhone: patch.guestPhone ?? before.guestPhone,
                  source: patch.source ?? before.source,
                }),
              }
            : {}),
        },
      });
      await this.applyEffects(db, row);
      return row;
    });
    this.changed(tenantId, id);
    return this.view(booking);
  }

  async remove(tenantId: string, id: string) {
    const row = await this.prisma.booking.findFirst({ where: { id, tenantId } });
    if (!row) throw notFound('Бронь не найдена', 'Booking not found');
    if (row.feedId) {
      throw conflict(
        'Эта бронь пришла с площадки. Отмените её там, и она исчезнет здесь при обновлении.',
        'This booking came from a channel. Cancel it there and it will disappear here after an update.',
      );
    }
    await this.prisma.$transaction(async (db) => {
      await this.clearEffects(db, id);
      await db.booking.delete({ where: { id } });
    });
    this.changed(tenantId, id);
    return { ok: true };
  }

  changed(tenantId: string, id?: string) {
    for (const topic of ['bookings', 'tasks', 'finance'] as const) this.events.emit(tenantId, topic, id);
  }

  /** Ties the stay to a guest card: the same phone number means the same guest. */
  async linkClient(
    db: Db,
    tenantId: string,
    input: { guestName?: string | null; guestPhone?: string | null; source: string },
    importId: string | null = null,
  ): Promise<string | null> {
    const digits = phoneDigits(input.guestPhone);
    if (input.source === 'blocked' || digits.length < 7) return null;
    const candidates = await db.client.findMany({
      where: { tenantId, phoneNumber: { not: null } },
      select: { id: true, phoneNumber: true },
    });
    const found = candidates.find((c) => {
      const have = phoneDigits(c.phoneNumber);
      return have.length >= 7 && (have === digits || (have.length >= 9 && digits.length >= 9 && have.slice(-9) === digits.slice(-9)));
    });
    if (found) return found.id;
    const created = await db.client.create({
      data: {
        tenantId,
        importId,
        name: input.guestName?.trim() || input.guestPhone!.trim(),
        phoneNumber: input.guestPhone!.trim(),
        platform: 'direct',
        status: 'New',
        lastActive: new Date(),
      },
    });
    return created.id;
  }

  private clearEffects(db: Db, bookingId: string) {
    return Promise.all([
      db.serviceRequest.deleteMany({ where: { autoKey: `clean:${bookingId}`, status: 'open' } }),
      db.transaction.deleteMany({ where: { sourceRef: { in: [`booking:${bookingId}`, `commission:${bookingId}`] } } }),
    ]);
  }

  /**
   * Keeps the check-out cleaning and the income record in step with the stay.
   * An imported stay only gets an income record when the person asked for it, because
   * the same ledger often lists that money separately.
   */
  async applyEffects(db: Db, b: Booking, createIncome = !b.importId): Promise<void> {
    if (b.status === 'cancelled' || b.source === 'blocked') {
      await this.clearEffects(db, b.id);
      return;
    }
    const [tenant, unit] = await Promise.all([
      db.tenant.findUniqueOrThrow({ where: { id: b.tenantId } }),
      db.unit.findUniqueOrThrow({ where: { id: b.unitId } }),
    ]);
    const lang = tenant.locale;

    if (tenant.autoCleaning) {
      const dueDate = zonedTime(toDay(b.endDate), tenant.checkOutTime, tenant.timezone);
      const task = await db.serviceRequest.findUnique({ where: { autoKey: `clean:${b.id}` } });
      if (task) {
        await db.serviceRequest.update({
          where: { id: task.id },
          data: {
            unitId: b.unitId,
            ...(task.status === 'open' ? { dueDate, ...(task.unitId !== b.unitId ? { assigneeId: unit.assignedCleanerId } : {}) } : {}),
          },
        });
      } else if (dueDate.getTime() > Date.now() - 86_400_000) {
        // Stays that ended long ago need no cleaning.
        const cleaner =
          !unit.cleaningFee && unit.assignedCleanerId ? await db.staff.findUnique({ where: { id: unit.assignedCleanerId } }) : null;
        await db.serviceRequest.create({
          data: {
            tenantId: b.tenantId,
            type: 'cleaning',
            source: 'booking',
            autoKey: `clean:${b.id}`,
            title: tr(lang, 'Уборка после выезда', 'Check-out cleaning'),
            unitId: b.unitId,
            bookingId: b.id,
            dueDate,
            assigneeId: unit.assignedCleanerId,
            cost: unit.cleaningFee || cleaner?.payRate || null,
            checklist: JSON.stringify(
              tenant.cleaningChecklist
                .split('\n')
                .map((line) => line.trim().slice(0, 200))
                .filter(Boolean)
                .slice(0, 60)
                .map((text) => ({ text, done: false })),
            ),
          },
        });
      }
    }

    if (tenant.autoIncome) {
      const currency = b.currency ?? tenant.defaultCurrency;
      const guest = b.guestName || tr(lang, 'Гость', 'Guest');
      const rows = [
        { ref: `booking:${b.id}`, type: 'income', amount: round2(b.price), category: tr(lang, 'Проживание', 'Accommodation') },
        {
          ref: `commission:${b.id}`,
          type: 'expense',
          amount: round2(b.commission),
          category: tr(lang, 'Комиссия площадки', 'Channel commission'),
        },
      ];
      for (const r of rows) {
        const data = {
          tenantId: b.tenantId,
          date: b.startDate,
          type: r.type,
          amount: r.amount,
          currency,
          category: r.category,
          subCategory: b.source,
          description: `${guest}, ${showStay(b.startDate, b.endDate, lang)}`,
          property: unit.name,
          unitId: b.unitId,
          bookingId: b.id,
          source: 'booking',
        };
        if (r.amount > 0 && !createIncome) await db.transaction.updateMany({ where: { sourceRef: r.ref }, data });
        else if (r.amount > 0) {
          await db.transaction.upsert({
            where: { sourceRef: r.ref },
            update: data,
            create: { ...data, id: `tx-${randomUUID()}`, sourceRef: r.ref },
          });
        } else {
          await db.transaction.deleteMany({ where: { sourceRef: r.ref } });
        }
      }
    }
  }
}
