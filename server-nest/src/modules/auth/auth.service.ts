import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { badRequest, conflict, forbidden, unauthorized } from '../../shared/app-error';
import { CryptoService } from '../../shared/crypto.service';
import { PrismaService } from '../../shared/prisma.service';
import type { Access, Actor } from './access';

interface TokenPayload {
  userId: string;
  v: number;
}

const wrongLogin = () => unauthorized('Неверная почта или пароль', 'Wrong email or password');

@Injectable()
export class AuthService {
  /** Compared against when the email is unknown, so timing does not reveal who has an account. */
  private readonly decoy = bcrypt.hashSync(randomUUID(), 10);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  private issue(user: { id: string; tokenVersion: number }): string {
    const payload: TokenPayload = { userId: user.id, v: user.tokenVersion };
    return jwt.sign(payload, this.crypto.jwtSecret, { expiresIn: '14d', algorithm: 'HS256' });
  }

  async actorFromToken(token: string): Promise<Actor> {
    const expired = () => unauthorized('Сессия закончилась, войдите снова', 'Session expired, sign in again');
    let payload: Partial<TokenPayload>;
    try {
      payload = jwt.verify(token, this.crypto.jwtSecret, { algorithms: ['HS256'] }) as Partial<TokenPayload>;
    } catch {
      throw expired();
    }
    if (!payload.userId) throw expired();
    const user = await this.prisma.staff.findUnique({ where: { id: payload.userId } });
    if (!user || user.status !== 'Active' || user.tokenVersion !== (payload.v ?? 0)) throw expired();
    return {
      id: user.id,
      tenantId: user.tenantId,
      name: user.name,
      email: user.email,
      access: user.access as Access,
      language: user.language,
    };
  }

  async login(email: string, password: string) {
    const user = await this.prisma.staff.findFirst({
      where: { email: { equals: email.trim(), mode: 'insensitive' }, password: { not: null } },
    });
    const ok = await bcrypt.compare(password, user?.password ?? this.decoy);
    if (!user || !ok) throw wrongLogin();
    if (user.status !== 'Active') {
      throw unauthorized('Доступ отключён владельцем', 'Access was turned off by the owner');
    }
    await this.prisma.staff.update({ where: { id: user.id }, data: { lastActive: new Date() } });
    return { token: this.issue(user) };
  }

  /** `ALLOW_REGISTRATION=false` closes sign-up once the first workspace exists. */
  async registrationOpen(): Promise<boolean> {
    if (process.env.ALLOW_REGISTRATION?.trim().toLowerCase() !== 'false') return true;
    return (await this.prisma.tenant.count()) === 0;
  }

  async register(input: { orgName: string; name?: string; email: string; password: string; language: string }) {
    if (!(await this.registrationOpen())) throw forbidden('Регистрация закрыта', 'Registration is closed');
    const email = input.email.trim().toLowerCase();
    if (await this.emailTaken(email)) {
      throw conflict('Эта почта уже зарегистрирована', 'This email is already registered');
    }
    const password = await bcrypt.hash(input.password, 10);
    const user = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          id: `t-${randomUUID()}`,
          name: input.orgName,
          plan: 'Pro',
          status: 'Active',
          maxUnits: 0,
          features: '{}',
          locale: input.language,
        },
      });
      return tx.staff.create({
        data: {
          id: `u-${randomUUID()}`,
          tenantId: tenant.id,
          name: input.name?.trim() || email.split('@')[0],
          role: input.language === 'en' ? 'Owner' : 'Владелец',
          access: 'owner',
          email,
          password,
          status: 'Active',
          language: input.language,
          lastActive: new Date(),
        },
      });
    });
    return { token: this.issue(user) };
  }

  emailTaken(email: string, exceptId?: string) {
    return this.prisma.staff.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        password: { not: null },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
  }

  async changePassword(actor: Actor, current: string, next: string) {
    const user = await this.prisma.staff.findUniqueOrThrow({ where: { id: actor.id } });
    if (!user.password || !(await bcrypt.compare(current, user.password))) {
      throw badRequest('Текущий пароль неверный', 'The current password is wrong');
    }
    // Raising the version signs out every other device.
    const updated = await this.prisma.staff.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(next, 10), tokenVersion: { increment: 1 } },
    });
    return { token: this.issue(updated) };
  }

  private async findInvite(token: string) {
    const user = await this.prisma.staff.findUnique({
      where: { inviteHash: this.crypto.hash(token) },
      include: { tenant: true },
    });
    if (!user?.inviteExpiresAt || user.inviteExpiresAt < new Date()) {
      throw badRequest('Приглашение устарело. Попросите новую ссылку.', 'The invitation expired. Ask for a new link.');
    }
    return user;
  }

  async inviteInfo(token: string) {
    const user = await this.findInvite(token);
    return { name: user.name, email: user.email, workspace: user.tenant.name };
  }

  async acceptInvite(token: string, email: string, password: string) {
    const user = await this.findInvite(token);
    const address = email.trim().toLowerCase();
    if (await this.emailTaken(address, user.id)) {
      throw conflict('Эта почта уже занята', 'This email is already in use');
    }
    const updated = await this.prisma.staff.update({
      where: { id: user.id },
      data: {
        email: address,
        password: await bcrypt.hash(password, 10),
        status: 'Active',
        inviteHash: null,
        inviteExpiresAt: null,
        lastActive: new Date(),
        tokenVersion: { increment: 1 },
      },
    });
    return { token: this.issue(updated) };
  }
}
