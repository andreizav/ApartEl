import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { badRequest } from '../../shared/app-error';
import { MAX_FILE_BYTES, cleanFileName } from '../../shared/files.service';
import { Zod, zId, zText } from '../../shared/zod';
import { type Actor, Me, MinAccess, TenantId } from '../auth/access';
import { AssistantService } from './assistant.service';
import { ProviderInput, ProviderPatch, ProvidersService } from './providers.service';
import { ReceiptsService } from './receipts.service';
import { RepliesService } from './replies.service';

const Order = z.object({ ids: z.array(zId).min(1).max(50) });
const Question = z.object({ text: zText(4000).min(1) });
const Decision = z.object({ accept: z.boolean() });
const Describe = z.object({ language: z.enum(['ru', 'en']).default('ru') });

@Controller('ai')
export class AiController {
  constructor(
    private readonly providers: ProvidersService,
    private readonly receipts: ReceiptsService,
    private readonly replies: RepliesService,
    private readonly assistant: AssistantService,
  ) {}

  @MinAccess('owner')
  @Get('providers')
  list(@TenantId() t: string) {
    return this.providers.list(t);
  }

  @MinAccess('owner')
  @Post('providers')
  create(@TenantId() t: string, @Body(new Zod(ProviderInput)) body: ProviderInput) {
    return this.providers.create(t, body);
  }

  @MinAccess('owner')
  @HttpCode(200)
  @Post('providers/order')
  reorder(@TenantId() t: string, @Body(new Zod(Order)) body: z.infer<typeof Order>) {
    return this.providers.reorder(t, body.ids);
  }

  @MinAccess('owner')
  @Patch('providers/:id')
  update(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(ProviderPatch)) body: ProviderPatch) {
    return this.providers.update(t, id, body);
  }

  @MinAccess('owner')
  @HttpCode(200)
  @Post('providers/:id/test')
  test(@TenantId() t: string, @Param('id') id: string) {
    return this.providers.test(t, id);
  }

  @MinAccess('owner')
  @Delete('providers/:id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.providers.remove(t, id);
  }

  @HttpCode(200)
  @Post('receipt')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  receipt(@TenantId() t: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw badRequest('Выберите фото чека', 'Choose a photo of the receipt');
    return this.receipts.read(t, { name: cleanFileName(file.originalname), mime: file.mimetype, data: file.buffer });
  }

  @HttpCode(200)
  @Post('describe/:unitId')
  async describe(@TenantId() t: string, @Param('unitId') unitId: string, @Body(new Zod(Describe)) body: z.infer<typeof Describe>) {
    return { text: await this.replies.describe(t, unitId, body.language) };
  }

  @Get('assistant')
  history(@Me() me: Actor) {
    return this.assistant.history(me);
  }

  @HttpCode(200)
  @Post('assistant')
  ask(@Me() me: Actor, @Body(new Zod(Question)) body: z.infer<typeof Question>) {
    return this.assistant.ask(me, body.text);
  }

  @Delete('assistant')
  clear(@Me() me: Actor) {
    return this.assistant.clear(me);
  }

  @HttpCode(200)
  @Post('assistant/:messageId/:actionId')
  decide(
    @Me() me: Actor,
    @Param('messageId') messageId: string,
    @Param('actionId') actionId: string,
    @Body(new Zod(Decision)) body: z.infer<typeof Decision>,
  ) {
    return this.assistant.decide(me, messageId, actionId, body.accept);
  }
}
