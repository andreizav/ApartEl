import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { BootstrapService } from './bootstrap.service';
import { AuthGuard } from '../auth/auth.guard';
import { User, TenantId } from '../auth/user.decorator';

@Controller('bootstrap')
@UseGuards(AuthGuard)
export class BootstrapController {
  constructor(private readonly bootstrapService: BootstrapService) {}

  @Get()
  getBootstrapData(
    @TenantId() tenantId: string,
    @User() user: unknown,
    @Req() req: { tenant: unknown },
  ) {
    return this.bootstrapService.getBootstrapData(tenantId, user, req.tenant);
  }

  @Post('clear')
  clear(@TenantId() tenantId: string, @Req() req: { userId: string }) {
    return this.bootstrapService.clear(tenantId, req.userId);
  }
}
