import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { forbidden } from '../../shared/app-error';
import { FilesService, MAX_FILE_BYTES, cleanFileName } from '../../shared/files.service';
import { Zod, zText } from '../../shared/zod';
import { RepliesService } from '../ai/replies.service';
import { type Actor, Me, MinAccess, Public, TenantId, allows } from '../auth/access';
import { ClientInput, ClientPatch, InboxService, Outgoing } from './inbox.service';
import { type CloudWebhook, WhatsappService } from './whatsapp.service';

const Kind = z.enum(['guest', 'team']);
type Kind = z.infer<typeof Kind>;
const Send = z.object({ text: zText(4000).default(''), via: z.enum(['whatsapp']).optional() });
const Translate = z.object({ text: zText(5000).min(1), language: zText(5) });

@Controller()
export class InboxController {
  constructor(
    private readonly inbox: InboxService,
    private readonly files: FilesService,
    private readonly replies: RepliesService,
    private readonly whatsapp: WhatsappService,
  ) {}

  @MinAccess('staff')
  @Get('inbox')
  threads(@Me() me: Actor) {
    return this.inbox.threads(me);
  }

  @MinAccess('staff')
  @Get('inbox/:kind/:id')
  messages(@Me() me: Actor, @Param('kind', new Zod(Kind)) kind: Kind, @Param('id') id: string, @Query('before') before?: string) {
    return this.inbox.messages(me, kind, id, before && !Number.isNaN(Date.parse(before)) ? before : undefined);
  }

  @MinAccess('staff')
  @Post('inbox/:kind/:id/read')
  read(@Me() me: Actor, @Param('kind', new Zod(Kind)) kind: Kind, @Param('id') id: string) {
    return this.inbox.markRead(me, kind, id);
  }

  @MinAccess('staff')
  @Post('inbox/:kind/:id')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  async send(
    @Me() me: Actor,
    @Param('kind', new Zod(Kind)) kind: Kind,
    @Param('id') id: string,
    @Body(new Zod(Send)) body: z.infer<typeof Send>,
    @UploadedFile() upload?: Express.Multer.File,
  ) {
    if (kind === 'guest' && !allows(me.access, 'manager')) throw forbidden();
    const out: Outgoing = { text: body.text };
    if (upload) {
      const saved = await this.files.save(me.tenantId, {
        name: cleanFileName(upload.originalname),
        mime: upload.mimetype,
        data: upload.buffer,
      });
      out.file = { fileId: saved.id, name: saved.name, mime: saved.mime, size: saved.size, data: upload.buffer };
    }
    if (kind === 'team') return this.inbox.sendToTeam(me, id, out);
    return this.inbox.sendToGuest(me.tenantId, id, out, me, body.via);
  }

  @Post('inbox/guest/:id/draft')
  draft(@TenantId() t: string, @Param('id') id: string) {
    return this.inbox.createDraft(t, id);
  }

  @MinAccess('staff')
  @Post('translate')
  async translate(@TenantId() t: string, @Body(new Zod(Translate)) body: z.infer<typeof Translate>) {
    return { text: await this.replies.translate(t, body.text, body.language) };
  }

  @Get('clients')
  clients(@TenantId() t: string) {
    return this.inbox.listClients(t);
  }

  @Get('clients/:id')
  async client(@TenantId() t: string, @Param('id') id: string) {
    return this.inbox.clientView(await this.inbox.client(t, id));
  }

  @Post('clients')
  createClient(@TenantId() t: string, @Body(new Zod(ClientInput)) body: ClientInput) {
    return this.inbox.createClient(t, body);
  }

  @Patch('clients/:id')
  updateClient(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(ClientPatch)) body: ClientPatch) {
    return this.inbox.updateClient(t, id, body);
  }

  @Delete('clients/:id')
  removeClient(@TenantId() t: string, @Param('id') id: string) {
    return this.inbox.removeClient(t, id);
  }

  @Public()
  @SkipThrottle()
  @Get('webhooks/whatsapp')
  async verify(@Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string, @Res() res: Response) {
    const ok = await this.whatsapp.verifyWebhook(String(token ?? ''));
    res
      .status(ok ? 200 : 403)
      .type('text/plain')
      .send(ok ? String(challenge ?? '').replace(/[^\w-]/g, '') : 'forbidden');
  }

  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @Post('webhooks/whatsapp')
  async hook(@Req() req: Request & { rawBody?: Buffer }, @Body() body: CloudWebhook) {
    const signature = req.headers['x-hub-signature-256'];
    return { ok: await this.whatsapp.onWebhook(req.rawBody, typeof signature === 'string' ? signature : undefined, body) };
  }
}
