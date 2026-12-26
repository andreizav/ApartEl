import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { badRequest, notFound } from '../../shared/app-error';
import { EventsService } from '../../shared/events.service';
import { round2 } from '../../shared/json';
import { tr } from '../../shared/lang';
import { NotifyService } from '../../shared/notify.service';
import { PrismaService } from '../../shared/prisma.service';
import { zMoney, zName, zRef, zText } from '../../shared/zod';
import type { Actor } from '../auth/access';

const zQty = z.coerce.number().int().min(0).max(1_000_000);
export const ItemInput = z.object({
  name: zName,
  category: zText(120).default(''),
  quantity: zQty.default(0),
  minQuantity: zQty.default(0),
  measure: zText(20).default(''),
  price: zMoney.default(0),
  unitId: zRef.default(null),
});
export type ItemInput = z.infer<typeof ItemInput>;
export const ItemPatch = z
  .object({
    name: zName,
    category: zText(120),
    quantity: zQty,
    minQuantity: zQty,
    measure: zText(20),
    price: zMoney,
    unitId: zRef,
  })
  .partial();
export type ItemPatch = z.infer<typeof ItemPatch>;
export const Move = z.object({
  reason: z.enum(['purchase', 'use']),
  amount: z.coerce.number().int().min(1).max(100_000),
  price: zMoney.optional(),
  expense: z.boolean().default(true),
  note: zText(300).optional(),
});
export type Move = z.infer<typeof Move>;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly notify: NotifyService,
  ) {}

  async list(tenantId: string) {
    const rows = await this.prisma.inventoryItem.findMany({
      where: { category: { tenantId } },
      include: { category: true },
      orderBy: [{ category: { name: 'asc' } }, { name: 'asc' }],
    });
    return rows.map(({ category, categoryId: _c, importId: _i, ...r }) => ({ ...r, category: category.name }));
  }

  async categoryId(tenantId: string, name: string, db: Prisma.TransactionClient = this.prisma): Promise<string> {
    const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const wanted = name.trim() || tr(tenant.locale, 'Разное', 'Other');
    const found = await db.inventoryCategory.findFirst({ where: { tenantId, name: { equals: wanted, mode: 'insensitive' } } });
    if (found) return found.id;
    return (await db.inventoryCategory.create({ data: { id: `ic-${randomUUID()}`, tenantId, name: wanted } })).id;
  }

  private async checkUnit(tenantId: string, unitId?: string | null) {
    if (unitId && !(await this.prisma.unit.findFirst({ where: { id: unitId, group: { tenantId } }, select: { id: true } }))) {
      throw badRequest('Объект не найден', 'Property not found');
    }
  }

  private async item(tenantId: string, id: string) {
    const row = await this.prisma.inventoryItem.findFirst({ where: { id, category: { tenantId } }, include: { category: true } });
    if (!row) throw notFound('Позиция не найдена', 'Item not found');
    return row;
  }

  async create(tenantId: string, input: ItemInput) {
    await this.checkUnit(tenantId, input.unitId);
    const { category, ...data } = input;
    const row = await this.prisma.inventoryItem.create({
      data: { ...data, id: `ii-${randomUUID()}`, categoryId: await this.categoryId(tenantId, category) },
    });
    this.events.emit(tenantId, 'inventory', row.id);
    return row;
  }

  async update(actor: Actor, id: string, patch: ItemPatch) {
    const before = await this.item(actor.tenantId, id);
    await this.checkUnit(actor.tenantId, patch.unitId);
    const { category, ...data } = patch;
    const row = await this.prisma.inventoryItem.update({
      where: { id },
      data: { ...data, ...(category !== undefined ? { categoryId: await this.categoryId(actor.tenantId, category) } : {}) },
    });
    if (row.quantity !== before.quantity) {
      await this.prisma.inventoryMovement.create({
        data: { tenantId: actor.tenantId, itemId: id, delta: row.quantity - before.quantity, reason: 'count', staffId: actor.id },
      });
    }
    await this.dropEmptyCategories(actor.tenantId);
    this.events.emit(actor.tenantId, 'inventory', id);
    return row;
  }

  /** Purchase adds stock and, if asked, records the expense; use takes stock away. */
  async move(actor: Actor, id: string, input: Move) {
    const before = await this.item(actor.tenantId, id);
    const delta = input.reason === 'purchase' ? input.amount : -input.amount;
    const price = input.reason === 'purchase' ? (input.price ?? before.price) : undefined;
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId } });
    const row = await this.prisma.$transaction(async (db) => {
      const { count } = await db.inventoryItem.updateMany({
        where: { id, ...(delta < 0 ? { quantity: { gte: input.amount } } : {}) },
        data: { quantity: { increment: delta }, ...(price ? { price } : {}) },
      });
      if (!count) throw badRequest(`Осталось только ${before.quantity}`, `Only ${before.quantity} left`);
      const move = await db.inventoryMovement.create({
        data: { tenantId: actor.tenantId, itemId: id, delta, reason: input.reason, price, note: input.note, staffId: actor.id },
      });
      if (price && input.expense) {
        await db.transaction.create({
          data: {
            id: `tx-${randomUUID()}`,
            tenantId: actor.tenantId,
            date: new Date(),
            type: 'expense',
            amount: round2(price * input.amount),
            currency: tenant.defaultCurrency,
            category: tr(tenant.locale, 'Инвентарь', 'Supplies'),
            subCategory: before.category.name,
            description: `${before.name} × ${input.amount}`,
            unitId: before.unitId,
            source: 'inventory',
            sourceRef: `inventory:${move.id}`,
          },
        });
      }
      return db.inventoryItem.findUniqueOrThrow({ where: { id } });
    });
    if (row.minQuantity > 0 && row.quantity <= row.minQuantity && before.quantity > before.minQuantity) {
      await this.notify.send(actor.tenantId, {
        kind: 'inventory',
        title: tr(tenant.locale, 'Заканчивается', 'Running low'),
        body: `${row.name}: ${row.quantity} ${row.measure ?? ''}`.trim(),
        link: '/inventory',
      });
    }
    this.events.emit(actor.tenantId, 'inventory', id);
    if (price && input.expense) this.events.emit(actor.tenantId, 'finance');
    return row;
  }

  async history(tenantId: string, id: string) {
    await this.item(tenantId, id);
    const rows = await this.prisma.inventoryMovement.findMany({
      where: { tenantId, itemId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map(({ tenantId: _t, ...r }) => r);
  }

  async remove(tenantId: string, id: string) {
    await this.item(tenantId, id);
    await this.prisma.inventoryItem.delete({ where: { id } });
    await this.dropEmptyCategories(tenantId);
    this.events.emit(tenantId, 'inventory', id);
    return { ok: true };
  }

  private dropEmptyCategories(tenantId: string) {
    return this.prisma.inventoryCategory.deleteMany({ where: { tenantId, items: { none: {} } } });
  }
}
