import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { live } from '../core/store';
import { Client } from '../core/types';
import { Avatar, Empty, Icon, Page, Wait } from '../ui/kit';
import { GuestDialog } from './guest-dialog';

@Component({
  selector: 'app-guests',
  imports: [FormsModule, Page, Icon, Avatar, Empty, Wait, GuestDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Гости', 'Guests')">
      <ng-container tools>
        @if ((clients.data()?.length ?? 0) > 5) { <input type="search" class="input w-56" [ngModel]="query()" (ngModelChange)="query.set($event)" [placeholder]="t('Имя, телефон, почта', 'Name, phone, email')" [attr.aria-label]="t('Найти гостя', 'Find a guest')" /> }
        <button type="button" class="btn btn-primary" (click)="editing.set('new')"><ui-icon name="plus" />{{ t('Гость', 'Guest') }}</button>
      </ng-container>
      @if (clients.data(); as all) {
        @if (list().length) {
          <div class="card divide-y divide-line overflow-hidden">
            @for (c of list(); track c.id) {
              <button type="button" class="row" (click)="editing.set(c)">
                <ui-avatar [name]="c.name" />
                <span class="min-w-0 flex-1"><span class="block truncate font-medium">{{ c.name }}</span><span class="block truncate text-sm text-soft">{{ contacts(c) }}</span></span>
                @if (c.notes) { <span class="hidden max-w-xs truncate text-sm text-faint md:block">{{ c.notes }}</span> }
                @if (c.stays) { <span class="chip shrink-0">{{ prefs.plural(c.stays, ['проживание', 'проживания', 'проживаний'], ['stay', 'stays']) }}</span> }
              </button>
            }
          </div>
          @if (total() > list().length) { <p class="mt-3 text-center text-sm text-soft">{{ t('Показаны первые', 'Showing the first') }} {{ list().length }} {{ t('из', 'of') }} {{ total() }}. <button type="button" class="link" (click)="limit.set(limit() + 200)">{{ t('Показать ещё', 'Show more') }}</button></p> }
        } @else if (all.length) { <ui-empty icon="search" [title]="t('Никого не нашлось', 'Nobody found')" /> }
        @else { <ui-empty icon="users" [title]="t('Гостей пока нет', 'No guests yet')" [text]="t('Карточки появляются сами из броней и сообщений. Список можно загрузить и из файла.', 'Cards appear from bookings and messages. A list can also be loaded from a file.')" /> }
      } @else { <ui-wait [error]="clients.error()" (retry)="clients.reload()" /> }
    </ui-page>
    @if (editing(); as c) { <app-guest-dialog [client]="c === 'new' ? null : c" (closed)="editing.set(null)" /> }`,
})
export class Guests {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  private readonly api = inject(Api);
  readonly query = signal('');
  readonly limit = signal(200);
  readonly editing = signal<Client | 'new' | null>(null);
  readonly clients = live(() => this.api.get<Client[]>('/clients'), ['inbox', 'bookings', 'imports']);
  private readonly matching = computed(() => {
    const q = this.query().trim().toLowerCase();
    return (this.clients.data() ?? []).filter((c) => !q || [c.name, c.phoneNumber, c.email, c.notes].join(' ').toLowerCase().includes(q));
  });
  readonly total = computed(() => this.matching().length);
  readonly list = computed(() => this.matching().slice(0, this.limit()));
  contacts(c: Client) { return [c.phoneNumber, c.email, c.country].filter(Boolean).join(' · ') || this.t('Нет контактов', 'No contacts'); }
}
