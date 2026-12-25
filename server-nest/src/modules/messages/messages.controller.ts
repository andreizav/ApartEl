import {
  Body,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MessagesService } from './messages.service';
import { AuthGuard } from '../auth/auth.guard';
import { TenantId } from '../auth/user.decorator';
import { SaveLocalMessageDto, SendMessageDto } from './dto/message.dto';

@Controller('messages')
@UseGuards(AuthGuard)
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post('send')
  sendMessage(@TenantId() tenantId: string, @Body() body: SendMessageDto) {
    return this.messagesService.sendMessage(
      tenantId,
      body.recipientId,
      body.text,
      body.platform,
    );
  }

  @Post('save')
  saveLocalMessage(
    @TenantId() tenantId: string,
    @Body() body: SaveLocalMessageDto,
  ) {
    return this.messagesService.saveLocalMessage(
      tenantId,
      body.clientPhone,
      body.text,
      body.sender || 'agent',
      body.platform,
    );
  }

  @Post('send/attachment')
  @UseInterceptors(FileInterceptor('file'))
  sendAttachment(
    @TenantId() tenantId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { recipientId: string; platform?: string; caption?: string },
  ) {
    return this.messagesService.sendAttachment(
      tenantId,
      body.recipientId,
      body.platform || 'telegram',
      file,
      body.caption,
    );
  }
}
