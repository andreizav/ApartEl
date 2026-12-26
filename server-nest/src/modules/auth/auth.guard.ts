import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { forbidden, unauthorized } from '../../shared/app-error';
import { ACCESS_KEY, Access, Actor, PUBLIC_KEY, allows } from './access';
import { AuthService } from './auth.service';

/** Applied to every route: anything not marked `@Public()` needs a signed-in member. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<Request & { actor?: Actor }>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw unauthorized('Войдите в систему', 'Please sign in');

    const actor = await this.auth.actorFromToken(token);
    const need = this.reflector.getAllAndOverride<Access>(ACCESS_KEY, targets) ?? 'manager';
    if (!allows(actor.access, need)) throw forbidden();
    request.actor = actor;
    return true;
  }
}
