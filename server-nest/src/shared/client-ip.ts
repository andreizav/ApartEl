import type { Request } from 'express';

/**
 * Address the request limits are counted by. A host with several proxies in front (Railway) names the
 * visitor in one header: `CLIENT_IP_HEADER`. Set it only where the host itself always overwrites that header.
 */
export function clientIp(req: Pick<Request, 'ip' | 'headers'>): string {
  const name = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  const value = name ? req.headers[name] : undefined;
  return (typeof value === 'string' && value.trim()) || req.ip || 'unknown';
}
