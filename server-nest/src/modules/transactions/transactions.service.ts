import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma.service';
import {
  CategoryDto,
  CreateTransactionDto,
  UpdateTransactionDto,
} from './dto/transaction.dto';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(tenantId: string) {
    return this.prisma.transaction.findMany({
      where: { tenantId },
      orderBy: { date: 'desc' },
    });
  }

  async create(tenantId: string, dto: CreateTransactionDto) {
    if (dto.unitId) {
      const unit = await this.prisma.unit.findFirst({
        where: { id: dto.unitId, group: { tenantId } },
        select: { id: true },
      });
      if (!unit) throw new BadRequestException('Referenced unit not found');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { defaultCurrency: true },
    });

    return this.prisma.transaction.create({
      data: {
        id: dto.id || `tx-${randomUUID()}`,
        tenantId,
        date: new Date(dto.date),
        property: dto.property ?? '',
        category: dto.category ?? '',
        subCategory: dto.subCategory ?? '',
        description: dto.description ?? '',
        amount: dto.amount,
        currency: dto.currency ?? tenant?.defaultCurrency ?? 'USD',
        type: dto.type,
        unitId: dto.unitId || null,
        bookingId: dto.bookingId || null,
      },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateTransactionDto) {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, tenantId },
    });
    if (!existing) throw new NotFoundException('Transaction not found');

    if (dto.unitId) {
      const unit = await this.prisma.unit.findFirst({
        where: { id: dto.unitId, group: { tenantId } },
        select: { id: true },
      });
      if (!unit) throw new BadRequestException('Referenced unit not found');
    }

    return this.prisma.transaction.update({
      where: { id },
      data: {
        ...(dto.date !== undefined && { date: new Date(dto.date) }),
        ...(dto.property !== undefined && { property: dto.property }),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.subCategory !== undefined && { subCategory: dto.subCategory }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.amount !== undefined && { amount: dto.amount }),
        ...(dto.currency !== undefined && { currency: dto.currency }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.unitId !== undefined && { unitId: dto.unitId || null }),
        ...(dto.bookingId !== undefined && { bookingId: dto.bookingId || null }),
      },
    });
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Transaction not found');
    await this.prisma.transaction.delete({ where: { id } });
    return { ok: true };
  }

  getCategories(tenantId: string) {
    return this.prisma.transactionCategory.findMany({
      where: { tenantId },
      include: { subCategories: true },
      orderBy: { name: 'asc' },
    });
  }

  createCategory(tenantId: string, data: CategoryDto) {
    return this.prisma.transactionCategory.create({
      data: {
        id: `cat-${randomUUID()}`,
        tenantId,
        name: data.name.trim(),
        type: data.type,
      },
      include: { subCategories: true },
    });
  }

  async deleteCategory(tenantId: string, id: string) {
    const cat = await this.prisma.transactionCategory.findFirst({
      where: { id, tenantId },
    });
    if (!cat) throw new NotFoundException('Category not found');

    return this.prisma.transactionCategory.delete({ where: { id } });
  }

  async createSubCategory(tenantId: string, categoryId: string, name: string) {
    const cat = await this.prisma.transactionCategory.findFirst({
      where: { id: categoryId, tenantId },
    });
    if (!cat) throw new NotFoundException('Category not found');

    return this.prisma.transactionSubCategory.create({
      data: {
        id: `sub-${randomUUID()}`,
        categoryId,
        name: name.trim(),
      },
    });
  }

  async deleteSubCategory(tenantId: string, id: string) {
    const sub = await this.prisma.transactionSubCategory.findUnique({
      where: { id },
      include: { category: true },
    });
    if (!sub || sub.category.tenantId !== tenantId) {
      throw new NotFoundException('Subcategory not found');
    }

    return this.prisma.transactionSubCategory.delete({ where: { id } });
  }

  async updateCategory(
    tenantId: string,
    id: string,
    name: string,
    type: string,
  ) {
    const cat = await this.prisma.transactionCategory.findFirst({
      where: { id, tenantId },
    });
    if (!cat) throw new NotFoundException('Category not found');
    return this.prisma.transactionCategory.update({
      where: { id },
      data: { name: name.trim(), type },
      include: { subCategories: true },
    });
  }

  async updateSubCategory(tenantId: string, id: string, name: string) {
    const sub = await this.prisma.transactionSubCategory.findUnique({
      where: { id },
      include: { category: true },
    });
    if (!sub || sub.category.tenantId !== tenantId) {
      throw new NotFoundException('Subcategory not found');
    }

    return this.prisma.transactionSubCategory.update({
      where: { id },
      data: { name: name.trim() },
    });
  }

  async syncUnitIncome(tenantId: string, unitId: string) {
    const [unit, tenant, bookings, transactions] = await Promise.all([
      this.prisma.unit.findFirst({
        where: { id: unitId, group: { tenantId } },
        select: { id: true, name: true },
      }),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { defaultCurrency: true },
      }),
      this.prisma.booking.findMany({
        where: {
          tenantId,
          unitId,
          status: { in: ['confirmed', 'checked_in', 'checked_out'] },
        },
      }),
      this.prisma.transaction.findMany({
        where: { tenantId, unitId, bookingId: { not: null } },
        select: { bookingId: true },
      }),
    ]);

    if (!unit) throw new NotFoundException('Unit not found');

    const defaultCurrency = tenant?.defaultCurrency || 'USD';
    const existingBookingIds = new Set(transactions.map((t) => t.bookingId));
    const createdTransactions: Array<Awaited<ReturnType<typeof this.prisma.transaction.create>>> = [];

    for (const booking of bookings) {
      if (!existingBookingIds.has(booking.id) && booking.price > 0) {
        const tx = await this.prisma.transaction.create({
          data: {
            id: `tx-${randomUUID()}`,
            tenantId,
            date: booking.startDate,
            type: 'income',
            category: 'Rental Income',
            subCategory: booking.source,
            description: `Booking: ${booking.guestName || 'Guest'} (${booking.source})`,
            amount: booking.price,
            currency: defaultCurrency,
            property: unit.name,
            unitId,
            bookingId: booking.id,
          },
        });
        createdTransactions.push(tx);
      }
    }

    return { synced: createdTransactions.length, transactions: createdTransactions };
  }
}
