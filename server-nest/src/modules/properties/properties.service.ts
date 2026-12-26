import { Injectable } from '@nestjs/common';
import type { Unit } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { badRequest, notFound } from '../../shared/app-error';
import { EventsService } from '../../shared/events.service';
import { FilesService } from '../../shared/files.service';
import { parseJson } from '../../shared/json';
import { PrismaService } from '../../shared/prisma.service';
import { zMoney, zName, zRef, zText } from '../../shared/zod';

export const UnitInput = z.object({
  groupId: z.string().max(80).optional(),
  /** Building or complex by name: found or created. */
  groupName: zText(160).optional(),
  name: zName,
  officialAddress: zText(300).optional(),
  basePrice: zMoney.optional(),
  cleaningFee: zMoney.optional(),
  maxGuests: z.coerce.number().int().min(0).max(100).nullish(),
  bedrooms: z.coerce.number().int().min(0).max(50).nullish(),
  wifiSsid: zText(100).optional(),
  wifiPassword: zText(100).optional(),
  accessCodes: zText(500).optional(),
  checkInInfo: zText(4000).optional(),
  houseRules: zText(4000).optional(),
  description: zText(6000).optional(),
  notes: zText(4000).optional(),
  aliases: zText(1000).optional(),
  status: z.enum(['Active', 'Maintenance', 'Archived', 'Office']).optional(),
  assignedCleanerId: zRef.optional(),
  airbnbUrl: zText(500).optional(),
  bookingUrl: zText(500).optional(),
  photos: z.array(z.string().max(8_000_000)).max(40).optional(),
});
export type UnitInput = z.infer<typeof UnitInput>;
export const UnitPatch = UnitInput.partial();
export type UnitPatch = z.infer<typeof UnitPatch>;

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly events: EventsService,
  ) {}

  view(unit: Unit) {
    const { icalToken: _t, internalName: _i, photos, ...rest } = unit;
    return { ...rest, photos: this.files.photoLinks(parseJson<string[]>(photos, [])) };
  }

  async list(tenantId: string) {
    const groups = await this.prisma.portfolioGroup.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
      include: { units: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
    });
    return groups.map((g) => ({ id: g.id, name: g.name, units: g.units.map((u) => this.view(u)) }));
  }

  async unit(tenantId: string, id: string): Promise<Unit> {
    const unit = await this.prisma.unit.findFirst({ where: { id, group: { tenantId } } });
    if (!unit) throw notFound('Объект не найден', 'Property not found');
    return unit;
  }

  async resolveGroup(tenantId: string, input: { groupId?: string; groupName?: string }): Promise<string> {
    if (input.groupId) {
      const group = await this.prisma.portfolioGroup.findFirst({ where: { id: input.groupId, tenantId } });
      if (!group) throw notFound('Группа не найдена', 'Group not found');
      return group.id;
    }
    const wanted = input.groupName?.trim();
    const existing = await this.prisma.portfolioGroup.findFirst({
      where: { tenantId, ...(wanted ? { name: { equals: wanted, mode: 'insensitive' as const } } : {}) },
      orderBy: { name: 'asc' },
    });
    if (existing) return existing.id;
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const created = await this.prisma.portfolioGroup.create({
      data: { id: `g-${randomUUID()}`, tenantId, name: wanted || (tenant.locale === 'en' ? 'My properties' : 'Мои объекты') },
    });
    return created.id;
  }

  private async checkCleaner(tenantId: string, id: string | null | undefined) {
    if (!id) return;
    if (!(await this.prisma.staff.findFirst({ where: { id, tenantId }, select: { id: true } }))) {
      throw badRequest('Сотрудник не найден', 'Team member not found');
    }
  }

  async createUnit(tenantId: string, input: UnitInput): Promise<Unit> {
    await this.checkCleaner(tenantId, input.assignedCleanerId);
    const { groupId, groupName, photos, ...data } = input;
    const unit = await this.prisma.unit.create({
      data: {
        id: `u-${randomUUID()}`,
        status: 'Active',
        ...data,
        photos: JSON.stringify(photos ?? []),
        groupId: await this.resolveGroup(tenantId, { groupId, groupName }),
      },
    });
    this.events.emit(tenantId, 'units', unit.id);
    return unit;
  }

  /** Many similar apartments at once: «Аркадия 1…20». */
  async createMany(tenantId: string, names: string[], common: Omit<UnitInput, 'name'>) {
    const groupId = await this.resolveGroup(tenantId, common);
    const have = await this.prisma.unit.findMany({ where: { groupId }, select: { name: true } });
    const taken = new Set(have.map((u) => u.name.toLowerCase()));
    const fresh = [...new Set(names.map((n) => n.trim()).filter(Boolean))].filter((n) => !taken.has(n.toLowerCase()));
    if (!fresh.length) throw badRequest('Все эти объекты уже есть', 'All of these properties already exist');
    const { groupId: _g, groupName: _n, photos: _p, ...data } = common;
    await this.prisma.unit.createMany({
      data: fresh.map((name, i) => ({
        id: `u-${randomUUID()}`,
        groupId,
        name,
        status: 'Active',
        sortOrder: have.length + i,
        ...data,
      })),
    });
    this.events.emit(tenantId, 'units');
    return { created: fresh.length, skipped: names.length - fresh.length };
  }

  async updateUnit(tenantId: string, id: string, input: UnitPatch) {
    await this.unit(tenantId, id);
    await this.checkCleaner(tenantId, input.assignedCleanerId);
    const { groupId, groupName, photos, ...data } = input;
    const unit = await this.prisma.unit.update({
      where: { id },
      data: {
        ...data,
        ...(photos ? { photos: JSON.stringify(photos) } : {}),
        ...(groupId || groupName ? { groupId: await this.resolveGroup(tenantId, { groupId, groupName }) } : {}),
      },
    });
    await this.dropEmptyGroups(tenantId);
    this.events.emit(tenantId, 'units', id);
    return this.view(unit);
  }

  /** What would disappear together with the property. */
  async impact(tenantId: string, id: string) {
    await this.unit(tenantId, id);
    const [bookings, items, feeds] = await Promise.all([
      this.prisma.booking.count({ where: { unitId: id } }),
      this.prisma.inventoryItem.count({ where: { unitId: id } }),
      this.prisma.icalConnection.count({ where: { unitId: id } }),
    ]);
    return { bookings, items, feeds };
  }

  async removeUnit(tenantId: string, id: string) {
    await this.unit(tenantId, id);
    // Money and task history stay in the workspace without the property link.
    await this.prisma.$transaction([
      this.prisma.transaction.updateMany({ where: { tenantId, unitId: id }, data: { unitId: null } }),
      this.prisma.serviceRequest.updateMany({ where: { tenantId, unitId: id }, data: { unitId: null } }),
      this.prisma.inventoryItem.updateMany({ where: { unitId: id }, data: { unitId: null } }),
      this.prisma.channelMapping.deleteMany({ where: { unitId: id } }),
      this.prisma.icalConnection.deleteMany({ where: { unitId: id } }),
      this.prisma.booking.deleteMany({ where: { tenantId, unitId: id } }),
      this.prisma.unit.delete({ where: { id } }),
    ]);
    await this.dropEmptyGroups(tenantId);
    this.events.emit(tenantId, 'units', id);
    return { ok: true };
  }

  async renameGroup(tenantId: string, id: string, name: string) {
    const { count } = await this.prisma.portfolioGroup.updateMany({ where: { id, tenantId }, data: { name } });
    if (!count) throw notFound('Группа не найдена', 'Group not found');
    this.events.emit(tenantId, 'units');
    return { ok: true };
  }

  private dropEmptyGroups(tenantId: string) {
    return this.prisma.portfolioGroup.deleteMany({ where: { tenantId, units: { none: {} }, transactions: { none: {} } } });
  }
}
