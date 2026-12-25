import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(private readonly prisma: PrismaService) {}

  async syncUpdates(token: string, tenantId: string) {
    if (!token) return { count: 0, messages: [] };

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) return { count: 0, messages: [] };

    const lastId = tenant.tgLastUpdateId || 0;
    const mainAdminGroupId = tenant.tgAdminGroupId || '';
    const url = `https://api.telegram.org/bot${token}/getUpdates?offset=${lastId + 1}`;

    try {
      const response = await fetch(url);
      if (!response.ok) {
        if (response.status === 401 || response.status === 404) {
          this.logger.warn(`Invalid Telegram token for tenant ${tenantId}`);
          return { count: 0, messages: [] };
        }
        throw new Error(`Telegram API Error: ${response.status}`);
      }

      const json = (await response.json()) as {
        ok: boolean;
        description?: string;
        result?: Array<{
          update_id: number;
          message?: {
            message_id: number;
            date: number;
            text?: string;
            chat: { id: number | string };
            from?: { first_name?: string; last_name?: string };
          };
        }>;
      };

      if (!json.ok) {
        throw new Error(json.description || 'Failed to fetch Telegram updates');
      }

      const updates = json.result ?? [];
      if (updates.length === 0) return { count: 0, messages: [] };

      let processedCount = 0;
      const processedMessages: Array<Awaited<ReturnType<typeof this.prisma.message.create>>> = [];
      let maxUpdateId = lastId;

      for (const update of updates) {
        if (update.update_id > maxUpdateId) {
          maxUpdateId = update.update_id;
        }

        const msg = update.message;
        if (!msg || !msg.text) continue;

        const chatId = msg.chat.id.toString();
        const text = msg.text;
        const senderName = [msg.from?.first_name, msg.from?.last_name]
          .filter(Boolean)
          .join(' ')
          .trim() || `User ${chatId}`;

        if (chatId === mainAdminGroupId) continue;

        let client = await this.prisma.client.findFirst({
          where: { tenantId, platform: 'telegram', platformId: chatId },
        });

        if (!client) {
          client = await this.prisma.client.create({
            data: {
              tenantId,
              phoneNumber: `tg-${chatId}`,
              name: senderName,
              avatar: '',
              email: '',
              address: '',
              country: '',
              platform: 'telegram',
              platformId: chatId,
              status: 'New',
              unreadCount: 1,
              online: true,
              lastActive: new Date(),
              createdAt: new Date(),
              previousBookings: 0,
            },
          });
        }

        const messageId = `tg-${tenantId}-${msg.message_id}`;
        const existingMsg = await this.prisma.message.findUnique({
          where: { id: messageId },
        });

        if (!existingMsg) {
          const newMessage = await this.prisma.message.create({
            data: {
              id: messageId,
              clientId: client.id,
              text,
              sender: 'client',
              timestamp: new Date(msg.date * 1000),
              platform: 'telegram',
              status: 'read',
            },
          });

          await this.prisma.client.update({
            where: { id: client.id },
            data: {
              lastActive: newMessage.timestamp,
              unreadCount: { increment: 1 },
            },
          });

          // Automatically surface guest inquiry in the unified Request Queue if none is active.
          const openRequest = await this.prisma.serviceRequest.findFirst({
            where: {
              tenantId,
              clientId: client.id,
              type: 'inquiry',
              status: { in: ['open', 'in_progress'] },
            },
            select: { id: true },
          });
          if (!openRequest) {
            await this.prisma.serviceRequest.create({
              data: {
                tenantId,
                type: 'inquiry',
                status: 'open',
                priority: 'normal',
                source: 'telegram',
                title: senderName,
                description: text.slice(0, 300),
                clientId: client.id,
              },
            });
          }

          processedCount++;
          processedMessages.push(newMessage);
        }
      }

      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { tgLastUpdateId: maxUpdateId },
      });

      return { count: processedCount, messages: processedMessages };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Telegram sync failed for tenant ${tenantId}: ${msg}`);
      return { count: 0, messages: [] };
    }
  }

  async sendMessage(token: string, chatId: string, text: string) {
    if (!token || !chatId || !text) {
      throw new Error('Missing token, chatId, or text');
    }

    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
      }),
    });

    const result = (await response.json()) as {
      ok: boolean;
      description?: string;
    };
    if (!result.ok) {
      throw new Error(result.description || 'Failed to send Telegram message');
    }
    return result;
  }

  async sendFile(
    token: string,
    chatId: string,
    fileBuffer: Buffer,
    fileName: string,
    mimeType: string,
    caption = '',
  ) {
    if (!token || !chatId || !fileBuffer) {
      throw new Error('Missing token, chatId, or file');
    }

    const isImage = mimeType.startsWith('image/');
    const method = isImage ? 'sendPhoto' : 'sendDocument';
    const url = `https://api.telegram.org/bot${token}/${method}`;

    const formData = new FormData();
    formData.append('chat_id', chatId);
    if (caption) formData.append('caption', caption);

    const fileBlob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
    formData.append(isImage ? 'photo' : 'document', fileBlob, fileName);

    const response = await fetch(url, { method: 'POST', body: formData });
    const result = (await response.json()) as {
      ok: boolean;
      description?: string;
    };
    if (!result.ok) {
      throw new Error(result.description || `Failed to send ${method}`);
    }
    return result;
  }
}
