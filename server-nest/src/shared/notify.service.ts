import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventsService } from './events.service';
import { PrismaService } from './prisma.service';

export interface Notice {
  kind: string;
  title: string;
  body?: string;
  link?: string;
  /** One member; without it every manager sees the notice. */
  staffId?: string | null;
}

/** Notices inside the app; managers also get them in Telegram when it is connected. */
@Injectable()
export class NotifyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly bus: EventEmitter2,
  ) {}

  async send(tenantId: string, notice: Notice): Promise<void> {
    await this.prisma.notification.create({
      data: {
        tenantId,
        kind: notice.kind,
        title: notice.title.slice(0, 200),
        body: notice.body?.slice(0, 1000),
        link: notice.link,
        staffId: notice.staffId ?? null,
      },
    });
    this.events.emit(tenantId, 'notifications');
    if (!notice.staffId) this.bus.emit('notice.managers', { tenantId, notice });
  }
}
