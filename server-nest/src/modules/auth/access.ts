import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';

export type Access = 'owner' | 'manager' | 'staff';
const RANK: Record<Access, number> = { staff: 1, manager: 2, owner: 3 };

export const PUBLIC_KEY = 'apartel:public';
export const ACCESS_KEY = 'apartel:access';

/** No sign-in needed. */
export const Public = () => SetMetadata(PUBLIC_KEY, true);
/** Lowest access level allowed. Without it a route is for managers and the owner. */
export const MinAccess = (level: Access) => SetMetadata(ACCESS_KEY, level);

export const allows = (have: string, need: Access): boolean => (RANK[have as Access] ?? 0) >= RANK[need];

export interface Actor {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  access: Access;
  language: string;
}

export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  return ctx.switchToHttp().getRequest<{ actor: Actor }>().actor;
});

export const TenantId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  return ctx.switchToHttp().getRequest<{ actor: Actor }>().actor.tenantId;
});
