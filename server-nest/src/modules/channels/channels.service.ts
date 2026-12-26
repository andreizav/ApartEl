import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { IcalConnection, Tenant } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppError, badRequest, notFound, errorText } from '../../shared/app-error';
import { CryptoService } from '../../shared/crypto.service';
import { addDays, fromDay, showStay, toDay, todayIn } from '../../shared/dates';
import { EventsService } from '../../shared/events.service';
import { tr } from '../../shared/lang';
import { NotifyService } from '../../shared/notify.service';
import { PrismaService } from '../../shared/prisma.service';
import { fetchPublicText } from '../../shared/safe-fetch';
import { BookingsService } from '../bookings/bookings.service';
import { PropertiesService } from '../properties/properties.service';
import { CalendarEvent, ChannelName, channelOf, describeEvent, parseCalendar, writeCalendar } from './ical';

export interface SyncResult {
  feedId: string;
  added: number;
  moved: number;
  cancelled: number;
  error: string | null;
}

@Injectable()
export class ChannelsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChannelsService.name);
  private readonly running = new Set<string>();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly properties: PropertiesService,
    private readonly crypto: CryptoService,
    private readonly events: EventsService,
    private readonly notify: NotifyService,
  ) {}

  onModuleInit() {
    // Only workspaces where the owner switched automatic updates on are touched.
    this.timer = setInterval(() => void this.runDue(), 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async runDue() {
    try {
      const tenants = await this.prisma.tenant.findMany({ where: { syncMinutes: { gt: 0 } } });
      for (const t of tenants) {
        if (Date.now() - (t.lastSyncAt?.getTime() ?? 0) >= t.syncMinutes * 60_000) await this.syncAll(t.id);
      }
    } catch (error) {
      this.logger.warn(`Automatic calendar update failed: ${errorText(error)}`);
    }
  }

  private feeds(tenantId: string, unitId?: string) {
    return this.prisma.icalConnection.findMany({
      where: { importUrl: { not: '' }, NOT: { importUrl: null }, unit: { group: { tenantId }, ...(unitId ? { id: unitId } : {}) } },
      include: { unit: { select: { name: true } } },
      orderBy: { id: 'asc' },
    });
  }

  async list(tenantId: string, base: string) {
    const [feeds, units, tenant] = await Promise.all([
      this.feeds(tenantId),
      this.prisma.unit.findMany({ where: { group: { tenantId } }, orderBy: { name: 'asc' } }),
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
    ]);
    for (const u of units.filter((x) => !x.icalToken)) {
      u.icalToken = this.crypto.token(18);
      await this.prisma.unit.update({ where: { id: u.id }, data: { icalToken: u.icalToken } });
    }
    return {
      syncMinutes: tenant.syncMinutes,
      lastSyncAt: tenant.lastSyncAt,
      units: units.map((u) => ({
        unitId: u.id,
        exportUrl: `${base}/api/ical/${u.icalToken}.ics`,
        feeds: feeds
          .filter((f) => f.unitId === u.id)
          .map((f) => ({
            id: f.id,
            channel: f.channel,
            importUrl: f.importUrl,
            lastSyncAt: f.lastSyncAt,
            lastError: f.lastError,
            lastCount: f.lastCount,
          })),
      })),
    };
  }

  async addFeed(tenantId: string, unitId: string, rawUrl: string) {
    await this.properties.unit(tenantId, unitId);
    const importUrl = rawUrl.trim().replace(/^webcal:/i, 'https:');
    const twin = await this.prisma.icalConnection.findFirst({
      where: { importUrl, unit: { group: { tenantId } } },
      include: { unit: true },
    });
    if (twin) throw badRequest(`Этот календарь уже подключён: ${twin.unit.name}`, `This calendar is already connected: ${twin.unit.name}`);
    // The link is read before saving: a wrong one is refused at once.
    const events = await this.read(importUrl);
    const feed = await this.prisma.icalConnection.create({
      data: { id: `ical-${randomUUID()}`, unitId, importUrl, channel: channelOf(importUrl) },
    });
    const result = await this.apply(tenantId, feed, events);
    this.events.emit(tenantId, 'channels');
    return result;
  }

  async removeFeed(tenantId: string, id: string) {
    const feed = await this.prisma.icalConnection.findFirst({ where: { id, unit: { group: { tenantId } } } });
    if (!feed) throw notFound('Календарь не найден', 'Calendar not found');
    // Stays already received remain and become ordinary, editable bookings.
    await this.prisma.$transaction([
      this.prisma.booking.updateMany({ where: { feedId: id }, data: { feedId: null } }),
      this.prisma.icalConnection.delete({ where: { id } }),
    ]);
    this.events.emit(tenantId, 'channels');
    this.events.emit(tenantId, 'bookings');
    return { ok: true };
  }

  async setSchedule(tenantId: string, minutes: number) {
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { syncMinutes: minutes } });
    this.events.emit(tenantId, 'channels');
    return { ok: true };
  }

  async syncAll(tenantId: string, unitId?: string): Promise<{ results: SyncResult[] }> {
    if (this.running.has(tenantId)) return { results: [] };
    this.running.add(tenantId);
    try {
      const feeds = await this.feeds(tenantId, unitId);
      const results: SyncResult[] = [];
      for (let i = 0; i < feeds.length; i += 4) {
        const ready = await Promise.all(
          feeds.slice(i, i + 4).map(async (feed) => {
            try {
              return { feed, events: await this.read(feed.importUrl!) };
            } catch (error) {
              return { feed, error };
            }
          }),
        );
        // Written one after another, so two calendars of one property see each other's stays.
        for (const r of ready) {
          results.push(
            'events' in r && r.events ? await this.apply(tenantId, r.feed, r.events) : await this.fail(tenantId, r.feed, r.error),
          );
        }
      }
      if (!unitId) await this.prisma.tenant.update({ where: { id: tenantId }, data: { lastSyncAt: new Date() } });
      this.events.emit(tenantId, 'channels');
      return { results };
    } finally {
      this.running.delete(tenantId);
    }
  }

  private async read(url: string): Promise<CalendarEvent[]> {
    let res: Awaited<ReturnType<typeof fetchPublicText>>;
    try {
      res = await fetchPublicText(url, { headers: { accept: 'text/calendar, text/plain;q=0.9, */*;q=0.5' } });
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw badRequest('Площадка не ответила', 'The channel did not answer');
    }
    if (res.status !== 200) {
      throw badRequest(
        `Площадка ответила ошибкой ${res.status}. Проверьте ссылку.`,
        `The channel answered with error ${res.status}. Check the link.`,
      );
    }
    const events = parseCalendar(res.text);
    if (!events) throw badRequest('По ссылке нет календаря iCal (.ics)', 'There is no iCal calendar (.ics) at this link');
    return events;
  }

  private async fail(tenantId: string, feed: IcalConnection, error: unknown): Promise<SyncResult> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const text =
      error instanceof AppError ? tr(tenant.locale, error.ru, error.en) : tr(tenant.locale, 'Не удалось обновить', 'Update failed');
    await this.prisma.icalConnection.update({ where: { id: feed.id }, data: { lastError: text } });
    if (!feed.lastError) {
      await this.notify.send(tenantId, {
        kind: 'channel',
        title: tr(tenant.locale, 'Календарь не обновляется', 'A calendar stopped updating'),
        body: text,
        link: '/channels',
      });
    }
    return { feedId: feed.id, added: 0, moved: 0, cancelled: 0, error: text };
  }

  /** Brings bookings in line with one channel calendar. */
  async apply(tenantId: string, feed: IcalConnection, all: CalendarEvent[]): Promise<SyncResult> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const channel = feed.channel as ChannelName;
    const today = todayIn(tenant.timezone);
    const events = all.filter((e) => !e.cancelled && e.end > addDays(today, -60));
    const known = await this.prisma.booking.findMany({ where: { tenantId, feedId: feed.id } });
    const byUid = new Map(known.map((b) => [b.externalUid, b]));
    const seen = new Set(events.map((e) => e.uid));
    const gone = known.filter((b) => !seen.has(b.externalUid ?? '') && b.status !== 'cancelled' && toDay(b.startDate) > today);
    const result: SyncResult = { feedId: feed.id, added: 0, moved: 0, cancelled: 0, error: null };

    // A calendar that suddenly came back empty is more often a failure than mass cancellation.
    if (!events.length && gone.length >= 3 && feed.lastCount > 0) {
      const text = tr(
        tenant.locale,
        'Календарь пришёл пустым. Брони сохранены; если они правда отменены, обновите ещё раз.',
        'The calendar came back empty. Bookings were kept; update again if they were really cancelled.',
      );
      await this.prisma.icalConnection.update({ where: { id: feed.id }, data: { lastError: text, lastCount: 0, lastSyncAt: new Date() } });
      return { ...result, error: text };
    }

    for (const e of events) {
      const have = byUid.get(e.uid);
      if (have) {
        const same = toDay(have.startDate) === e.start && toDay(have.endDate) === e.end && have.status !== 'cancelled';
        if (same) continue;
        await this.prisma.$transaction(async (db) => {
          const row = await db.booking.update({
            where: { id: have.id },
            data: {
              startDate: fromDay(e.start),
              endDate: fromDay(e.end),
              ...(have.status === 'cancelled' ? { status: 'confirmed' } : {}),
            },
          });
          await this.bookings.applyEffects(db, row);
        });
        result.moved++;
        continue;
      }
      const clash = await this.bookings.findOverlap(tenantId, feed.unitId, e.start, e.end);
      const info = describeEvent(channel, e);
      if (clash && toDay(clash.startDate) === e.start && toDay(clash.endDate) === e.end) {
        // A stay typed by hand or read from a report is the same stay: from now on the channel keeps its dates.
        // Otherwise the channel is only repeating dates it received from this workspace.
        if (!clash.feedId && clash.source === String(channel) && !info.blocked) {
          await this.prisma.booking.update({
            where: { id: clash.id },
            data: { feedId: feed.id, externalUid: e.uid, externalRef: clash.externalRef ?? info.ref },
          });
        }
        continue;
      }
      if (clash && info.blocked) continue;
      const created = await this.prisma.$transaction(async (db) => {
        const row = await db.booking.create({
          data: {
            id: `b-${randomUUID()}`,
            tenantId,
            unitId: feed.unitId,
            guestName: info.guest,
            startDate: fromDay(e.start),
            endDate: fromDay(e.end),
            status: 'confirmed',
            price: 0,
            source: info.blocked ? 'blocked' : channel,
            currency: tenant.defaultCurrency,
            feedId: feed.id,
            externalUid: e.uid,
            externalRef: info.ref,
          },
        });
        await this.bookings.applyEffects(db, row);
        return row;
      });
      result.added++;
      if (clash) await this.warnDouble(tenant, feed.unitId, e);
      else if (!info.blocked && feed.lastSyncAt) await this.announce(tenant, created.unitId, e, channel);
    }

    for (const b of gone) {
      await this.prisma.$transaction(async (db) => {
        const row = await db.booking.update({ where: { id: b.id }, data: { status: 'cancelled' } });
        await this.bookings.applyEffects(db, row);
      });
      result.cancelled++;
      if (b.source !== 'blocked') {
        const unit = await this.prisma.unit.findUnique({ where: { id: b.unitId } });
        await this.notify.send(tenantId, {
          kind: 'booking',
          title: tr(tenant.locale, 'Бронь отменена на площадке', 'Booking cancelled on the channel'),
          body: `${unit?.name}: ${showStay(b.startDate, b.endDate, tenant.locale)}`,
          link: `/calendar?booking=${b.id}`,
        });
      }
    }

    await this.prisma.icalConnection.update({
      where: { id: feed.id },
      data: { lastError: null, lastCount: events.length, lastSyncAt: new Date() },
    });
    if (result.added + result.moved + result.cancelled) this.bookings.changed(tenantId);
    return result;
  }

  private async warnDouble(tenant: Tenant, unitId: string, e: CalendarEvent) {
    const unit = await this.prisma.unit.findUnique({ where: { id: unitId } });
    await this.notify.send(tenant.id, {
      kind: 'conflict',
      title: tr(tenant.locale, 'Двойная бронь!', 'Double booking!'),
      body: `${unit?.name}: ${showStay(e.start, e.end, tenant.locale)}`,
      link: `/calendar?date=${e.start}`,
    });
  }

  private async announce(tenant: Tenant, unitId: string, e: CalendarEvent, channel: ChannelName) {
    const unit = await this.prisma.unit.findUnique({ where: { id: unitId } });
    await this.notify.send(tenant.id, {
      kind: 'booking',
      title: tr(tenant.locale, `Новая бронь (${channel})`, `New booking (${channel})`),
      body: `${unit?.name}: ${showStay(e.start, e.end, tenant.locale)}`,
      link: `/calendar?date=${e.start}`,
    });
  }

  /** Public calendar of one property. `skip` leaves out stays the reading channel already has. */
  async exportCalendar(token: string, skip?: string): Promise<string> {
    const unit = await this.prisma.unit.findUnique({ where: { icalToken: token }, include: { group: { include: { tenant: true } } } });
    if (!unit) throw notFound('Календарь не найден', 'Calendar not found');
    const tenant = unit.group.tenant;
    const rows = await this.prisma.booking.findMany({
      where: {
        unitId: unit.id,
        status: { not: 'cancelled' },
        endDate: { gte: fromDay(addDays(todayIn(tenant.timezone), -1)) },
        ...(skip ? { source: { not: skip } } : {}),
      },
      orderBy: { startDate: 'asc' },
    });
    return writeCalendar(
      unit.name,
      rows.map((b) => ({ id: b.id, start: toDay(b.startDate), end: toDay(b.endDate) })),
      'Reserved',
    );
  }

  /** Name, photo and description that a listing page publishes about itself. */
  async listingPreview(rawUrl: string) {
    const channel = channelOf(rawUrl);
    if (channel === 'other')
      throw badRequest(
        'Нужна ссылка на объявление Airbnb, Booking.com или Vrbo',
        'An Airbnb, Booking.com or Vrbo listing link is required',
      );
    const clean = new URL(rawUrl);
    clean.search = '';
    clean.hash = '';
    const url = clean.toString();
    try {
      const page = await fetchPublicText(url, { headers: { accept: 'text/html', 'accept-language': 'ru,en;q=0.8' }, timeoutMs: 12_000 });
      if (page.status !== 200) throw new Error(String(page.status));
      const meta = (name: string) => {
        const tag = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i').exec(page.text)?.[0];
        return decode(/content=["']([^"']*)["']/i.exec(tag ?? '')?.[1] ?? '');
      };
      const name = meta('og:title')
        .replace(/\s*[-–|]\s*(Airbnb|Booking\.com).*$/i, '')
        .trim();
      return { channel, url, name, image: meta('og:image'), description: meta('og:description'), read: Boolean(name) };
    } catch {
      // Channels often refuse servers. The link is still useful; the name is typed by hand.
      return { channel, url, name: '', image: '', description: '', read: false };
    }
  }
}

const decode = (v: string) =>
  v
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
