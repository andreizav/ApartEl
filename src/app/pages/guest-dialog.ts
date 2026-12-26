import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Booking, Client } from '../core/types';
import { Dialog, Icon } from '../ui/kit';

@Component({
  selector: 'app-guest-dialog',
  imports: [FormsModule, RouterLink, Dialog, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog [title]="client() ? client()!.name : t('Новый гость', 'New guest')" (closed)="closed.emit()">
      <form id="guest" class="grid grid-cols-2 gap-4" (ngSubmit)="save()">
        <label class="field col-span-2"><span>{{ t('Имя', 'Name') }}</span><input class="input" name="name" [ngModel]="d().name" (ngModelChange)="set({ name: $event })" required maxlength="160" /></label>
        <label class="field"><span>{{ t('Телефон', 'Phone') }}</span><input class="input" type="tel" name="phone" [ngModel]="d().phoneNumber" (ngModelChange)="set({ phoneNumber: $event })" maxlength="60" /></label>
        <label class="field"><span>{{ t('Почта', 'Email') }}</span><input class="input" type="email" name="email" [ngModel]="d().email" (ngModelChange)="set({ email: $event })" maxlength="200" /></label>
        <label class="field col-span-2"><span>{{ t('Страна', 'Country') }}</span><input class="input" name="country" [ngModel]="d().country" (ngModelChange)="set({ country: $event })" maxlength="80" /></label>
        <label class="field col-span-2"><span>{{ t('Заметки', 'Notes') }}</span><textarea class="input" name="notes" [ngModel]="d().notes" (ngModelChange)="set({ notes: $event })" maxlength="4000" [placeholder]="t('Пожелания, привычки, договорённости', 'Wishes, habits, agreements')"></textarea></label>
      </form>
      @if (client()) {
        <h3 class="h-section mt-5">{{ t('Проживания', 'Stays') }}</h3>
        <ul class="mt-1 divide-y divide-line">
          @for (b of stays.data() ?? []; track b.id) { <li class="flex items-center justify-between gap-3 py-2 text-sm"><a class="link min-w-0 truncate" routerLink="/calendar" [queryParams]="{ date: b.startDate, booking: b.id }">{{ store.unit(b.unitId)?.name }}</a><span class="shrink-0 text-soft">{{ f.range(b.startDate, b.endDate) }}</span></li> }
          @empty { <li class="py-2 text-sm text-soft">{{ stays.loading() ? t('Загрузка…', 'Loading…') : t('Пока ни одного', 'None yet') }}</li> }
        </ul>
      }
      <ng-container foot>
        @if (client()) { <button type="button" class="btn btn-danger mr-auto" (click)="remove()" [disabled]="work.on()">{{ t('Удалить', 'Delete') }}</button><a class="btn" routerLink="/inbox" [queryParams]="{ guest: client()!.id }" (click)="closed.emit()"><ui-icon name="message-circle" />{{ t('Написать', 'Message') }}</a> }
        <button type="submit" form="guest" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button>
      </ng-container>
    </ui-dialog>`,
})
export class GuestDialog {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly client = input<Client | null>(null);
  readonly closed = output<void>();
  readonly work = busy();
  private readonly edits = signal<Partial<Client>>({});
  readonly d = computed(() => ({ name: '', phoneNumber: '', email: '', country: '', notes: '', ...this.client(), ...this.edits() }));
  readonly stays = live(() => (this.client() ? this.api.get<Booking[]>('/bookings', { clientId: this.client()!.id }) : null), ['bookings']);
  set(p: Partial<Client>) { this.edits.update((e) => ({ ...e, ...p })); }

  async save() {
    const d = this.d();
    if (!d.name.trim()) return this.notes.show(this.t('Напишите имя', 'Enter a name'), 'bad');
    const body = { name: d.name, phoneNumber: d.phoneNumber ?? '', email: d.email ?? '', country: d.country ?? '', notes: d.notes ?? '' };
    if (await this.work.run(() => (this.client() ? this.api.patch(`/clients/${this.client()!.id}`, body) : this.api.post('/clients', body)), this.t('Сохранено', 'Saved'))) this.finish();
  }
  async remove() {
    if (!(await this.notes.confirm({ title: this.t('Удалить гостя?', 'Delete the guest?'), text: this.t('Переписка удалится вместе с карточкой. Брони останутся.', 'The conversation will be deleted too. Bookings stay.'), action: this.t('Удалить', 'Delete'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete(`/clients/${this.client()!.id}`), this.t('Удалено', 'Deleted'))) this.finish();
  }
  private finish() {
    this.hub.touch('inbox');
    this.closed.emit();
  }
}
