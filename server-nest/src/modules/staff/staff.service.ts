import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma.service';
import { sanitizeStaff } from '../../shared/sanitize';
import { CreateStaffDto, UpdateStaffDto } from './dto/staff.dto';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string) {
    const rows = await this.prisma.staff.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });
    return rows.map((s) => sanitizeStaff(s));
  }

  async create(tenantId: string, dto: CreateStaffDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.staff.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException('Staff with this email already exists');
    }

    const created = await this.prisma.staff.create({
      data: {
        id: dto.id || `s-${randomUUID()}`,
        tenantId,
        name: dto.name.trim(),
        role: dto.role?.trim() || 'Cleaner',
        email,
        phone: dto.phone ?? '',
        avatar: dto.avatar ?? '',
        status: dto.status ?? 'Active',
        unreadCount: 0,
        online: false,
        lastActive: new Date(),
      },
    });
    return sanitizeStaff(created);
  }

  async update(tenantId: string, id: string, dto: UpdateStaffDto) {
    const staff = await this.prisma.staff.findFirst({
      where: { id, tenantId },
    });
    if (!staff) throw new NotFoundException('Staff not found');

    if (dto.email && dto.email.trim().toLowerCase() !== staff.email.toLowerCase()) {
      const conflict = await this.prisma.staff.findFirst({
        where: {
          id: { not: id },
          email: { equals: dto.email.trim(), mode: 'insensitive' },
        },
      });
      if (conflict) {
        throw new ConflictException('Staff with this email already exists');
      }
    }

    const updated = await this.prisma.staff.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.role !== undefined && { role: dto.role.trim() }),
        ...(dto.email !== undefined && { email: dto.email.trim().toLowerCase() }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.avatar !== undefined && { avatar: dto.avatar }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
    });
    return sanitizeStaff(updated);
  }

  async remove(tenantId: string, id: string, currentUserId?: string) {
    if (currentUserId && id === currentUserId) {
      throw new BadRequestException('Cannot delete your own active account');
    }
    const staff = await this.prisma.staff.findFirst({
      where: { id, tenantId },
    });
    if (!staff) throw new NotFoundException('Staff not found');

    await this.prisma.staff.delete({ where: { id } });
    return { ok: true };
  }
}
