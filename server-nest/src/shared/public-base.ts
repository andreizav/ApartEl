import type { Request } from 'express';

/** Address of the app as others see it: `PUBLIC_URL`, otherwise the address of this request. */
export function publicBase(req?: Request): string {
  const fixed = process.env.PUBLIC_URL?.trim().replace(/\/+$/, '');
  if (fixed) return fixed;
  if (!req) return `http://localhost:${process.env.PORT || 4000}`;
  return `${req.protocol}://${req.get('host')}`;
}
