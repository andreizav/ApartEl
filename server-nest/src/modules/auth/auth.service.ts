import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma.service';
import { sanitizeStaff, sanitizeTenant } from '../../shared/sanitize';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

export interface AuthTokenPayload {
  userId: string;
  tenantId: string;
  email: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  getJwtSecret(): string {
    const secret = this.configService.get<string>('JWT_SECRET')?.trim();
    const isProduction = this.configService.get<string>('NODE_ENV') === 'production';

    if (!secret) {
      if (isProduction) {
        throw new InternalServerErrorException(
          'Authentication service is misconfigured: JWT_SECRET is not defined.',
        );
      }
      return 'dev-secret-change-in-production';
    }
    return secret;
  }

  private createToken(user: { id: string; tenantId: string; email: string }): string {
    const secret = this.getJwtSecret();
    return jwt.sign(
      { userId: user.id, tenantId: user.tenantId, email: user.email } satisfies AuthTokenPayload,
      secret,
      { expiresIn: '7d' },
    );
  }

  verifyToken(token: string): AuthTokenPayload {
    const secret = this.getJwtSecret();
    const decoded = jwt.verify(token, secret) as Partial<AuthTokenPayload>;
    if (!decoded?.userId || !decoded?.tenantId || !decoded?.email) {
      throw new UnauthorizedException('Invalid token payload');
    }
    return {
      userId: decoded.userId,
      tenantId: decoded.tenantId,
      email: decoded.email,
    };
  }

  async login(loginDto: LoginDto) {
    // Fail fast before querying DB if JWT_SECRET is missing in production.
    this.getJwtSecret();

    const email = loginDto.email.trim();
    const password = loginDto.password;

    const user = await this.prisma.staff.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (!user || !user.password) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const token = this.createToken(user);

    const [updatedUser, tenant] = await Promise.all([
      this.prisma.staff.update({
        where: { id: user.id },
        data: { lastActive: new Date(), online: true },
      }),
      this.prisma.tenant.findUnique({ where: { id: user.tenantId } }),
    ]);

    return {
      success: true,
      token,
      user: sanitizeStaff(updatedUser),
      tenant: tenant ? sanitizeTenant(tenant) : null,
    };
  }

  async register(registerDto: RegisterDto) {
    // Validate JWT secret BEFORE creating any database rows to prevent orphan tenants/users.
    this.getJwtSecret();

    const email = registerDto.email.trim().toLowerCase();
    const orgName = registerDto.orgName.trim();
    const password = registerDto.password;

    const existing = await this.prisma.staff.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const tenantId = `t-${randomUUID()}`;
    const userId = `u-${randomUUID()}`;

    const { tenant, user } = await this.prisma.$transaction(async (tx) => {
      const createdTenant = await tx.tenant.create({
        data: {
          id: tenantId,
          name: orgName,
          plan: 'Pro',
          status: 'Active',
          maxUnits: 9999,
          defaultCurrency: 'USD',
          autoDraft: false,
          features: JSON.stringify({
            staffBot: true,
            multiCalendar: true,
            reports: true,
          }),
        },
      });

      const createdUser = await tx.staff.create({
        data: {
          id: userId,
          tenantId,
          name: email.split('@')[0],
          role: 'Manager',
          email,
          password: hashedPassword,
          phone: '',
          avatar: '',
          status: 'Active',
          unreadCount: 0,
          online: true,
          lastActive: new Date(),
        },
      });

      return { tenant: createdTenant, user: createdUser };
    });

    const token = this.createToken(user);

    return {
      success: true,
      token,
      user: sanitizeStaff(user),
      tenant: sanitizeTenant(tenant),
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }

    const user = await this.prisma.staff.findUnique({ where: { id: userId } });
    if (!user || !user.password) {
      throw new UnauthorizedException('Account not found');
    }

    const isMatch = await bcrypt.compare(dto.currentPassword, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.staff.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });

    return { success: true };
  }

  async logoutByToken(token?: string) {
    if (token) {
      try {
        const decoded = this.verifyToken(token);
        await this.prisma.staff.update({
          where: { id: decoded.userId },
          data: { online: false },
        });
      } catch {
        // Token may already be expired/invalid; logout still succeeds client-side.
        return { success: true };
      }
    }
    return { success: true };
  }
}
