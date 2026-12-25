import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsNumber, IsString, Min } from 'class-validator';
import { InventoryService } from './inventory.service';
import { AuthGuard } from '../auth/auth.guard';
import { TenantId } from '../auth/user.decorator';

class RefillInventoryDto {
  @IsString()
  @IsNotEmpty()
  categoryId!: string;

  @IsString()
  @IsNotEmpty()
  itemId!: string;

  @IsNumber()
  @Min(1)
  quantity!: number;

  @IsNumber()
  @Min(0)
  price!: number;
}

class UpdateStockDto {
  @IsString()
  @IsNotEmpty()
  itemId!: string;

  @IsNumber()
  quantityDelta!: number;
}

@Controller('inventory')
@UseGuards(AuthGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.inventoryService.findAll(tenantId);
  }

  @Put()
  update(@TenantId() tenantId: string, @Body() inventory: any[]) {
    return this.inventoryService.update(tenantId, inventory);
  }

  @Post('refill')
  refill(@TenantId() tenantId: string, @Body() body: RefillInventoryDto) {
    return this.inventoryService.refillItem(
      tenantId,
      body.categoryId,
      body.itemId,
      body.quantity,
      body.price,
    );
  }

  @Post('stock')
  updateStock(@TenantId() tenantId: string, @Body() body: UpdateStockDto) {
    return this.inventoryService.updateStock(
      tenantId,
      body.itemId,
      body.quantityDelta,
    );
  }
}
