import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma.service';
import { CreateRequestDto, UpdateRequestDto } from './dto/request.dto';

export interface RequestFilters {
  status?: string;
  type?: string;
  assigneeId?: string;
  unitId?: string;
}

@Injectable()
export class RequestsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(tenantId: string, filters: RequestFilters = {}) {
    return this.prisma.serviceRequest.findMany({
      where: {
        tenantId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
        ...(filters.unitId ? { unitId: filters.unitId } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  private async validateReferences(
    tenantId: string,
    refs: {
      unitId?: string | null;
      bookingId?: string | null;
      clientId?: string | null;
      assigneeId?: string | null;
    },
  ) {
    if (refs.unitId) {
      const unit = await this.prisma.unit.findFirst({
        where: { id: refs.unitId, group: { tenantId } },
        select: { id: true },
      });
      if (!unit) throw new BadRequestException('Referenced unit not found');
    }
    if (refs.bookingId) {
      const booking = await this.prisma.booking.findFirst({
        where: { id: refs.bookingId, tenantId },
        select: { id: true },
      });
      if (!booking) throw new BadRequestException('Referenced booking not found');
    }
    if (refs.clientId) {
      const client = await this.prisma.client.findFirst({
        where: { id: refs.clientId, tenantId },
        select: { id: true },
      });
      if (!client) throw new BadRequestException('Referenced client not found');
    }
    if (refs.assigneeId) {
      const staff = await this.prisma.staff.findFirst({
        where: { id: refs.assigneeId, tenantId },
        select: { id: true },
      });
      if (!staff) throw new BadRequestException('Referenced staff member not found');
    }
  }

  async create(tenantId: string, dto: CreateRequestDto) {
    await this.validateReferences(tenantId, dto);

    const status = dto.status ?? 'open';
    const type = dto.type ?? 'inquiry';

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.serviceRequest.create({
        data: {
          tenantId,
          title: dto.title.trim(),
          description: dto.description?.trim() ?? null,
          type,
          status,
          priority: dto.priority ?? 'normal',
          source: dto.source ?? 'manual',
          unitId: dto.unitId || null,
          bookingId: dto.bookingId || null,
          clientId: dto.clientId || null,
          assigneeId: dto.assigneeId || null,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          resolvedAt: status === 'resolved' ? new Date() : null,
        },
      });

      if (type === 'cleaning' && dto.bookingId && dto.assigneeId) {
        await tx.booking.update({
          where: { id: dto.bookingId },
          data: { assignedCleanerId: dto.assigneeId },
        });
      }

      return created;
    });
  }

  async update(tenantId: string, id: string, dto: UpdateRequestDto) {
    const existing = await this.prisma.serviceRequest.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Request not found');
    }

    await this.validateReferences(tenantId, dto);

    const nextStatus = dto.status ?? existing.status;
    let resolvedAt: Date | null | undefined;
    if (dto.status !== undefined) {
      if (nextStatus === 'resolved' && !existing.resolvedAt) {
        resolvedAt = new Date();
      } else if (nextStatus !== 'resolved' && existing.resolvedAt) {
        resolvedAt = null;
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.serviceRequest.update({
        where: { id },
        data: {
          ...(dto.title !== undefined && { title: dto.title.trim() }),
          ...(dto.description !== undefined && {
            description: dto.description ? dto.description.trim() : null,
          }),
          ...(dto.type !== undefined && { type: dto.type }),
          ...(dto.status !== undefined && { status: dto.status }),
          ...(dto.priority !== undefined && { priority: dto.priority }),
          ...(dto.unitId !== undefined && { unitId: dto.unitId || null }),
          ...(dto.bookingId !== undefined && { bookingId: dto.bookingId || null }),
          ...(dto.clientId !== undefined && { clientId: dto.clientId || null }),
          ...(dto.assigneeId !== undefined && { assigneeId: dto.assigneeId || null }),
          ...(dto.dueDate !== undefined && {
            dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          }),
          ...(resolvedAt !== undefined && { resolvedAt }),
        },
      });

      const effectiveType = updated.type;
      if (
        effectiveType === 'cleaning' &&
        updated.bookingId &&
        updated.assigneeId &&
        (dto.assigneeId !== undefined || dto.bookingId !== undefined)
      ) {
        await tx.booking.update({
          where: { id: updated.bookingId },
          data: { assignedCleanerId: updated.assigneeId },
        });
      }

      return updated;
    });
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.prisma.serviceRequest.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Request not found');
    }
    await this.prisma.serviceRequest.delete({ where: { id } });
    return { ok: true };
  }
}
