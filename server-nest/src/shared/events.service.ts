import { Injectable } from '@nestjs/common';
import { Subject, filter } from 'rxjs';

/** Parts of the workspace that open screens reload when they change. */
export type Topic =
  | 'bookings'
  | 'tasks'
  | 'inbox'
  | 'team'
  | 'units'
  | 'finance'
  | 'inventory'
  | 'channels'
  | 'imports'
  | 'notifications'
  | 'settings'
  | 'ai';

export interface LiveEvent {
  tenantId: string;
  topic: Topic;
  id?: string;
}

@Injectable()
export class EventsService {
  private readonly bus = new Subject<LiveEvent>();

  emit(tenantId: string, topic: Topic, id?: string): void {
    this.bus.next({ tenantId, topic, id });
  }

  stream(tenantId: string) {
    return this.bus.pipe(filter((e) => e.tenantId === tenantId));
  }
}
