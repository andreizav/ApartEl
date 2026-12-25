import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma.service';
import { CreateBookingDto, UpdateBookingDto } from './dto/create-booking.dto';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  findAll(tenantId: string) {
    return this.prisma.booking.findMany({
      where: { tenantId },
      orderBy: { startDate: 'asc' },
    });
  }

  private async ensureUnitBelongsToTenant(tenantId: string, unitId: string) {
    const unit = await this.prisma.unit.findFirst({
      where: { id: unitId, group: { tenantId } },
      select: { id: true },
    });
    if (!unit) {
      throw new NotFoundException('Unit not found in workspace');
    }
  }

  private async ensureNoOverlap(
    tenantId: string,
    unitId: string,
    start: Date,
    end: Date,
    excludeBookingId?: string,
  ) {
    const overlapping = await this.prisma.booking.findFirst({
      where: {
        tenantId,
        unitId,
        status: { not: 'cancelled' },
        ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
        AND: [{ startDate: { lt: end } }, { endDate: { gt: start } }],
      },
      select: { id: true, guestName: true },
    });
    if (overlapping) {
      throw new BadRequestException(
        'Selected dates are unavailable for this unit.',
      );
    }
  }

  async create(tenantId: string, dto: CreateBookingDto) {
    await this.ensureUnitBelongsToTenant(tenantId, dto.unitId);

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException('Invalid booking date format.');
    }
    if (start >= end) {
      throw new BadRequestException('End date must be after check-in date.');
    }

    const status = dto.status || 'confirmed';
    if (status !== 'cancelled') {
      await this.ensureNoOverlap(tenantId, dto.unitId, start, end);
    }

    const booking = await this.prisma.booking.create({
      data: {
        id: dto.id || `b-${randomUUID()}`,
        tenantId,
        unitId: dto.unitId,
        guestName: dto.guestName?.trim() || '',
        guestPhone: dto.guestPhone ?? '',
        startDate: start,
        endDate: end,
        source: dto.source || 'direct',
        status,
        price: dto.price ?? 0,
        createdAt: dto.createdAt ? new Date(dto.createdAt) : new Date(),
        assignedCleanerId: dto.assignedCleanerId || null,
        description: dto.description ?? null,
      },
    });

    this.eventEmitter.emit('booking.created', { booking, tenantId });

    return { success: true, booking };
  }

  async update(tenantId: string, id: string, dto: UpdateBookingDto) {
    const existing = await this.prisma.booking.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Booking not found');
    }

    const unitId = dto.unitId ?? existing.unitId;
    if (dto.unitId && dto.unitId !== existing.unitId) {
      await this.ensureUnitBelongsToTenant(tenantId, dto.unitId);
    }

    const start = dto.startDate ? new Date(dto.startDate) : existing.startDate;
    const end = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException('Invalid booking date format.');
    }
    if (start >= end) {
      throw new BadRequestException('End date must be after check-in date.');
    }

    const nextStatus = dto.status ?? existing.status;
    if (nextStatus !== 'cancelled') {
      await this.ensureNoOverlap(tenantId, unitId, start, end, id);
    }

    const booking = await this.prisma.booking.update({
      where: { id },
      data: {
        unitId,
        startDate: start,
        endDate: end,
        ...(dto.guestName !== undefined && { guestName: dto.guestName.trim() }),
        ...(dto.guestPhone !== undefined && { guestPhone: dto.guestPhone ?? '' }),
        ...(dto.source !== undefined && { source: dto.source }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.price !== undefined && { price: dto.price }),
        ...(dto.assignedCleanerId !== undefined && {
          assignedCleanerId: dto.assignedCleanerId || null,
        }),
        ...(dto.description !== undefined && {
          description: dto.description ?? null,
        }),
      },
    });

    return { success: true, booking };
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.prisma.booking.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Booking not found');
    }
    await this.prisma.booking.delete({ where: { id } });
    return { ok: true };
  }
}
