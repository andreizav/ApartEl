import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, live } from '../core/store';
import { Channels } from '../core/types';
import { Copy, Icon, Wait } from '../ui/kit';

export interface SyncResult { feedId: string; added: number; moved: number; cancelled: number; error: string | null }

/** Calendar links of one property: bookings in, busy dates out. */
@Component({
  selector: 'app-feeds',
  imports: [FormsModule, Icon, Wait, Copy],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (mine(); as u) {
      <div class="grid max-w-4xl items-start gap-4 lg:grid-cols-2">
        <section class="card p-4">
          <h3 class="h-section">{{ t('1. Брони с площадок сюда', '1. Bookings from channels') }}</h3>
          <p class="mt-1 text-sm text-soft">{{ t('Скопируйте на площадке ссылку «Экспорт календаря» (iCal) и вставьте её здесь.', 'Copy the "Export calendar" (iCal) link from the channel and paste it here.') }}</p>
          <ul class="mt-3 divide-y divide-line">
            @for (x of u.feeds; track x.id) {
              <li class="flex items-center gap-3 py-2.5"><ui-icon [name]="x.lastError ? 'triangle-alert' : 'circle-check'" [class]="x.lastError ? 'text-bad' : 'text-good'" />
                <span class="min-w-0 flex-1 text-sm"><b class="font-medium">{{ f.source(x.channel) }}</b><span class="block text-[13px]" [class]="x.lastError ? 'text-bad' : 'text-soft'">{{ x.lastError || (x.lastSyncAt ? t('Обновлено', 'Updated') + ' ' + f.when(x.lastSyncAt) + ', ' + prefs.plural(x.lastCount, ['бронь', 'брони', 'броней'], ['booking', 'bookings']) : t('Ещё не читали', 'Not read yet')) }}</span></span>
                <button type="button" class="btn btn-quiet btn-sm btn-icon" (click)="remove(x.id, x.channel)" [attr.aria-label]="t('Отключить', 'Disconnect') + ' ' + f.source(x.channel)"><ui-icon name="x" [size]="16" /></button></li>
            }
          </ul>
          <form class="mt-2 flex gap-2" (ngSubmit)="add()"><input class="input" type="url" name="url" [(ngModel)]="url" placeholder="https://…/calendar.ics" [attr.aria-label]="t('Ссылка на календарь', 'Calendar link')" /><button class="btn btn-primary" [disabled]="work.on() || !url">@if (work.on()) { <ui-icon name="loader-circle" /> }{{ t('Подключить', 'Connect') }}</button></form>
          <details class="mt-3 text-sm"><summary class="link">{{ t('Где взять ссылку', 'Where to find the link') }}</summary>
            <p class="mt-2"><b class="font-medium">Airbnb.</b> {{ t('Календарь → объявление → «Доступность» → «Подключиться к другому сайту» → скопируйте ссылку Airbnb.', 'Calendar → listing → Availability → Connect to another website → copy the Airbnb link.') }}</p>
            <p class="mt-2"><b class="font-medium">Booking.com.</b> {{ t('Экстранет → «Цены и доступность» → «Синхронизация календарей» → «Экспортировать календарь».', 'Extranet → Rates & Availability → Sync calendars → Export calendar.') }}</p></details>
        </section>
        <section class="card p-4">
          <h3 class="h-section">{{ t('2. Занятые даты на площадки', '2. Busy dates to channels') }}</h3>
          <p class="mt-1 text-sm text-soft">{{ t('Вставьте эту ссылку на площадке в «Импорт календаря»: она закроет даты, занятые в других местах.', 'Paste this link into "Import calendar" on the channel: it closes dates taken elsewhere.') }}</p>
          @for (c of exports; track c.id) {
            <div class="mt-3 flex items-center gap-2"><span class="min-w-0 flex-1"><span class="block text-sm font-medium">{{ c.name || t('Другие', 'Others') }}</span><span class="block truncate text-[13px] text-faint">{{ u.exportUrl + c.query }}</span></span><ui-copy small [text]="u.exportUrl + c.query" /></div>
          }
          @if (closedAddress()) { <p class="notice notice-warn mt-4"><ui-icon name="triangle-alert" class="text-warn" /><span>{{ t('Сейчас ApartEl открыт только в вашей сети, поэтому Airbnb и Booking эту ссылку не прочитают. Приём броней с площадок работает и так. Нужен адрес в интернете с https.', 'ApartEl is open only on your network, so Airbnb and Booking cannot read this link. Receiving bookings works anyway. A public https address is needed.') }}</span></p> }
        </section>
      </div>
    } @else { <ui-wait [error]="channels.error()" (retry)="channels.reload()" /> }`,
})
export class Feeds {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly unitId = input.required<string>();
  readonly work = busy();
  readonly channels = live(() => this.api.get<Channels>('/channels'), ['channels', 'units']);
  readonly mine = computed(() => this.channels.data()?.units.find((u) => u.unitId === this.unitId()));
  readonly closedAddress = computed(() => isPrivate(this.mine()?.exportUrl));
  /** The link for a channel leaves out its own bookings: it already knows them. */
  readonly exports = [{ id: 'airbnb', name: 'Airbnb', query: '?skip=airbnb' }, { id: 'booking', name: 'Booking.com', query: '?skip=booking' }, { id: 'all', name: '', query: '' }];
  url = '';

  async add() {
    const r = await this.work.run(() => this.api.post<SyncResult & { error?: string | null }>('/channels/feeds', { unitId: this.unitId(), url: this.url.trim() }));
    if (!r) return;
    this.url = '';
    this.notes.show(this.t('Календарь подключён', 'Calendar connected'));
    this.hub.touch('channels', 'bookings');
  }
  async remove(id: string, channel: string) {
    if (!(await this.notes.confirm({ title: `${this.t('Отключить', 'Disconnect')} ${this.f.source(channel)}?`, text: this.t('Полученные брони останутся, но больше не будут обновляться.', 'Bookings already received stay but will no longer be updated.'), action: this.t('Отключить', 'Disconnect'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete(`/channels/feeds/${id}`))) this.hub.touch('channels', 'bookings');
  }
}

/** Channels read calendars from their own servers, so a home address does not work for them. */
export function isPrivate(url?: string): boolean {
  if (!url) return false;
  const u = new URL(url);
  return u.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(u.hostname) || !u.hostname.includes('.') || u.hostname.endsWith('.local');
}
