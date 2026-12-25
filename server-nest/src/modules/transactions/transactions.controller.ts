import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { AuthGuard } from '../auth/auth.guard';
import { TenantId } from '../auth/user.decorator';
import {
  CategoryDto,
  CreateSubCategoryDto,
  CreateTransactionDto,
  UpdateSubCategoryDto,
  UpdateTransactionDto,
} from './dto/transaction.dto';

@Controller('transactions')
@UseGuards(AuthGuard)
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.transactionsService.findAll(tenantId);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateTransactionDto) {
    return this.transactionsService.create(tenantId, dto);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateTransactionDto,
  ) {
    return this.transactionsService.update(tenantId, id, dto);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.transactionsService.remove(tenantId, id);
  }

  @Get('categories')
  getCategories(@TenantId() tenantId: string) {
    return this.transactionsService.getCategories(tenantId);
  }

  @Post('categories')
  createCategory(@TenantId() tenantId: string, @Body() dto: CategoryDto) {
    return this.transactionsService.createCategory(tenantId, dto);
  }

  @Patch('categories/:id')
  updateCategory(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: CategoryDto,
  ) {
    return this.transactionsService.updateCategory(
      tenantId,
      id,
      dto.name,
      dto.type,
    );
  }

  @Delete('categories/:id')
  deleteCategory(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.transactionsService.deleteCategory(tenantId, id);
  }

  @Post('subcategories')
  createSubCategory(
    @TenantId() tenantId: string,
    @Body() dto: CreateSubCategoryDto,
  ) {
    return this.transactionsService.createSubCategory(
      tenantId,
      dto.categoryId,
      dto.name,
    );
  }

  @Patch('subcategories/:id')
  updateSubCategory(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSubCategoryDto,
  ) {
    return this.transactionsService.updateSubCategory(tenantId, id, dto.name);
  }

  @Delete('subcategories/:id')
  deleteSubCategory(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.transactionsService.deleteSubCategory(tenantId, id);
  }

  @Post('sync-unit-income/:unitId')
  syncUnitIncome(
    @TenantId() tenantId: string,
    @Param('unitId') unitId: string,
  ) {
    return this.transactionsService.syncUnitIncome(tenantId, unitId);
  }
}
