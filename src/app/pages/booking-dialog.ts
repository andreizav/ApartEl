import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { addDays, daysBetween } from '../core/dates';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store } from '../core/store';
import { Booking, BookingStatus, Source } from '../core/types';
import { Copy, Dialog, Icon } from '../ui/kit';

@Component({
  selector: 'app-booking-dialog',
  imports: [FormsModule, RouterLink, Dialog, Icon, Copy],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog [title]="booking() ? t('Бронь', 'Booking') : closing() ? t('Закрыть даты', 'Close dates') : t('Новая бронь', 'New booking')" (closed)="closed.emit()">
      <form id="booking" class="grid grid-cols-2 gap-4" (ngSubmit)="save()">
        @if (!booking()) {
          <div class="segment col-span-2 justify-self-start" role="group">
            <button type="button" [attr.aria-pressed]="!closing()" (click)="kind('direct')">{{ t('Гость', 'Guest') }}</button>
            <button type="button" [attr.aria-pressed]="closing()" (click)="kind('blocked')">{{ t('Закрыть даты', 'Close dates') }}</button>
          </div>
        }
        <label class="field col-span-2"><span>{{ t('Объект', 'Property') }}</span>
          <select class="input" name="unit" [ngModel]="d().unitId" (ngModelChange)="set({ unitId: $event })" [disabled]="fromChannel()" required>
            @for (g of store.groups(); track g.id) { <optgroup [label]="g.name">@for (u of g.units; track u.id) { <option [value]="u.id">{{ u.name }}</option> }</optgroup> }
          </select></label>
        <label class="field"><span>{{ t('Заезд', 'Check-in') }}</span><input class="input" type="date" name="start" [ngModel]="d().startDate" (ngModelChange)="start($event)" [disabled]="fromChannel()" required /></label>
        <label class="field"><span>{{ t('Выезд', 'Check-out') }}</span><input class="input" type="date" name="end" [ngModel]="d().endDate" (ngModelChange)="set({ endDate: $event })" [min]="next()" [disabled]="fromChannel()" required /></label>
        @if (closing()) {
          <label class="field col-span-2"><span>{{ t('Причина', 'Reason') }}</span><textarea class="input" name="note" [ngModel]="d().description" (ngModelChange)="set({ description: $event })" [placeholder]="t('Например: ремонт', 'For example: repairs')"></textarea></label>
        } @else {
          <label class="field"><span>{{ t('Имя гостя', 'Guest name') }}</span><input class="input" name="guest" [ngModel]="d().guestName" (ngModelChange)="set({ guestName: $event })" maxlength="160" autocomplete="off" /></label>
          <label class="field"><span>{{ t('Телефон', 'Phone') }}</span><input class="input" type="tel" name="phone" [ngModel]="d().guestPhone" (ngModelChange)="set({ guestPhone: $event })" maxlength="60" autocomplete="off" /></label>
          <label class="field"><span>{{ t('Сумма за всё', 'Total price') }}, {{ d().currency }}</span><input class="input" type="number" name="price" min="0" step="0.01" inputmode="decimal" [ngModel]="d().price" (ngModelChange)="price($event)" />
            <span class="hint">{{ prefs.plural(nights(), ['ночь', 'ночи', 'ночей'], ['night', 'nights']) }}@if (nights() > 0 && d().price) { · {{ f.money(d().price / nights(), d().currency) }} {{ t('за ночь', 'a night') }} }</span></label>
          <label class="field"><span>{{ t('Оплачено', 'Paid') }}, {{ d().currency }}</span><input class="input" type="number" name="paid" min="0" step="0.01" inputmode="decimal" [ngModel]="d().paid" (ngModelChange)="set({ paid: +$event || 0 })" />
            @if (d().price > d().paid) { <button type="button" class="link self-start text-[13px]" (click)="set({ paid: d().price })">{{ t('Оплачено полностью', 'Paid in full') }}</button> } @else if (d().price) { <span class="hint text-good">{{ t('Оплачено полностью', 'Paid in full') }}</span> }</label>
          <label class="field"><span>{{ t('Откуда', 'Source') }}</span>
            <select class="input" name="source" [ngModel]="d().source" (ngModelChange)="set({ source: $event })" [disabled]="fromChannel()">@for (s of sources; track s) { <option [value]="s">{{ f.source(s) }}</option> }</select></label>
          <label class="field"><span>{{ t('Состояние', 'Status') }}</span>
            <select class="input" name="status" [ngModel]="d().status" (ngModelChange)="set({ status: $event })">@for (s of statuses; track s) { <option [value]="s">{{ f.status(s) }}</option> }</select></label>
          <label class="field"><span>{{ t('Гостей', 'Guests') }}</span><input class="input" type="number" name="guests" min="0" max="100" inputmode="numeric" [ngModel]="d().guests" (ngModelChange)="set({ guests: $event })" /></label>
          <label class="field"><span>{{ t('Комиссия площадки', 'Channel commission') }}</span><input class="input" type="number" name="commission" min="0" step="0.01" inputmode="decimal" [ngModel]="d().commission" (ngModelChange)="set({ commission: +$event || 0 })" /></label>
          <label class="field col-span-2"><span>{{ t('Заметка', 'Note') }}</span><textarea class="input" name="note" [ngModel]="d().description" (ngModelChange)="set({ description: $event })" maxlength="4000"></textarea></label>
        }
      </form>
      @if (booking(); as b) {
        @if (fromChannel()) { <p class="notice mt-4"><ui-icon name="info" /><span>{{ t('Даты и отмена приходят с площадки ' + f.source(b.source) + '. Остальное можно дополнить здесь.', 'Dates and cancellation come from ' + f.source(b.source) + '. You can add the rest here.') }}@if (b.externalRef) { {{ t('Код брони', 'Code') }}: <b>{{ b.externalRef }}</b> }</span></p> }
        @if (b.source !== 'blocked') {
          <section class="mt-5 rounded-xl bg-sunken p-4">
            <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="h-section">{{ t('Сообщение о заезде', 'Arrival message') }}</h3><ui-copy small [text]="arrival()" /></div>
            <p class="mt-2 whitespace-pre-line text-sm text-soft">{{ arrival() }}</p>
            @if (b.clientId) { <a class="link mt-3 inline-block text-sm" [routerLink]="['/inbox']" [queryParams]="{ guest: b.clientId, text: arrival() }">{{ t('Отправить гостю', 'Send to the guest') }}</a> }
          </section>
        }
      }
      <ng-container foot>
        @if (booking() && !fromChannel()) { <button type="button" class="btn btn-danger mr-auto" (click)="remove()" [disabled]="work.on()">{{ t('Удалить', 'Delete') }}</button> }
        <button type="button" class="btn" (click)="closed.emit()">{{ t('Отмена', 'Cancel') }}</button>
        <button type="submit" form="booking" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button>
      </ng-container>
    </ui-dialog>`,
})
export class BookingDialog {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly notes = inject(Notes);
  private readonly live = inject(Live);
  readonly booking = input<Booking | null>(null);
  readonly preset = input<{ unitId?: string; startDate?: string; endDate?: string }>({});
  readonly closed = output<void>();
  readonly work = busy();
  readonly sources: Source[] = ['direct', 'airbnb', 'booking', 'vrbo', 'expedia', 'other'];
  readonly statuses: BookingStatus[] = ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled'];
  private readonly edits = signal<Partial<Booking>>({});
  /** The price follows the nights until it is typed by hand. */
  private touched = false;

  private readonly base = computed<Booking>(() => {
    const p = this.preset();
    const startDate = p.startDate ?? this.store.today();
    const unit = this.store.unit(p.unitId) ?? this.store.activeUnits()[0];
    const endDate = p.endDate ?? addDays(startDate, 1);
    return this.booking() ?? {
      id: '', unitId: unit?.id ?? '', guestName: '', guestPhone: '', startDate, endDate, source: 'direct', status: 'confirmed',
      price: (unit?.basePrice ?? 0) * daysBetween(startDate, endDate), currency: this.store.ws().defaultCurrency, paid: 0, commission: 0, guests: null, description: '', externalRef: null, feedId: null, clientId: null,
    };
  });
  readonly d = computed<Booking>(() => ({ ...this.base(), ...this.edits() }));
  readonly nights = computed(() => Math.max(0, daysBetween(this.d().startDate, this.d().endDate) || 0));
  readonly next = computed(() => addDays(this.d().startDate || this.store.today(), 1));
  readonly closing = computed(() => this.d().source === 'blocked');
  readonly fromChannel = computed(() => Boolean(this.booking()?.feedId));

  readonly arrival = computed(() => {
    const d = this.d();
    const u = this.store.unit(d.unitId);
    const ws = this.store.ws();
    return [
      `${this.t('Здравствуйте', 'Hello')}${d.guestName && !/^(airbnb|booking\.com)$/i.test(d.guestName) ? `, ${d.guestName}` : ''}!`,
      `${this.t('Ждём вас', 'We are expecting you')} ${this.f.day(d.startDate)} ${this.t('с', 'from')} ${ws.checkInTime}. ${this.t('Выезд', 'Check-out')} ${this.f.day(d.endDate)} ${this.t('до', 'until')} ${ws.checkOutTime}.`,
      u?.officialAddress ? `${this.t('Адрес', 'Address')}: ${u.officialAddress}` : '',
      u?.accessCodes ? `${this.t('Как войти', 'Entry')}: ${u.accessCodes}` : '',
      u?.wifiSsid ? `Wi-Fi: ${u.wifiSsid}${u.wifiPassword ? `, ${this.t('пароль', 'password')} ${u.wifiPassword}` : ''}` : '',
      u?.checkInInfo ?? '', u?.houseRules ? `${this.t('Правила', 'House rules')}: ${u.houseRules}` : '',
    ].filter(Boolean).join('\n');
  });

  set(patch: Partial<Booking>) {
    this.edits.update((e) => ({ ...e, ...patch }));
    if (this.touched || this.booking() || !(patch.unitId || patch.startDate || patch.endDate)) return;
    this.edits.update((e) => ({ ...e, price: (this.store.unit(this.d().unitId)?.basePrice ?? 0) * this.nights() }));
  }
  kind(source: Source) { this.set({ source }); }
  price(v: number | null) { this.touched = true; this.set({ price: Number(v) || 0 }); }
  start(startDate: string) {
    if (!startDate) return;
    // Moving the check-in keeps the length of the stay.
    const n = Math.max(1, this.nights());
    this.set({ startDate, endDate: addDays(startDate, n) });
  }

  async save() {
    const d = this.d();
    if (!d.unitId || d.endDate <= d.startDate) return this.notes.show(this.t('Проверьте объект и даты', 'Check the property and dates'), 'bad');
    const own = this.fromChannel() ? {} : { unitId: d.unitId, startDate: d.startDate, endDate: d.endDate, source: d.source };
    const body = {
      ...own, guestName: d.guestName, guestPhone: d.guestPhone || null, status: d.status, price: this.closing() ? 0 : d.price, currency: d.currency ?? undefined,
      paid: d.paid, commission: d.commission, guests: d.guests || null, description: d.description || null,
    };
    const ok = await this.work.run(() => (this.booking() ? this.api.patch(`/bookings/${d.id}`, body) : this.api.post('/bookings', body)), this.t('Сохранено', 'Saved'));
    if (ok) this.finish();
  }
  async remove() {
    const yes = await this.notes.confirm({ title: this.t('Удалить бронь?', 'Delete the booking?'), text: this.t('Исчезнут также доход и незавершённая уборка по ней. Чтобы сохранить историю, лучше поставить «Отменена».', 'Its income and unfinished cleaning will disappear too. To keep the history, set it to "Cancelled" instead.'), action: this.t('Удалить', 'Delete'), danger: true });
    if (yes && (await this.work.run(() => this.api.delete(`/bookings/${this.d().id}`), this.t('Удалено', 'Deleted')))) this.finish();
  }
  private finish() {
    this.live.touch('bookings', 'finance', 'tasks');
    this.closed.emit();
  }
}
