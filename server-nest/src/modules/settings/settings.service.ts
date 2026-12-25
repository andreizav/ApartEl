import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma.service';
import { TelegramService } from '../../shared/telegram.service';
import { UpdateSettingsDto } from './dto/settings.dto';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly telegramService: TelegramService,
  ) {}

  async getSettings(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');

    return {
      autoDraft: tenant.autoDraft ?? false,
      tgBotToken: tenant.tgBotToken ?? '',
      tgAdminGroupId: tenant.tgAdminGroupId ?? '',
      aiApiKey: tenant.aiApiKey ?? '',
      aiSystemPrompt: tenant.aiSystemPrompt ?? '',
      defaultCurrency: tenant.defaultCurrency ?? 'USD',
    };
  }

  async updateSettings(tenantId: string, settings: UpdateSettingsDto) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const updated = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(settings.name !== undefined && settings.name.trim() && { name: settings.name.trim() }),
        ...(settings.defaultCurrency !== undefined && {
          defaultCurrency: settings.defaultCurrency,
        }),
        ...(settings.autoDraft !== undefined && { autoDraft: settings.autoDraft }),
        ...(settings.tgBotToken !== undefined && { tgBotToken: settings.tgBotToken.trim() }),
        ...(settings.tgAdminGroupId !== undefined && {
          tgAdminGroupId: settings.tgAdminGroupId.trim(),
        }),
        ...(settings.aiApiKey !== undefined && { aiApiKey: settings.aiApiKey.trim() }),
        ...(settings.aiSystemPrompt !== undefined && {
          aiSystemPrompt: settings.aiSystemPrompt,
        }),
        ...(settings.ragSensitivity !== undefined && {
          ragSensitivity: settings.ragSensitivity,
        }),
      },
    });

    return {
      autoDraft: updated.autoDraft,
      tgBotToken: updated.tgBotToken ?? '',
      tgAdminGroupId: updated.tgAdminGroupId ?? '',
      aiApiKey: updated.aiApiKey ?? '',
      aiSystemPrompt: updated.aiSystemPrompt ?? '',
      defaultCurrency: updated.defaultCurrency ?? 'USD',
    };
  }

  async testTelegram(token: string, chatId: string) {
    if (!token || !chatId) {
      throw new BadRequestException('Missing Telegram bot token or chat ID');
    }

    try {
      const text =
        '🔔 *ApartEl Test Notification*\n\nYour bot is successfully connected.';
      const result = await this.telegramService.sendMessage(token, chatId, text);
      return { success: true, result };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('Telegram Unreachable')) {
        throw new ServiceUnavailableException(
          'Cannot reach Telegram servers right now.',
        );
      }
      throw new BadRequestException(msg);
    }
  }

  async syncTelegram(tenantId: string) {
    const settings = await this.getSettings(tenantId);
    const token = settings.tgBotToken;

    if (!token) {
      return { success: false, count: 0, messages: [], error: 'Telegram bot token not configured' };
    }

    try {
      const result = await this.telegramService.syncUpdates(token, tenantId);
      return { success: true, ...result };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Telegram sync failed';
      throw new BadRequestException(msg);
    }
  }
}
