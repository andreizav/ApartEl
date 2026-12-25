import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma.service';
import { sanitizeStaff, sanitizeTenant } from '../../shared/sanitize';
import { AuthService } from './auth.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers?.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;

    if (!token) {
      throw new UnauthorizedException('Authorization token required');
    }

    try {
      const decoded = this.authService.verifyToken(token);

      const [user, tenant] = await Promise.all([
        this.prisma.staff.findFirst({
          where: { id: decoded.userId, tenantId: decoded.tenantId },
        }),
        this.prisma.tenant.findUnique({ where: { id: decoded.tenantId } }),
      ]);

      if (!user || !tenant) {
        throw new UnauthorizedException('User or workspace not found');
      }

      request.user = sanitizeStaff(user);
      request.tenant = sanitizeTenant(tenant);
      request.userId = decoded.userId;
      request.tenantId = decoded.tenantId;

      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
