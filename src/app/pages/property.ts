import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { addDays, monthEnd } from '../core/dates';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Booking, Item, Photo, Summary, Task, Unit } from '../core/types';
import { Empty, Icon, Menu } from '../ui/kit';
import { BookingDialog } from './booking-dialog';
import { Feeds } from './feeds';
import { Photos } from './photos';
import { TaskDialog } from './task-dialog';

type Tab = 'about' | 'guest' | 'channels' | 'activity';

@Component({
  selector: 'app-property',
  imports: [FormsModule, RouterLink, Icon, Menu, Empty, Photos, Feeds, BookingDialog, TaskDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-7' },
  template: `
    @if (unit(); as u) {
      <a class="link inline-flex items-center gap-1 text-sm" routerLink="/properties"><ui-icon name="chevron-left" [size]="16" />{{ t('Объекты', 'Properties') }}</a>
      <div class="mb-5 mt-2 flex flex-wrap items-center gap-3">
        <div class="min-w-0 flex-1 basis-60"><h1 class="text-2xl font-semibold tracking-tight">{{ u.name }}</h1><p class="text-sm text-soft">{{ group()?.name }}@if (u.officialAddress) { · {{ u.officialAddress }} }</p></div>
        <button type="button" class="btn" (click)="tasking.set('new')"><ui-icon name="plus" />{{ t('Задача', 'Task') }}</button>
        <button type="button" class="btn" (click)="booking.set({ booking: null })"><ui-icon name="plus" />{{ t('Бронь', 'Booking') }}</button>
        <ui-menu>
          <button type="button" class="btn btn-quiet justify-start" (click)="quick({ status: u.status === 'Archived' ? 'Active' : 'Archived' })"><ui-icon name="package" />{{ u.status === 'Archived' ? t('Вернуть из архива', 'Unarchive') : t('В архив', 'Archive') }}</button>
          <button type="button" class="btn btn-quiet justify-start !text-bad" (click)="remove()"><ui-icon name="trash-2" />{{ t('Удалить навсегда', 'Delete forever') }}</button>
        </ui-menu>
      </div>
      <div class="no-scrollbar -mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0"><div class="segment" role="tablist">
        @for (x of tabs(); track x.id) { <button type="button" role="tab" class="whitespace-nowrap" [attr.aria-selected]="tab() === x.id" (click)="tab.set(x.id)">{{ x.name }}</button> }
      </div></div>

      @switch (tab()) {
        @case ('about') {
          <section class="mb-6"><app-photos [photos]="u.photos" (changed)="photos($event)" /></section>
          <form class="grid grid-cols-2 gap-4 sm:grid-cols-4" (ngSubmit)="save()">
            <label class="field col-span-2"><span>{{ t('Название', 'Name') }}</span><input class="input" name="name" [ngModel]="d().name" (ngModelChange)="set({ name: $event })" required maxlength="160" /></label>
            <label class="field col-span-2"><span>{{ t('Здание или группа', 'Building or group') }}</span><input class="input" name="group" list="groups" [ngModel]="groupName() ?? group()?.name" (ngModelChange)="groupName.set($event)" maxlength="160" /><datalist id="groups">@for (g of store.groups(); track g.id) { <option [value]="g.name"></option> }</datalist></label>
            <label class="field col-span-2 sm:col-span-4"><span>{{ t('Адрес', 'Address') }}</span><input class="input" name="address" [ngModel]="d().officialAddress" (ngModelChange)="set({ officialAddress: $event })" maxlength="300" />
              @if (d().officialAddress; as a) { <a class="link self-start text-[13px]" target="_blank" rel="noopener" [href]="'https://www.openstreetmap.org/search?query=' + enc(a)">{{ t('Показать на карте', 'Show on the map') }}</a> }</label>
            <label class="field"><span>{{ t('Цена за ночь', 'Per night') }}, {{ store.ws().defaultCurrency }}</span><input class="input" type="number" name="price" min="0" step="0.01" inputmode="decimal" [ngModel]="d().basePrice" (ngModelChange)="set({ basePrice: +$event || 0 })" /></label>
            <label class="field"><span>{{ t('Уборка', 'Cleaning') }}, {{ store.ws().defaultCurrency }}</span><input class="input" type="number" name="clean" min="0" step="0.01" inputmode="decimal" [ngModel]="d().cleaningFee" (ngModelChange)="set({ cleaningFee: +$event || 0 })" /></label>
            <label class="field"><span>{{ t('Гостей', 'Guests') }}</span><input class="input" type="number" name="guests" min="0" max="100" [ngModel]="d().maxGuests" (ngModelChange)="set({ maxGuests: $event })" /></label>
            <label class="field"><span>{{ t('Спален', 'Bedrooms') }}</span><input class="input" type="number" name="rooms" min="0" max="50" [ngModel]="d().bedrooms" (ngModelChange)="set({ bedrooms: $event })" /></label>
            <label class="field col-span-2"><span>{{ t('Кто убирает', 'Cleaner') }}</span><select class="input" name="cleaner" [ngModel]="d().assignedCleanerId ?? ''" (ngModelChange)="set({ assignedCleanerId: $event || null })"><option value="">{{ t('Не назначен', 'Nobody') }}</option>@for (m of store.team(); track m.id) { <option [value]="m.id">{{ m.name }}</option> }</select><span class="hint">{{ t('Уборки после выезда назначаются этому человеку', 'Cleanings after check-out go to this person') }}</span></label>
            <label class="field col-span-2"><span>{{ t('Состояние', 'Status') }}</span><select class="input" name="status" [ngModel]="d().status" (ngModelChange)="set({ status: $event })"><option value="Active">{{ t('Сдаётся', 'Active') }}</option><option value="Maintenance">{{ t('Ремонт', 'Repairs') }}</option><option value="Office">{{ t('Не сдаётся: офис, склад', 'Not for rent: office, storage') }}</option><option value="Archived">{{ t('В архиве', 'Archived') }}</option></select></label>
            <div class="field col-span-2 sm:col-span-4"><span class="flex flex-wrap items-center justify-between gap-2"><span>{{ t('Описание для объявления', 'Listing description') }}</span>
                @if (store.boot()?.ai?.configured) { <button type="button" class="btn btn-sm" [disabled]="writing.on()" (click)="write()"><ui-icon [name]="writing.on() ? 'loader-circle' : 'sparkles'" [size]="16" />{{ t('Написать с ИИ', 'Write with AI') }}</button> }</span>
              <textarea class="input" name="text" [ngModel]="d().description" (ngModelChange)="set({ description: $event })" maxlength="6000" [attr.aria-label]="t('Описание', 'Description')"></textarea></div>
            <label class="field col-span-2 sm:col-span-4"><span>{{ t('Другие названия в файлах, по одному в строке', 'Other names in files, one per line') }}</span><textarea class="input !min-h-[3rem]" name="aliases" [ngModel]="d().aliases" (ngModelChange)="set({ aliases: $event })" maxlength="1000"></textarea><span class="hint">{{ t('По ним загрузка узнаёт этот объект', 'Imports recognise the property by them') }}</span></label>
            <label class="field col-span-2 sm:col-span-4"><span>{{ t('Заметки для команды', 'Notes for the team') }}</span><textarea class="input" name="notes" [ngModel]="d().notes" (ngModelChange)="set({ notes: $event })" maxlength="4000" [placeholder]="t('Где лежит бельё, что проверить', 'Where the linen is, what to check')"></textarea></label>
          </form>
        }
        @case ('guest') {
          <p class="notice mb-4 max-w-3xl"><ui-icon name="sparkles" /><span>{{ t('Эти сведения попадают в сообщение о заезде и в ответы ИИ. Коды дверей ИИ называет только гостю с текущей бронью.', 'This goes into the arrival message and AI replies. The AI tells door codes only to a guest with a current booking.') }}</span></p>
          <form class="grid max-w-3xl grid-cols-2 gap-4" (ngSubmit)="save()">
            <label class="field"><span>{{ t('Сеть Wi-Fi', 'Wi-Fi network') }}</span><input class="input" name="ssid" [ngModel]="d().wifiSsid" (ngModelChange)="set({ wifiSsid: $event })" maxlength="100" autocomplete="off" /></label>
            <label class="field"><span>{{ t('Пароль Wi-Fi', 'Wi-Fi password') }}</span><input class="input" name="wpass" [ngModel]="d().wifiPassword" (ngModelChange)="set({ wifiPassword: $event })" maxlength="100" autocomplete="off" /></label>
            <label class="field col-span-2"><span>{{ t('Как войти: коды, ключи', 'Entry: codes, keys') }}</span><textarea class="input" name="codes" [ngModel]="d().accessCodes" (ngModelChange)="set({ accessCodes: $event })" maxlength="500"></textarea></label>
            <label class="field col-span-2"><span>{{ t('Как добраться и заселиться', 'Directions and check-in') }}</span><textarea class="input" name="info" [ngModel]="d().checkInInfo" (ngModelChange)="set({ checkInInfo: $event })" maxlength="4000"></textarea></label>
            <label class="field col-span-2"><span>{{ t('Правила дома', 'House rules') }}</span><textarea class="input" name="rules" [ngModel]="d().houseRules" (ngModelChange)="set({ houseRules: $event })" maxlength="4000"></textarea></label>
          </form>
        }
        @case ('channels') {
          <app-feeds [unitId]="u.id" />
          <form class="mt-6 grid max-w-3xl gap-4 sm:grid-cols-2" (ngSubmit)="save()">
            <label class="field"><span>{{ t('Объявление на Airbnb', 'Airbnb listing') }}</span><input class="input" type="url" name="airbnb" [ngModel]="d().airbnbUrl" (ngModelChange)="set({ airbnbUrl: $event })" maxlength="500" />@if (u.airbnbUrl) { <a class="link self-start text-[13px]" [href]="u.airbnbUrl" target="_blank" rel="noopener">{{ t('Открыть', 'Open') }}</a> }</label>
            <label class="field"><span>{{ t('Объявление на Booking.com', 'Booking.com listing') }}</span><input class="input" type="url" name="bookingurl" [ngModel]="d().bookingUrl" (ngModelChange)="set({ bookingUrl: $event })" maxlength="500" />@if (u.bookingUrl) { <a class="link self-start text-[13px]" [href]="u.bookingUrl" target="_blank" rel="noopener">{{ t('Открыть', 'Open') }}</a> }</label>
          </form>
        }
        @case ('activity') {
          <div class="grid items-start gap-6 lg:grid-cols-2">
            <section><div class="mb-2 flex items-baseline justify-between"><h2 class="h-section">{{ t('Ближайшие брони', 'Upcoming bookings') }}</h2><a class="link text-sm" routerLink="/calendar">{{ t('Календарь', 'Calendar') }}</a></div>
              <div class="card divide-y divide-line overflow-hidden">
                @for (b of upcoming(); track b.id) { <button type="button" class="row" (click)="booking.set({ booking: b })"><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">{{ b.guestName || f.source(b.source) }}</span><span class="block text-[13px] text-soft">{{ f.range(b.startDate, b.endDate) }}</span></span><span class="text-sm tabular-nums">{{ b.price ? f.money(b.price, b.currency) : '' }}</span></button> }
                @empty { <p class="px-4 py-4 text-sm text-soft">{{ t('Броней нет', 'No bookings') }}</p> }
              </div></section>
            <section><h2 class="h-section mb-2">{{ t('Последние 12 месяцев', 'Last 12 months') }}</h2>
              @if (money.data(); as m) {
                <dl class="card grid gap-2 p-4 text-sm">
                  @for (x of numbers(m); track x[0]) { <div class="flex justify-between gap-4"><dt class="text-soft">{{ x[0] }}</dt><dd class="font-medium tabular-nums">{{ x[1] }}</dd></div> }
                </dl>
              }</section>
            <section><h2 class="h-section mb-2">{{ t('Задачи', 'Tasks') }}</h2>
              <div class="card divide-y divide-line overflow-hidden">
                @for (x of tasks.data() ?? []; track x.id) { @if ($index < 12) { <button type="button" class="row" (click)="tasking.set(x)"><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">{{ x.title }}</span><span class="block text-[13px] text-soft">{{ store.member(x.assigneeId)?.name ?? t('Не назначена', 'Unassigned') }}</span></span><span class="chip" [class]="x.status === 'resolved' ? 'chip-good' : ''">{{ f.taskStatus(x.status) }}</span></button> } }
                @empty { <p class="px-4 py-4 text-sm text-soft">{{ t('Задач нет', 'No tasks') }}</p> }
              </div></section>
            <section><div class="mb-2 flex items-baseline justify-between"><h2 class="h-section">{{ t('Инвентарь', 'Supplies') }}</h2><a class="link text-sm" routerLink="/inventory">{{ t('Весь', 'All') }}</a></div>
              <div class="card divide-y divide-line">
                @for (i of items(); track i.id) { <p class="flex justify-between gap-3 px-4 py-2.5 text-sm"><span class="min-w-0 truncate">{{ i.name }}</span><span class="shrink-0 tabular-nums" [class.text-bad]="i.quantity < i.minQuantity">{{ i.quantity }} {{ i.measure }}</span></p> }
                @empty { <p class="px-4 py-4 text-sm text-soft">{{ t('К этому объекту ничего не приписано', 'Nothing is assigned to this property') }}</p> }
              </div></section>
          </div>
        }
      }
      @if (dirty()) {
        <div class="sticky bottom-20 z-10 mt-6 flex items-center justify-end gap-2 rounded-xl border border-line bg-surface p-3 shadow-pop lg:bottom-4">
          <span class="mr-auto pl-1 text-sm text-soft">{{ t('Есть несохранённые изменения', 'Unsaved changes') }}</span>
          <button type="button" class="btn" (click)="reset()">{{ t('Отменить', 'Discard') }}</button><button type="button" class="btn btn-primary" [disabled]="work.on()" (click)="save()">{{ t('Сохранить', 'Save') }}</button>
        </div>
      }
    } @else { <ui-empty icon="building-2" [title]="t('Объект не найден', 'Property not found')"><a class="btn" routerLink="/properties">{{ t('Ко всем объектам', 'All properties') }}</a></ui-empty> }
    @if (booking(); as b) { <app-booking-dialog [booking]="b.booking" [preset]="{ unitId: id() }" (closed)="booking.set(null)" /> }
    @if (tasking(); as x) { <app-task-dialog [task]="x === 'new' ? null : x" [preset]="{ unitId: id() }" (closed)="tasking.set(null)" /> }`,
})
export class Property {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly notes = inject(Notes);
  private readonly hub = inject(Live);
  private readonly router = inject(Router);
  readonly id = input.required<string>();
  readonly work = busy();
  readonly writing = busy();
  readonly tab = signal<Tab>('about');
  readonly booking = signal<{ booking: Booking | null } | null>(null);
  readonly tasking = signal<Task | 'new' | null>(null);
  readonly groupName = signal<string | null>(null);
  private readonly edits = signal<Partial<Unit>>({});
  readonly enc = encodeURIComponent;

  readonly unit = computed(() => this.store.unit(this.id()));
  readonly group = computed(() => this.store.groups().find((g) => g.id === this.unit()?.groupId));
  readonly d = computed(() => ({ ...this.unit()!, ...this.edits() }));
  readonly dirty = computed(() => Object.keys(this.edits()).length > 0 || this.groupName() !== null);
  readonly tabs = computed(() => [
    { id: 'about' as Tab, name: this.t('Сведения', 'Details') }, { id: 'guest' as Tab, name: this.t('Для гостя', 'For guests') }, { id: 'channels' as Tab, name: this.t('Площадки', 'Channels') }, { id: 'activity' as Tab, name: this.t('Брони и деньги', 'Bookings and money') },
  ]);

  private readonly active = computed(() => this.tab() === 'activity');
  readonly bookings = live(() => (this.active() ? this.api.get<Booking[]>('/bookings', { unitId: this.id(), from: this.store.today() }) : null), ['bookings']);
  readonly upcoming = computed(() => (this.bookings.data() ?? []).filter((b) => b.status !== 'cancelled').slice(0, 10));
  readonly tasks = live(() => (this.active() ? this.api.get<Task[]>('/tasks', { unitId: this.id() }) : null), ['tasks']);
  readonly money = live(() => (this.active() ? this.api.get<Summary>('/finance/summary', { unitId: this.id(), from: addDays(this.store.today(), -365), to: monthEnd(this.store.today()) }) : null), ['finance', 'bookings']);
  private readonly stock = live(() => (this.active() ? this.api.get<Item[]>('/inventory') : null), ['inventory']);
  readonly items = computed(() => (this.stock.data() ?? []).filter((i) => i.unitId === this.id()));

  constructor() {
    effect(() => { this.id(); untracked(() => this.reset()); });
  }
  set(p: Partial<Unit>) { this.edits.update((e) => ({ ...e, ...p })); }
  reset() { this.edits.set({}); this.groupName.set(null); }
  numbers(m: Summary): [string, string][] {
    return [
      [this.t('Доход', 'Income'), this.f.money(m.income, m.currency, 0)], [this.t('Расход', 'Expenses'), this.f.money(m.expense, m.currency, 0)], [this.t('Прибыль', 'Profit'), this.f.money(m.profit, m.currency, 0)],
      [this.t('Занятость', 'Occupancy'), `${Math.round(m.occupancy)}%`], [this.t('Средняя цена ночи', 'Average nightly rate'), this.f.money(m.adr, m.currency, 0)],
    ];
  }

  async save() {
    const text = Object.fromEntries(Object.entries(this.edits()).map(([k, v]) => [k, v === null && !['assignedCleanerId', 'maxGuests', 'bedrooms'].includes(k) ? '' : v]));
    const group = this.groupName()?.trim();
    if (await this.work.run(() => this.api.patch(`/units/${this.id()}`, { ...text, ...(group ? { groupName: group } : {}) }), this.t('Сохранено', 'Saved'))) {
      await this.store.load();
      this.reset();
    }
  }
  async quick(patch: Partial<Unit>) {
    if (await this.work.run(() => this.api.patch(`/units/${this.id()}`, patch), this.t('Сохранено', 'Saved'))) this.hub.touch('units');
  }
  async photos(list: Photo[]) {
    if (await this.work.run(() => this.api.patch(`/units/${this.id()}`, { photos: list.map((p) => p.ref) }))) this.hub.touch('units');
  }
  async write() {
    if (this.dirty()) await this.save();
    const r = await this.writing.run(() => this.api.post<{ text: string }>(`/ai/describe/${this.id()}`, { language: this.prefs.lang() }));
    if (r) this.set({ description: r.text });
  }
  async remove() {
    const i = await this.work.run(() => this.api.get<{ bookings: number; items: number; feeds: number }>(`/units/${this.id()}/impact`));
    if (!i) return;
    const lost = [i.bookings && `${this.t('брони', 'bookings')}: ${i.bookings}`, i.items && `${this.t('инвентарь', 'supplies')}: ${i.items}`, i.feeds && `${this.t('связи с площадками', 'channel links')}: ${i.feeds}`].filter(Boolean).join(', ');
    const yes = await this.notes.confirm({
      title: this.t('Удалить объект навсегда?', 'Delete the property forever?'), danger: true, action: this.t('Удалить', 'Delete'),
      text: (lost ? `${this.t('Вместе с ним исчезнут', 'This will also remove')}: ${lost}.\n` : '') + this.t('Чтобы сохранить историю, отправьте объект в архив.', 'To keep the history, archive the property instead.'),
    });
    if (!yes || !(await this.work.run(() => this.api.delete(`/units/${this.id()}`), this.t('Удалено', 'Deleted')))) return;
    await this.store.load();
    void this.router.navigateByUrl('/properties');
  }
}
