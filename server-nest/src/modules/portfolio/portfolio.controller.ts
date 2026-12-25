import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { PortfolioService } from './portfolio.service';
import { AuthGuard } from '../auth/auth.guard';
import { TenantId } from '../auth/user.decorator';
import {
  CreateGroupDto,
  CreateUnitDto,
  UpdateGroupDto,
  UpdateUnitDto,
} from './dto/portfolio.dto';

@Controller('portfolio')
@UseGuards(AuthGuard)
export class PortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.portfolioService.findAll(tenantId);
  }

  @Put()
  update(@TenantId() tenantId: string, @Body() portfolio: any[]) {
    return this.portfolioService.update(tenantId, portfolio);
  }

  @Post('groups')
  createGroup(@TenantId() tenantId: string, @Body() dto: CreateGroupDto) {
    return this.portfolioService.createGroup(tenantId, dto);
  }

  @Patch('groups/:groupId')
  updateGroup(
    @TenantId() tenantId: string,
    @Param('groupId') groupId: string,
    @Body() dto: UpdateGroupDto,
  ) {
    return this.portfolioService.updateGroup(tenantId, groupId, dto);
  }

  @Delete('groups/:groupId')
  removeGroup(
    @TenantId() tenantId: string,
    @Param('groupId') groupId: string,
  ) {
    return this.portfolioService.removeGroup(tenantId, groupId);
  }

  @Post('units')
  createUnit(@TenantId() tenantId: string, @Body() dto: CreateUnitDto) {
    return this.portfolioService.createUnit(tenantId, dto);
  }

  @Patch('units/:unitId')
  updateUnit(
    @TenantId() tenantId: string,
    @Param('unitId') unitId: string,
    @Body() dto: UpdateUnitDto,
  ) {
    return this.portfolioService.updateUnit(tenantId, unitId, dto);
  }

  @Delete('units/:unitId')
  removeUnit(
    @TenantId() tenantId: string,
    @Param('unitId') unitId: string,
  ) {
    return this.portfolioService.removeUnit(tenantId, unitId);
  }
}
