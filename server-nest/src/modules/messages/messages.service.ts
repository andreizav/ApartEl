import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma.service';
import { TelegramService } from '../../shared/telegram.service';

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly telegramService: TelegramService,
  ) {}

  async saveLocalMessage(
    tenantId: string,
    clientPhone: string,
    text: string,
    sender: string,
    platform = 'direct',
  ) {
    if (!clientPhone?.trim() || !text?.trim()) {
      throw new BadRequestException('Client identifier and text are required');
    }

    const phone = clientPhone.trim();
    let client = await this.prisma.client.findFirst({
      where: { tenantId, OR: [{ id: phone }, { phoneNumber: phone }] },
    });

    if (!client) {
      client = await this.prisma.client.create({
        data: {
          id: `c-${randomUUID()}`,
          tenantId,
          phoneNumber: phone,
          name: phone,
          platform,
          status: 'New',
          unreadCount: 0,
          lastActive: new Date(),
          createdAt: new Date(),
          avatar: '',
          email: '',
          address: '',
          country: '',
        },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        id: `msg-${randomUUID()}`,
        clientId: client.id,
        text: text.trim(),
        sender: sender || 'agent',
        timestamp: new Date(),
        platform: platform || client.platform || 'direct',
        status: 'sent',
      },
    });

    await this.prisma.client.update({
      where: { id: client.id },
      data: { lastActive: new Date() },
    });

    return { success: true, messageId: message.id, message };
  }

  async sendMessage(
    tenantId: string,
    recipientId: string,
    text: string,
    platform = 'telegram',
  ) {
    if (!recipientId?.trim() || !text?.trim()) {
      throw new BadRequestException('Recipient and text are required');
    }

    if (platform !== 'telegram') {
      return this.saveLocalMessage(tenantId, recipientId, text, 'agent', platform);
    }

    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    const token = tenant?.tgBotToken?.trim();
    if (!token) {
      throw new BadRequestException('Telegram bot token is not configured in Settings');
    }

    const client = await this.prisma.client.findFirst({
      where: {
        tenantId,
        OR: [
          { id: recipientId },
          { platformId: recipientId },
          { phoneNumber: recipientId },
          { platformId: recipientId.replace(/^tg-/, '') },
        ],
      },
    });

    const tgChatId = client?.platformId || recipientId.replace(/^tg-/, '');
    const msgId = `msg-${randomUUID()}`;

    if (client) {
      await this.prisma.message.create({
        data: {
          id: msgId,
          clientId: client.id,
          text: text.trim(),
          sender: 'agent',
          timestamp: new Date(),
          platform: 'telegram',
          status: 'sending',
        },
      });
      await this.prisma.client.update({
        where: { id: client.id },
        data: { lastActive: new Date(), status: 'Replied' },
      });
    }

    try {
      await this.telegramService.sendMessage(token, tgChatId, text.trim());
      if (client) {
        await this.prisma.message.update({
          where: { id: msgId },
          data: { status: 'sent' },
        });
      }
      return { success: true, messageId: msgId };
    } catch (err) {
      if (client) {
        await this.prisma.message.update({
          where: { id: msgId },
          data: { status: 'failed' },
        });
      }
      const msg = err instanceof Error ? err.message : 'Failed to send Telegram message';
      throw new ServiceUnavailableException(msg);
    }
  }

  async sendAttachment(
    tenantId: string,
    recipientId: string,
    platform: string,
    file: Express.Multer.File,
    caption?: string,
  ) {
    if (!recipientId || !file) {
      throw new BadRequestException('Recipient and file are required');
    }

    if (platform !== 'telegram') {
      throw new BadRequestException('Attachments are supported for Telegram chats only');
    }

    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    const token = tenant?.tgBotToken?.trim();
    if (!token) {
      throw new BadRequestException('Telegram bot token is not configured in Settings');
    }

    const client = await this.prisma.client.findFirst({
      where: {
        tenantId,
        OR: [
          { id: recipientId },
          { platformId: recipientId },
          { phoneNumber: recipientId },
          { platformId: recipientId.replace(/^tg-/, '') },
        ],
      },
    });

    const tgChatId = client?.platformId || recipientId.replace(/^tg-/, '');
    const msgId = `msg-${randomUUID()}`;
    const attachment = {
      name: file.originalname,
      type: file.mimetype,
      size: file.size,
    };

    if (client) {
      await this.prisma.message.create({
        data: {
          id: msgId,
          clientId: client.id,
          text: `[File] ${file.originalname}`,
          sender: 'agent',
          timestamp: new Date(),
          platform: 'telegram',
          status: 'sending',
          attachment: JSON.stringify(attachment),
        },
      });
      await this.prisma.client.update({
        where: { id: client.id },
        data: { lastActive: new Date() },
      });
    }

    try {
      await this.telegramService.sendFile(
        token,
        tgChatId,
        file.buffer,
        file.originalname,
        file.mimetype,
        caption,
      );
      if (client) {
        await this.prisma.message.update({
          where: { id: msgId },
          data: { status: 'sent' },
        });
      }
      return { success: true, messageId: msgId };
    } catch (err) {
      if (client) {
        await this.prisma.message.update({
          where: { id: msgId },
          data: { status: 'failed' },
        });
      }
      const msg = err instanceof Error ? err.message : 'Failed to send file';
      throw new ServiceUnavailableException(msg);
    }
  }
}
