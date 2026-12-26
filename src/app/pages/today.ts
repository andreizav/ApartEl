import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { busy } from '../core/actions';
import { Api } from '../core/api';
import { addDays, daysBetween, monthEnd, monthStart } from '../core/dates';
import { Format } from '../core/format';
import { Prefs, remember } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Booking, BookingStatus, Channels, Summary, Task, Threads } from '../core/types';
import { Icon, Page, Wait } from '../ui/kit';
import { IconName } from '../ui/icons';
import { BookingDialog } from './booking-dialog';
import { TaskDialog } from './task-dialog';

interface Step { done: boolean; icon: IconName; name: string; text: string; path: string; query?: Params }

@Component({
  selector: 'app-today',
  imports: [RouterLink, Icon, Page, Wait, BookingDialog, TaskDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Сегодня', 'Today') + ', ' + f.day(store.today())">
      <ng-container tools>
        <button type="button" class="btn" (click)="task.set('new')"><ui-icon name="plus" />{{ t('Задача', 'Task') }}</button>
        <button type="button" class="btn btn-primary" (click)="booking.set({ booking: null })" [disabled]="!store.units().length"><ui-icon name="plus" />{{ t('Бронь', 'Booking') }}</button>
      </ng-container>

      @if (!hidden() && left().length) {
        <section class="card mb-6">
          <div class="flex items-center gap-3 px-4 pt-4"><h2 class="h-section flex-1">{{ t('Настройка', 'Getting started') }}</h2><span class="text-sm text-soft">{{ steps().length - left().length }} {{ t('из', 'of') }} {{ steps().length }}</span>
            <button type="button" class="btn btn-quiet btn-sm" (click)="hide()">{{ t('Скрыть', 'Hide') }}</button></div>
          <ul class="grid gap-x-2 p-2 md:grid-cols-2">
            @for (s of steps(); track s.path + s.name) {
              <li><a class="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-sunken" [routerLink]="s.path" [queryParams]="s.query">
                <ui-icon [name]="s.done ? 'circle-check' : s.icon" [size]="22" [class]="s.done ? 'text-good' : 'text-accent-ink'" />
                <span class="min-w-0 flex-1"><span class="block text-sm font-medium" [class.text-soft]="s.done">{{ s.name }}</span>@if (!s.done) { <span class="block text-[13px] text-soft">{{ s.text }}</span> }</span>
                @if (!s.done) { <ui-icon name="chevron-right" class="text-faint" /> }
              </a></li>
            }
          </ul>
        </section>
      }

      @if (bookings.data()) {
        <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div class="flex min-w-0 flex-col gap-6">
            @if (clashes().length) {
              <div class="notice notice-bad"><ui-icon name="triangle-alert" class="text-bad" /><div class="min-w-0"><b>{{ t('Брони пересекаются', 'Bookings overlap') }}</b>
                @for (c of clashes(); track c.id) { <button type="button" class="link block text-left" (click)="booking.set({ booking: c })">{{ store.unit(c.unitId)?.name }}: {{ f.range(c.startDate, c.endDate) }}</button> }</div></div>
            }
            @for (block of blocks(); track block.key) {
              <section>
                <h2 class="h-section mb-2 flex items-baseline gap-2">{{ block.name }} <span class="text-sm font-medium text-faint">{{ block.list.length }}</span></h2>
                <div class="card divide-y divide-line overflow-hidden">
                  @for (b of block.list; track b.id) {
                    <div class="flex items-center gap-2 pr-3">
                      <button type="button" class="row min-w-0 flex-1" (click)="booking.set({ booking: b })">
                        <span class="h-9 w-1 shrink-0 rounded-full" [class]="dot(b.source)"></span>
                        <span class="min-w-0 flex-1"><span class="block truncate font-medium">{{ store.unit(b.unitId)?.name }}</span>
                          <span class="line-clamp-2 text-sm text-soft">{{ b.guestName || f.source(b.source) }} · {{ block.key === 'living' ? t('до', 'until') + ' ' + f.day(b.endDate) : nights(b) }}@if (b.price > b.paid) { · <span class="text-warn">{{ t('к оплате', 'to pay') }} {{ f.money(b.price - b.paid, b.currency) }}</span> }</span></span>
                        @if (block.key === 'in') { @if (cleaning(b); as c) { <span class="chip" [class]="c.status === 'resolved' ? 'chip-good' : 'chip-warn'">{{ c.status === 'resolved' ? t('Убрано', 'Clean') : t('Уборка', 'Cleaning') }}</span> } }
                      </button>
                      @if (block.next; as n) { @if (b.status !== n.status) { <button type="button" class="btn btn-sm" [disabled]="work.on()" (click)="move(b, n.status)">{{ n.name }}</button> } @else { <ui-icon name="circle-check" class="text-good" /> } }
                    </div>
                  } @empty { <p class="px-4 py-4 text-sm text-soft">{{ block.empty }}</p> }
                </div>
              </section>
            }
          </div>

          <div class="flex min-w-0 flex-col gap-6">
            <section>
              <div class="mb-2 flex items-baseline justify-between"><h2 class="h-section">{{ t('Задачи', 'Tasks') }}</h2><a class="link text-sm" routerLink="/tasks">{{ t('Все', 'All') }}</a></div>
              <div class="card divide-y divide-line overflow-hidden">
                @for (x of due(); track x.id) {
                  <button type="button" class="row" (click)="task.set(x)"><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">{{ x.title }}</span><span class="block truncate text-[13px] text-soft">{{ store.unit(x.unitId)?.name ?? f.taskType(x.type) }}@if (store.member(x.assigneeId); as m) { · {{ m.name }} } @else { · <span class="text-warn">{{ t('никто не назначен', 'nobody assigned') }}</span> }</span></span>
                    @if (x.dueDate) { <span class="shrink-0 text-xs" [class]="late(x) ? 'font-semibold text-bad' : 'text-faint'">{{ f.when(x.dueDate) }}</span> }</button>
                } @empty { <p class="px-4 py-4 text-sm text-soft">{{ t('На сегодня задач нет', 'Nothing due today') }}</p> }
              </div>
            </section>
            @if (waiting().length) {
              <section>
                <div class="mb-2 flex items-baseline justify-between"><h2 class="h-section">{{ t('Ждут ответа', 'Waiting for a reply') }}</h2><a class="link text-sm" routerLink="/inbox">{{ t('Все', 'All') }}</a></div>
                <div class="card divide-y divide-line overflow-hidden">
                  @for (g of waiting(); track g.id) { <a class="row" routerLink="/inbox" [queryParams]="{ guest: g.id }"><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">{{ g.name }}</span><span class="block truncate text-[13px] text-soft">{{ g.last?.text }}</span></span>@if (g.hasDraft) { <span class="chip chip-accent">{{ t('Есть черновик', 'Draft ready') }}</span> }</a> }
                </div>
              </section>
            }
            @if (store.units().length) {
              <section>
                <div class="mb-2 flex items-baseline justify-between"><h2 class="h-section">{{ t('Занятость на 14 дней', 'Occupancy, next 14 days') }}</h2><a class="link text-sm" routerLink="/calendar">{{ t('Календарь', 'Calendar') }}</a></div>
                <div class="card p-4">
                  <div class="flex h-24 items-end gap-0.5" role="img" [attr.aria-label]="load().map(tip).join('; ')">
                    @for (d of load(); track d.day) { <div class="group relative flex h-full flex-1 items-end rounded-t bg-sunken" [title]="tip(d)"><span class="w-full rounded-t bg-booking" [style.height.%]="d.share * 100"></span></div> }
                  </div>
                  <div class="mt-1.5 flex justify-between text-xs text-faint"><span>{{ f.day(store.today()) }}</span><span>{{ t('в среднем', 'on average') }} {{ average() }}%</span><span>{{ f.day(load()[13].day) }}</span></div>
                </div>
              </section>
            }
            @if (money.data(); as m) { @if (m.income || m.expense) {
              <section>
                <div class="mb-2 flex items-baseline justify-between"><h2 class="h-section">{{ f.month(store.today()) }}</h2><a class="link text-sm" routerLink="/finance">{{ t('Финансы', 'Finances') }}</a></div>
                <dl class="card grid gap-2 p-4 text-sm">
                  <div class="flex justify-between"><dt class="text-soft">{{ t('Доход', 'Income') }}</dt><dd class="font-medium tabular-nums">{{ f.money(m.income, m.currency, 0) }}</dd></div>
                  <div class="flex justify-between"><dt class="text-soft">{{ t('Расход', 'Expenses') }}</dt><dd class="font-medium tabular-nums">{{ f.money(m.expense, m.currency, 0) }}</dd></div>
                  <div class="flex justify-between border-t border-line pt-2"><dt class="font-medium">{{ t('Прибыль', 'Profit') }}</dt><dd class="text-base font-semibold tabular-nums">{{ f.money(m.profit, m.currency, 0) }}</dd></div>
                </dl>
              </section>
            } }
          </div>
        </div>
      } @else { <ui-wait [error]="bookings.error()" (retry)="bookings.reload()" /> }
    </ui-page>
    @if (booking(); as b) { <app-booking-dialog [booking]="b.booking" (closed)="booking.set(null)" /> }
    @if (task(); as x) { <app-task-dialog [task]="x === 'new' ? null : x" (closed)="task.set(null)" /> }`,
})
export class Today {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  readonly work = busy();
  readonly booking = signal<{ booking: Booking | null } | null>(null);
  readonly task = signal<Task | 'new' | null>(null);
  readonly hidden = signal((() => { try { return localStorage.getItem('apartel_steps') === 'hidden'; } catch { return false; } })());

  readonly bookings = live(() => this.api.get<Booking[]>('/bookings', { from: this.store.today(), to: addDays(this.store.today(), 14) }), ['bookings', 'channels']);
  readonly tasks = live(() => this.api.get<Task[]>('/tasks'), ['tasks']);
  readonly inbox = live(() => this.api.get<Threads>('/inbox'), ['inbox']);
  readonly money = live(() => this.api.get<Summary>('/finance/summary', { from: monthStart(this.store.today()), to: monthEnd(this.store.today()) }), ['finance', 'bookings']);
  readonly channels = live(() => (this.hidden() ? null : this.api.get<Channels>('/channels')), ['channels']);

  readonly steps = computed<Step[]>(() => {
    const boot = this.store.boot()!;
    return [
      { done: boot.groups.some((g) => g.units.length), icon: 'building-2', name: this.t('Добавьте объекты', 'Add your properties'), text: this.t('По одному, списком или из таблицы', 'One by one, as a list or from a spreadsheet'), path: '/properties', query: { add: '1' } },
      { done: Boolean(this.channels.data()?.units.some((u) => u.feeds.length)), icon: 'plug', name: this.t('Подключите Airbnb и Booking', 'Connect Airbnb and Booking'), text: this.t('Брони появятся в общем календаре', 'Their bookings will appear in one calendar'), path: '/channels' },
      { done: boot.team.length > 1, icon: 'id-card', name: this.t('Пригласите команду', 'Invite your team'), text: this.t('Уборщики видят только свои задачи', 'Cleaners see only their own tasks'), path: '/team' },
      { done: boot.telegram.connected || boot.whatsapp.connected, icon: 'message-circle', name: this.t('Подключите Telegram или WhatsApp', 'Connect Telegram or WhatsApp'), text: this.t('Переписка с гостями и командой в одном окне', 'Talk to guests and the team in one place'), path: '/settings', query: { tab: 'chats' } },
      { done: boot.ai.ready, icon: 'sparkles', name: this.t('Проверьте модель ИИ', 'Check the AI model'), text: this.t('Ответы гостям, чтение документов и чеков', 'Guest replies, documents and receipts'), path: '/settings', query: { tab: 'ai' } },
    ];
  });
  readonly left = computed(() => this.steps().filter((s) => !s.done));

  private readonly real = computed(() => (this.bookings.data() ?? []).filter((b) => b.status !== 'cancelled'));
  private readonly stays = computed(() => this.real().filter((b) => b.source !== 'blocked'));
  readonly blocks = computed(() => {
    const day = this.store.today();
    return [
      { key: 'in', name: this.t('Заезжают', 'Arriving'), list: this.stays().filter((b) => b.startDate === day), empty: this.t('Сегодня заездов нет', 'No arrivals today'), next: { status: 'checked_in' as BookingStatus, name: this.t('Заселился', 'Checked in') } },
      { key: 'out', name: this.t('Выезжают', 'Leaving'), list: this.stays().filter((b) => b.endDate === day), empty: this.t('Сегодня выездов нет', 'No departures today'), next: { status: 'checked_out' as BookingStatus, name: this.t('Выехал', 'Checked out') } },
      { key: 'living', name: this.t('Живут', 'Staying'), list: this.stays().filter((b) => b.startDate < day && b.endDate > day), empty: this.t('Сейчас никто не живёт', 'Nobody is staying now'), next: null },
      ...(this.stays().some((b) => b.startDate === addDays(day, 1)) ? [{ key: 'next', name: this.t('Завтра заезжают', 'Arriving tomorrow'), list: this.stays().filter((b) => b.startDate === addDays(day, 1)), empty: '', next: null }] : []),
    ];
  });
  readonly clashes = computed(() => this.real().filter((b, i, all) => all.some((o, j) => j < i && o.unitId === b.unitId && o.startDate < b.endDate && o.endDate > b.startDate)));
  readonly due = computed(() => (this.tasks.data() ?? []).filter((x) => (x.status === 'open' || x.status === 'in_progress') && (!x.dueDate || this.f.dayOf(x.dueDate) <= this.store.today())).slice(0, 8));
  readonly waiting = computed(() => (this.inbox.data()?.guests ?? []).filter((g) => g.unread).slice(0, 5));
  readonly load = computed(() => {
    const total = Math.max(1, this.store.activeUnits().length);
    return Array.from({ length: 14 }, (_, i) => {
      const day = addDays(this.store.today(), i);
      const busyUnits = new Set(this.real().filter((b) => b.startDate <= day && b.endDate > day).map((b) => b.unitId)).size;
      return { day, busy: busyUnits, share: Math.min(1, busyUnits / total) };
    });
  });
  readonly average = computed(() => Math.round((this.load().reduce((s, d) => s + d.share, 0) / 14) * 100));
  readonly tip = (d: { day: string; busy: number }) => `${this.f.day(d.day, true)}: ${this.t('занято', 'taken')} ${d.busy} ${this.t('из', 'of')} ${this.store.activeUnits().length}`;

  nights(b: Booking) { return this.prefs.plural(daysBetween(b.startDate, b.endDate), ['ночь', 'ночи', 'ночей'], ['night', 'nights']); }
  dot(s: string) { return ({ direct: 'bg-direct', airbnb: 'bg-airbnb', booking: 'bg-booking' } as Record<string, string>)[s] ?? 'bg-other'; }
  /** The last cleaning of the property before this arrival. */
  cleaning(b: Booking) {
    const day = this.store.today();
    return (this.tasks.data() ?? []).filter((x) => x.type === 'cleaning' && x.unitId === b.unitId && x.dueDate && this.f.dayOf(x.dueDate) <= day && this.f.dayOf(x.dueDate) >= addDays(day, -7) && x.status !== 'archived').sort((p, q) => q.dueDate!.localeCompare(p.dueDate!))[0];
  }
  late(x: Task) { return x.dueDate !== null && Date.parse(x.dueDate) < Date.now(); }
  hide() { remember('apartel_steps', 'hidden'); this.hidden.set(true); }
  async move(b: Booking, status: BookingStatus) {
    if (await this.work.run(() => this.api.patch(`/bookings/${b.id}`, { status }))) this.hub.touch('bookings');
  }
}
