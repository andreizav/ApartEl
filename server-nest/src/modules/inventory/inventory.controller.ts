import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { Zod } from '../../shared/zod';
import { type Actor, Me, MinAccess, TenantId, allows } from '../auth/access';
import { InventoryService, ItemInput, ItemPatch, Move } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @MinAccess('staff')
  @Get()
  async list(@Me() me: Actor) {
    const rows = await this.inventory.list(me.tenantId);
    return allows(me.access, 'manager') ? rows : rows.map((r) => ({ ...r, price: 0 }));
  }

  @Post()
  create(@TenantId() t: string, @Body(new Zod(ItemInput)) body: ItemInput) {
    return this.inventory.create(t, body);
  }

  @Patch(':id')
  update(@Me() me: Actor, @Param('id') id: string, @Body(new Zod(ItemPatch)) body: ItemPatch) {
    return this.inventory.update(me, id, body);
  }

  @MinAccess('staff')
  @Post(':id/move')
  move(@Me() me: Actor, @Param('id') id: string, @Body(new Zod(Move)) body: Move) {
    // Cleaners mark what they used; purchases with prices are for managers.
    return this.inventory.move(me, id, allows(me.access, 'manager') ? body : { ...body, reason: 'use', price: undefined });
  }

  @Get(':id/history')
  history(@TenantId() t: string, @Param('id') id: string) {
    return this.inventory.history(t, id);
  }

  @Delete(':id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.inventory.remove(t, id);
  }
}
