import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ConfigService } from '@nestjs/config';
import { TelegramService } from '../../shared/telegram.service';
import { PrismaService } from '../../shared/prisma.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly telegramService: TelegramService,
    private readonly prisma: PrismaService,
  ) {}

  @OnEvent('booking.created')
  async handleBookingCreated(payload: {
    booking: {
      id: string;
      guestName?: string;
      startDate: Date | string;
      endDate: Date | string;
      price: number;
      source: string;
    };
    tenantId: string;
  }) {
    const { booking, tenantId } = payload;
    await this.sendTelegramNotification(tenantId, booking);
  }

  private async sendTelegramNotification(
    tenantId: string,
    booking: {
      id: string;
      guestName?: string;
      startDate: Date | string;
      endDate: Date | string;
      price: number;
      source: string;
    },
  ) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { tgBotToken: true, tgAdminGroupId: true, defaultCurrency: true },
    });

    const token =
      tenant?.tgBotToken?.trim() ||
      this.configService.get<string>('TELEGRAM_BOT_TOKEN')?.trim();
    const adminGroupId = tenant?.tgAdminGroupId?.trim();

    if (!token || !adminGroupId) {
      return;
    }

    const start = new Date(booking.startDate).toISOString().slice(0, 10);
    const end = new Date(booking.endDate).toISOString().slice(0, 10);
    const currency = tenant?.defaultCurrency || 'USD';
    const message = [
      '*New Booking Created*',
      `Guest: ${booking.guestName || 'Guest'}`,
      `Dates: ${start} → ${end}`,
      `Price: ${booking.price} ${currency}`,
      `Source: ${booking.source}`,
    ].join('\n');

    try {
      await this.telegramService.sendMessage(token, adminGroupId, message);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to send Telegram booking notification: ${msg}`);
    }
  }
}
