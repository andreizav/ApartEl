import { Body, Controller, Delete, Get, HttpCode, HttpException, Patch, Post, Req, Res } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { EventsService, Topic } from '../../shared/events.service';
import { PrismaService } from '../../shared/prisma.service';
import { Zod, zId, zText } from '../../shared/zod';
import { type Actor, Me, MinAccess, Public, TenantId, allows } from '../auth/access';
import { TelegramService } from '../inbox/telegram.service';
import { WhatsappService } from '../inbox/whatsapp.service';
import { MePatch, WorkspacePatch, WorkspaceService } from './workspace.service';

const Token = z.object({ token: zText(200).min(10) });
const Cloud = z.object({
  phoneId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/),
  token: zText(1000).min(20),
  secret: zText(200).min(16),
});
const Erase = z.object({ password: z.string().min(1).max(200), account: z.boolean().default(false) });
const Read = z.object({ id: zId.optional() });
const STAFF_TOPICS: Topic[] = ['tasks', 'inbox', 'notifications', 'settings', 'inventory', 'team', 'units'];

@Controller()
export class WorkspaceController {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly telegram: TelegramService,
    private readonly whatsapp: WhatsappService,
    private readonly events: EventsService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @SkipThrottle()
  @Get('health')
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new HttpException({ status: 'error', database: 'unreachable' }, 503);
    }
    return { status: 'ok', database: 'ok' };
  }

  @MinAccess('staff')
  @Get('bootstrap')
  bootstrap(@Me() me: Actor) {
    return this.workspace.bootstrap(me);
  }

  /** Live updates. The page reads the stream with `fetch`, so the sign-in header is sent as usual. */
  @MinAccess('staff')
  @SkipThrottle()
  @Get('events')
  stream(@Me() me: Actor, @Req() req: Request, @Res() res: Response) {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.write(': ready\n\n');
    const manager = allows(me.access, 'manager');
    const sub = this.events.stream(me.tenantId).subscribe((e) => {
      if (manager || STAFF_TOPICS.includes(e.topic)) res.write(`data: ${JSON.stringify({ topic: e.topic, id: e.id })}\n\n`);
    });
    // Proxies close silent connections.
    const beat = setInterval(() => res.write(': beat\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(beat);
      sub.unsubscribe();
    });
  }

  @MinAccess('owner')
  @Patch('workspace')
  update(@Me() me: Actor, @Body(new Zod(WorkspacePatch)) body: WorkspacePatch) {
    return this.workspace.update(me, body);
  }

  @MinAccess('staff')
  @Patch('me')
  updateMe(@Me() me: Actor, @Body(new Zod(MePatch)) body: MePatch) {
    return this.workspace.updateMe(me, body);
  }

  @MinAccess('owner')
  @Get('workspace/export')
  async export(@Me() me: Actor, @Res() res: Response) {
    const file = await this.workspace.exportAll(me);
    res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('content-disposition', 'attachment; filename="apartel.xlsx"');
    res.end(file);
  }

  @MinAccess('owner')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('workspace/erase')
  erase(@Me() me: Actor, @Body(new Zod(Erase)) body: z.infer<typeof Erase>) {
    return this.workspace.erase(me, body.password, body.account);
  }

  @MinAccess('owner')
  @Get('integrations')
  integrations(@TenantId() t: string) {
    return this.workspace.integrations(t);
  }

  @MinAccess('owner')
  @HttpCode(200)
  @Post('integrations/telegram')
  connectTelegram(@TenantId() t: string, @Body(new Zod(Token)) body: z.infer<typeof Token>) {
    return this.telegram.connect(t, body.token);
  }

  @MinAccess('owner')
  @HttpCode(200)
  @Post('integrations/telegram/test')
  testTelegram(@Me() me: Actor) {
    return this.workspace.testTelegram(me);
  }

  @MinAccess('owner')
  @Delete('integrations/telegram')
  dropTelegram(@TenantId() t: string) {
    return this.telegram.disconnect(t);
  }

  @MinAccess('owner')
  @HttpCode(200)
  @Post('integrations/whatsapp/qr')
  whatsappQr(@TenantId() t: string) {
    return this.whatsapp.startQr(t);
  }

  @MinAccess('owner')
  @HttpCode(200)
  @Post('integrations/whatsapp/cloud')
  whatsappCloud(@TenantId() t: string, @Body(new Zod(Cloud)) body: z.infer<typeof Cloud>) {
    return this.whatsapp.connectCloud(t, body);
  }

  @MinAccess('owner')
  @Delete('integrations/whatsapp')
  dropWhatsapp(@TenantId() t: string) {
    return this.whatsapp.disconnect(t);
  }

  @MinAccess('staff')
  @Get('notifications')
  notifications(@Me() me: Actor) {
    return this.workspace.notifications(me);
  }

  @MinAccess('staff')
  @HttpCode(200)
  @Post('notifications/read')
  read(@Me() me: Actor, @Body(new Zod(Read)) body: z.infer<typeof Read>) {
    return this.workspace.readNotifications(me, body.id);
  }
}
