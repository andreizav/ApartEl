import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Channels as Data } from '../core/types';
import { Dialog, Empty, Icon, Page, Wait } from '../ui/kit';
import { Feeds, SyncResult, isPrivate } from './feeds';

@Component({
  selector: 'app-channels',
  imports: [FormsModule, RouterLink, Page, Icon, Empty, Wait, Dialog, Feeds],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Площадки', 'Channels')" [note]="t('Брони Airbnb, Booking.com, Vrbo и других сайтов в одном календаре.', 'Bookings from Airbnb, Booking.com, Vrbo and other sites in one calendar.')">
      <ng-container tools>
        @if (linked()) {
          <label class="flex items-center gap-2 text-sm text-soft">{{ t('Обновлять', 'Update') }}
            <select class="input w-auto" [ngModel]="channels.data()?.syncMinutes" (ngModelChange)="schedule($event)">@for (m of periods; track m) { <option [ngValue]="m">{{ period(m) }}</option> }</select></label>
          <button type="button" class="btn btn-primary" [disabled]="work.on()" (click)="sync()"><ui-icon [name]="work.on() ? 'loader-circle' : 'refresh-cw'" />{{ t('Обновить сейчас', 'Update now') }}</button>
        }
      </ng-container>
      @if (channels.data(); as data) {
        @if (!store.activeUnits().length) {
          <ui-empty icon="plug" [title]="t('Сначала добавьте объекты', 'Add your properties first')" [text]="t('Календарь площадки привязывается к квартире.', 'A channel calendar is linked to an apartment.')"><a class="btn btn-primary" routerLink="/properties" [queryParams]="{ add: 1 }">{{ t('Добавить объекты', 'Add properties') }}</a></ui-empty>
        } @else {
          @if (data.lastSyncAt) { <p class="mb-3 text-sm text-soft">{{ t('Последнее обновление', 'Last update') }}: {{ f.moment(data.lastSyncAt) }}</p> }
          @for (g of store.groups(); track g.id) {
            <section class="mb-6">
              <h2 class="mb-2 text-sm font-semibold text-soft">{{ g.name }}</h2>
              <div class="card divide-y divide-line overflow-hidden">
                @for (u of g.units; track u.id) { @if (u.status !== 'Archived' && u.status !== 'Office') {
                  <button type="button" class="row" (click)="editing.set(u.id)">
                    <span class="min-w-0 flex-1 truncate font-medium">{{ u.name }}</span>
                    <span class="flex flex-wrap justify-end gap-1.5">
                      @for (x of feeds(u.id); track x.id) { <span class="chip" [class]="x.lastError ? 'chip-bad' : 'chip-good'" [title]="x.lastError ?? ''"><ui-icon [name]="x.lastError ? 'triangle-alert' : 'check'" [size]="13" />{{ f.source(x.channel) }}</span> }
                      @empty { <span class="text-sm font-medium text-accent-ink">{{ t('Подключить', 'Connect') }}</span> }
                    </span><ui-icon name="chevron-right" class="text-faint" />
                  </button>
                } }
              </div>
            </section>
          }
          <section class="mt-8 max-w-3xl">
            <h2 class="h-section">{{ t('Как это работает', 'How it works') }}</h2>
            <ul class="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm text-soft">
              <li>{{ t('Airbnb и Booking.com дают прямой доступ к аккаунту только сертифицированным партнёрам. Всем остальным доступны календари iCal: даты броней без цен и телефонов.', 'Airbnb and Booking.com give direct account access only to certified partners. Everyone else gets iCal calendars: booking dates without prices or phone numbers.') }}</li>
              <li>{{ t('Цены, имена и телефоны добавит файл: выгрузите отчёт о бронях на площадке и', 'Prices, names and phone numbers come from a file: export the reservations report from the channel and') }} <a class="link" routerLink="/imports">{{ t('загрузите его здесь', 'load it here') }}</a>. {{ t('Брони сопоставятся по датам и коду, без повторов.', 'Bookings are matched by dates and code, without duplicates.') }}</li>
              @if (closedAddress()) { <li class="text-warn">{{ t('ApartEl открыт только в вашей сети, поэтому площадки не увидят даты, занятые в других местах. Закрывайте их на площадках вручную, пока у системы нет адреса в интернете.', 'ApartEl is open only on your network, so channels cannot see dates taken elsewhere. Close those dates on the channels by hand until the system has a public address.') }}</li> }
            </ul>
          </section>
        }
      } @else { <ui-wait [error]="channels.error()" (retry)="channels.reload()" /> }
    </ui-page>
    @if (editing(); as id) { <ui-dialog size="lg" [title]="store.unit(id)?.name ?? ''" (closed)="editing.set(null)"><app-feeds [unitId]="id" /></ui-dialog> }`,
})
export class Channels {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly work = busy();
  readonly editing = signal<string | null>(null);
  readonly periods = [0, 15, 30, 60, 180];
  readonly channels = live(() => this.api.get<Data>('/channels'), ['channels', 'units']);
  readonly linked = computed(() => this.channels.data()?.units.some((u) => u.feeds.length));
  readonly closedAddress = computed(() => isPrivate(this.channels.data()?.units[0]?.exportUrl));

  feeds(id: string) { return this.channels.data()?.units.find((u) => u.unitId === id)?.feeds ?? []; }
  period(m: number) {
    return m === 0 ? this.t('только вручную', 'only by hand') : m < 60 ? this.t(`каждые ${m} минут`, `every ${m} minutes`) : m === 60 ? this.t('каждый час', 'every hour') : this.t('каждые 3 часа', 'every 3 hours');
  }
  async schedule(minutes: number) {
    if (await this.work.run(() => this.api.put('/channels/schedule', { minutes }), this.t('Сохранено', 'Saved'))) this.hub.touch('channels');
  }
  async sync() {
    const r = await this.work.run(() => this.api.post<{ results: SyncResult[] }>('/channels/sync'));
    if (!r) return;
    const sum = (k: 'added' | 'moved' | 'cancelled') => r.results.reduce((s, x) => s + x[k], 0);
    const failed = r.results.filter((x) => x.error).length;
    this.notes.show([
      sum('added') && `${this.t('новых', 'new')}: ${sum('added')}`, sum('moved') && `${this.t('изменено', 'changed')}: ${sum('moved')}`, sum('cancelled') && `${this.t('отменено', 'cancelled')}: ${sum('cancelled')}`, failed && `${this.t('не прочитано календарей', 'calendars not read')}: ${failed}`,
    ].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()) || this.t('Изменений нет', 'No changes'), failed ? 'bad' : 'ok');
    this.hub.touch('channels', 'bookings');
  }
}
