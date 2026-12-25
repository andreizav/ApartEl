import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { IsIn, IsNumber, IsObject, IsOptional, IsString } from 'class-validator';
import { TenantsService } from './tenants.service';
import { AuthGuard } from '../auth/auth.guard';
import { TenantId } from '../auth/user.decorator';

class UpdateTenantDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(['USD', 'EUR', 'ILS', 'UAH'])
  defaultCurrency?: string;

  @IsOptional()
  @IsString()
  plan?: string;

  @IsOptional()
  @IsNumber()
  maxUnits?: number;

  @IsOptional()
  @IsObject()
  features?: Record<string, boolean>;
}

@Controller('tenants')
@UseGuards(AuthGuard)
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('me')
  getTenant(@TenantId() tenantId: string) {
    return this.tenantsService.getTenant(tenantId);
  }

  @Patch('me')
  updateTenant(@TenantId() tenantId: string, @Body() body: UpdateTenantDto) {
    return this.tenantsService.updateTenant(tenantId, body);
  }
}
