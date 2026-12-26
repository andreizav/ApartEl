import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';

const list = (raw: string | undefined) =>
  raw
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean) ?? [];

/** Without `CORS_ORIGIN` only pages from this computer or the home network may call the API. */
function originAllowed(origin: string, allowed: string[]): boolean {
  if (allowed.length) return allowed.includes(origin);
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === 'servel.local' || hostname.endsWith('.servel.local');
  } catch {
    return false;
  }
}

/** Shared by the server and the end-to-end tests. */
export function configureApp(app: NestExpressApplication): void {
  const https = process.env.PUBLIC_URL?.startsWith('https://') ?? false;
  // The nearest reverse proxy tells the visitor's address, which the sign-in limit relies on.
  app.set('trust proxy', process.env.TRUST_PROXY?.trim() || 'loopback, linklocal, uniquelocal');
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          frameSrc: ["'self'", 'https://www.openstreetmap.org'],
          frameAncestors: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          // At home the app is opened over plain http.
          upgradeInsecureRequests: https ? [] : null,
        },
      },
      strictTransportSecurity: https,
      crossOriginOpenerPolicy: https,
      originAgentCluster: https,
    }),
  );
  app.useBodyParser('json', { limit: '5mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });
  app.setGlobalPrefix('api');
  const allowed = list(process.env.CORS_ORIGIN);
  app.enableCors({ origin: (origin, done) => done(null, !origin || originAllowed(origin, allowed)) });
  app.enableShutdownHooks();
}
