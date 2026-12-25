import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma.service';
import { CreateClientDto, UpdateClientDto } from './dto/client.dto';

function parseAttachment(raw: string | null) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string) {
    const clients = await this.prisma.client.findMany({
      where: { tenantId },
      include: { messages: { orderBy: { timestamp: 'asc' } } },
      orderBy: { lastActive: 'desc' },
    });
    return clients.map((c) => ({
      ...c,
      messages: c.messages.map((m) => ({
        ...m,
        attachment: parseAttachment(m.attachment),
      })),
    }));
  }

  private async findByIdOrPhone(tenantId: string, identifier: string) {
    const decoded = decodeURIComponent(identifier);
    return this.prisma.client.findFirst({
      where: {
        tenantId,
        OR: [{ id: decoded }, { phoneNumber: decoded }],
      },
    });
  }

  async create(tenantId: string, dto: CreateClientDto) {
    const phone = dto.phoneNumber?.trim();
    if (!phone) throw new ConflictException('phoneNumber required');

    const existing = await this.prisma.client.findFirst({
      where: { tenantId, phoneNumber: phone },
    });

    const data = {
      tenantId,
      phoneNumber: phone,
      name: dto.name.trim(),
      email: dto.email ?? '',
      address: dto.address ?? '',
      country: dto.country ?? '',
      avatar: dto.avatar ?? '',
      platform: dto.platform ?? 'direct',
      platformId: dto.platformId ?? null,
      status: dto.status ?? 'New',
      lastActive: new Date(),
      unreadCount: dto.unreadCount ?? 0,
      previousBookings: dto.previousBookings ?? 0,
    };

    const record = existing
      ? await this.prisma.client.update({
          where: { id: existing.id },
          data,
          include: { messages: { orderBy: { timestamp: 'asc' } } },
        })
      : await this.prisma.client.create({
          data: {
            id: dto.id || `c-${randomUUID()}`,
            createdAt: new Date(),
            online: false,
            ...data,
          },
          include: { messages: true },
        });

    return {
      ...record,
      messages: record.messages.map((m) => ({
        ...m,
        attachment: parseAttachment(m.attachment),
      })),
    };
  }

  async update(tenantId: string, idOrPhone: string, dto: UpdateClientDto) {
    const client = await this.findByIdOrPhone(tenantId, idOrPhone);
    if (!client) throw new NotFoundException('Client not found');

    const updated = await this.prisma.client.update({
      where: { id: client.id },
      data: {
        ...(dto.phoneNumber !== undefined && { phoneNumber: dto.phoneNumber.trim() }),
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.country !== undefined && { country: dto.country }),
        ...(dto.avatar !== undefined && { avatar: dto.avatar }),
        ...(dto.platform !== undefined && { platform: dto.platform }),
        ...(dto.platformId !== undefined && { platformId: dto.platformId }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.unreadCount !== undefined && { unreadCount: dto.unreadCount }),
        ...(dto.previousBookings !== undefined && {
          previousBookings: dto.previousBookings,
        }),
      },
      include: { messages: { orderBy: { timestamp: 'asc' } } },
    });

    return {
      ...updated,
      messages: updated.messages.map((m) => ({
        ...m,
        attachment: parseAttachment(m.attachment),
      })),
    };
  }

  async markRead(tenantId: string, idOrPhone: string) {
    const client = await this.findByIdOrPhone(tenantId, idOrPhone);
    if (!client) throw new NotFoundException('Client not found');
    await this.prisma.client.update({
      where: { id: client.id },
      data: { unreadCount: 0 },
    });
    return { ok: true };
  }

  async remove(tenantId: string, idOrPhone: string) {
    const client = await this.findByIdOrPhone(tenantId, idOrPhone);
    if (!client) throw new NotFoundException('Client not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.message.deleteMany({ where: { clientId: client.id } });
      await tx.client.delete({ where: { id: client.id } });
    });
    return { ok: true };
  }
}
