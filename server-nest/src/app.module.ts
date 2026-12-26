import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AiModule } from './modules/ai/ai.module';
import { AuthGuard } from './modules/auth/auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { ChannelsModule } from './modules/channels/channels.module';
import { FinanceModule } from './modules/finance/finance.module';
import { ImportsModule } from './modules/imports/imports.module';
import { InboxModule } from './modules/inbox/inbox.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { PropertiesModule } from './modules/properties/properties.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { TeamModule } from './modules/team/team.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { clientIp } from './shared/client-ip';
import { AllExceptionsFilter } from './shared/http-exception.filter';
import { SharedModule } from './shared/shared.module';

/** The built interface: `WEB_ROOT`, or the `dist` folder next to the server. */
const webRoot = process.env.WEB_ROOT?.trim() ? resolve(process.env.WEB_ROOT.trim()) : join(__dirname, '..', '..', 'dist');

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 600 }],
      getTracker: (req) => clientIp(req as Request),
    }),
    ...(existsSync(join(webRoot, 'index.html'))
      ? [
          ServeStaticModule.forRoot({
            rootPath: webRoot,
            exclude: ['/api/{*path}'],
            serveStaticOptions: {
              setHeaders: (res: { setHeader(name: string, value: string): void }, path: string) => {
                // Built files carry a hash in their name; the page itself must always be fresh.
                res.setHeader(
                  'cache-control',
                  /-[A-Z0-9]{8}\.(js|css|woff2)$/i.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache',
                );
              },
            },
          }),
        ]
      : []),
    SharedModule,
    AuthModule,
    PropertiesModule,
    BookingsModule,
    ChannelsModule,
    TasksModule,
    TeamModule,
    InventoryModule,
    FinanceModule,
    InboxModule,
    AiModule,
    ImportsModule,
    WorkspaceModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
