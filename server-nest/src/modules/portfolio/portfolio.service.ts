import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma.service';
import { sanitizeTenant } from '../../shared/sanitize';
import {
  CreateGroupDto,
  CreateUnitDto,
  UpdateGroupDto,
  UpdateUnitDto,
} from './dto/portfolio.dto';

function parsePhotos(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

@Injectable()
export class PortfolioService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string) {
    const groups = await this.prisma.portfolioGroup.findMany({
      where: { tenantId },
      include: { units: true },
    });

    return groups.map((group) => ({
      ...group,
      units: group.units.map((unit) => ({
        ...unit,
        photos: parsePhotos(unit.photos),
      })),
    }));
  }

  async createGroup(tenantId: string, dto: CreateGroupDto) {
    const group = await this.prisma.portfolioGroup.create({
      data: {
        id: `g-${randomUUID()}`,
        tenantId,
        name: dto.name.trim(),
        expanded: true,
        isMerge: false,
      },
      include: { units: true },
    });
    return { ...group, units: [] };
  }

  async updateGroup(tenantId: string, groupId: string, dto: UpdateGroupDto) {
    const group = await this.prisma.portfolioGroup.findFirst({
      where: { id: groupId, tenantId },
    });
    if (!group) throw new NotFoundException('Group not found');

    const updated = await this.prisma.portfolioGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.expanded !== undefined && { expanded: dto.expanded }),
      },
      include: { units: true },
    });
    return {
      ...updated,
      units: updated.units.map((u) => ({ ...u, photos: parsePhotos(u.photos) })),
    };
  }

  async removeGroup(tenantId: string, groupId: string) {
    const group = await this.prisma.portfolioGroup.findFirst({
      where: { id: groupId, tenantId },
      include: { units: { select: { id: true } } },
    });
    if (!group) throw new NotFoundException('Group not found');
    if (group.units.length > 0) {
      throw new BadRequestException(
        'Cannot delete a group that still contains units',
      );
    }
    await this.prisma.portfolioGroup.delete({ where: { id: groupId } });
    return { ok: true };
  }

  async createUnit(tenantId: string, dto: CreateUnitDto) {
    const group = await this.prisma.portfolioGroup.findFirst({
      where: { id: dto.groupId, tenantId },
      select: { id: true },
    });
    if (!group) throw new NotFoundException('Group not found');

    const unit = await this.prisma.unit.create({
      data: {
        id: `u-${randomUUID()}`,
        groupId: dto.groupId,
        name: dto.name.trim(),
        internalName: dto.internalName?.trim() || dto.name.trim(),
        officialAddress: dto.officialAddress ?? '',
        basePrice: dto.basePrice ?? 0,
        cleaningFee: dto.cleaningFee ?? 0,
        wifiSsid: dto.wifiSsid ?? '',
        wifiPassword: dto.wifiPassword ?? '',
        accessCodes: dto.accessCodes ?? '',
        status: dto.status ?? 'Active',
        assignedCleanerId: dto.assignedCleanerId || null,
        airbnbListingId: dto.airbnbListingId ?? '',
        bookingListingId: dto.bookingListingId ?? '',
        photos: JSON.stringify(dto.photos ?? []),
      },
    });
    return { ...unit, photos: parsePhotos(unit.photos) };
  }

  async updateUnit(tenantId: string, unitId: string, dto: UpdateUnitDto) {
    const existing = await this.prisma.unit.findFirst({
      where: { id: unitId, group: { tenantId } },
    });
    if (!existing) throw new NotFoundException('Unit not found');

    if (dto.groupId && dto.groupId !== existing.groupId) {
      const targetGroup = await this.prisma.portfolioGroup.findFirst({
        where: { id: dto.groupId, tenantId },
        select: { id: true },
      });
      if (!targetGroup) throw new NotFoundException('Target group not found');
    }

    const updated = await this.prisma.unit.update({
      where: { id: unitId },
      data: {
        ...(dto.groupId !== undefined && { groupId: dto.groupId }),
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.internalName !== undefined && { internalName: dto.internalName }),
        ...(dto.officialAddress !== undefined && { officialAddress: dto.officialAddress }),
        ...(dto.basePrice !== undefined && { basePrice: dto.basePrice }),
        ...(dto.cleaningFee !== undefined && { cleaningFee: dto.cleaningFee }),
        ...(dto.wifiSsid !== undefined && { wifiSsid: dto.wifiSsid }),
        ...(dto.wifiPassword !== undefined && { wifiPassword: dto.wifiPassword }),
        ...(dto.accessCodes !== undefined && { accessCodes: dto.accessCodes }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.assignedCleanerId !== undefined && {
          assignedCleanerId: dto.assignedCleanerId || null,
        }),
        ...(dto.airbnbListingId !== undefined && { airbnbListingId: dto.airbnbListingId }),
        ...(dto.bookingListingId !== undefined && { bookingListingId: dto.bookingListingId }),
        ...(dto.photos !== undefined && { photos: JSON.stringify(dto.photos) }),
      },
    });
    return { ...updated, photos: parsePhotos(updated.photos) };
  }

  async update(tenantId: string, portfolio: any[]) {
    if (!Array.isArray(portfolio)) {
      throw new BadRequestException('portfolio must be an array');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const group of portfolio) {
        if (!group?.id || !group?.name) {
          throw new BadRequestException('Each group requires id and name');
        }
        const existingGroup = await tx.portfolioGroup.findUnique({
          where: { id: group.id },
          select: { tenantId: true },
        });
        if (existingGroup && existingGroup.tenantId !== tenantId) {
          throw new ForbiddenException('Group belongs to another workspace');
        }

        await tx.portfolioGroup.upsert({
          where: { id: group.id },
          update: {
            name: group.name,
            expanded: group.expanded ?? true,
            isMerge: group.isMerge ?? false,
          },
          create: {
            id: group.id,
            tenantId,
            name: group.name,
            expanded: group.expanded ?? true,
            isMerge: group.isMerge ?? false,
          },
        });

        for (const u of group.units || []) {
          if (!u?.id || !u?.name) continue;
          const existingUnit = await tx.unit.findUnique({
            where: { id: u.id },
            include: { group: { select: { tenantId: true } } },
          });
          if (existingUnit && existingUnit.group.tenantId !== tenantId) {
            throw new ForbiddenException('Unit belongs to another workspace');
          }

          await tx.unit.upsert({
            where: { id: u.id },
            update: {
              groupId: group.id,
              name: u.name,
              internalName: u.internalName,
              officialAddress: u.officialAddress,
              basePrice: u.basePrice ?? 0,
              cleaningFee: u.cleaningFee ?? 0,
              wifiSsid: u.wifiSsid,
              wifiPassword: u.wifiPassword,
              accessCodes: u.accessCodes,
              status: u.status ?? 'Active',
              assignedCleanerId: u.assignedCleanerId || null,
              airbnbListingId: u.airbnbListingId,
              bookingListingId: u.bookingListingId,
              photos: u.photos ? JSON.stringify(u.photos) : '[]',
            },
            create: {
              id: u.id,
              groupId: group.id,
              name: u.name,
              internalName: u.internalName,
              officialAddress: u.officialAddress,
              basePrice: u.basePrice ?? 0,
              cleaningFee: u.cleaningFee ?? 0,
              wifiSsid: u.wifiSsid,
              wifiPassword: u.wifiPassword,
              accessCodes: u.accessCodes,
              status: u.status ?? 'Active',
              assignedCleanerId: u.assignedCleanerId || null,
              airbnbListingId: u.airbnbListingId,
              bookingListingId: u.bookingListingId,
              photos: u.photos ? JSON.stringify(u.photos) : '[]',
            },
          });
        }
      }
    });

    return this.findAll(tenantId);
  }

  async removeUnit(tenantId: string, unitId: string) {
    const unit = await this.prisma.unit.findUnique({
      where: { id: unitId },
      include: { group: true },
    });
    if (!unit || unit.group.tenantId !== tenantId) {
      throw new NotFoundException('Unit not found');
    }

    await this.prisma.$transaction(async (tx) => {
      // Preserve financial & request history by detaching unitId instead of wiping records.
      await tx.transaction.updateMany({
        where: { tenantId, unitId },
        data: { unitId: null },
      });
      await tx.serviceRequest.updateMany({
        where: { tenantId, unitId },
        data: { unitId: null },
      });
      await tx.inventoryItem.deleteMany({ where: { unitId } });
      await tx.booking.deleteMany({ where: { tenantId, unitId } });
      await tx.channelMapping.deleteMany({ where: { unitId } });
      await tx.icalConnection.deleteMany({ where: { unitId } });
      await tx.unit.delete({ where: { id: unitId } });

      const group = await tx.portfolioGroup.findUnique({
        where: { id: unit.groupId },
        include: { units: { select: { id: true } } },
      });
      if (group && group.isMerge && group.units.length === 0) {
        await tx.portfolioGroup.delete({ where: { id: group.id } });
      }
    });

    const updatedTenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    return {
      ok: true,
      tenant: updatedTenant ? sanitizeTenant(updatedTenant) : null,
    };
  }
}
