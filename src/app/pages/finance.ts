import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { busy } from '../core/actions';
import { Api } from '../core/api';
import { addMonths, monthEnd, monthStart } from '../core/dates';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Store, live } from '../core/store';
import { Summary, Tx } from '../core/types';
import { Empty, Icon, Page, Wait } from '../ui/kit';
import { Bars } from './bars';
import { TxDialog } from './tx-dialog';

type Range = 'month' | 'last' | 'year' | 'twelve' | 'own' | `y${number}`;

@Component({
  selector: 'app-finance',
  imports: [FormsModule, RouterLink, Page, Icon, Empty, Wait, Bars, TxDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Финансы', 'Finances')">
      <ng-container tools>
        <a class="btn" routerLink="/finance/reports"><ui-icon name="trending-up" />{{ t('Отчёты', 'Reports') }}</a>
        <button type="button" class="btn" [disabled]="work.on()" (click)="excel()"><ui-icon name="download" />Excel</button>
        <button type="button" class="btn btn-primary" (click)="editing.set('new')"><ui-icon name="plus" />{{ t('Добавить', 'Add') }}</button>
      </ng-container>
      <div class="mb-5 flex flex-wrap items-center gap-2">
        <select class="input w-auto" [ngModel]="range()" (ngModelChange)="range.set($event)" [attr.aria-label]="t('Период', 'Period')">@for (r of ranges(); track r.id) { <option [value]="r.id">{{ r.name }}</option> }</select>
        @if (range() === 'own') { <input class="input w-auto" type="date" [ngModel]="own().from" (ngModelChange)="$event && own.set({ from: $event, to: own().to })" [attr.aria-label]="t('С', 'From')" /><input class="input w-auto" type="date" [ngModel]="own().to" (ngModelChange)="$event && own.set({ from: own().from, to: $event })" [attr.aria-label]="t('По', 'To')" /> }
        <select class="input w-auto max-w-[14rem]" [ngModel]="unitId()" (ngModelChange)="unitId.set($event)" [attr.aria-label]="t('Объект', 'Property')"><option value="">{{ t('Все объекты', 'All properties') }}</option>@for (u of store.units(); track u.id) { <option [value]="u.id">{{ u.name }}</option> }</select>
        <select class="input w-auto" [ngModel]="currency()" (ngModelChange)="currency.set($event)" [attr.aria-label]="t('Валюта', 'Currency')">@for (c of currencies(); track c) { <option [value]="c">{{ c }}</option> }</select>
      </div>

      @if (sum.data(); as s) {
        @if (s.missingRates.length) { <p class="notice notice-warn mb-4"><ui-icon name="triangle-alert" class="text-warn" />{{ t('Нет курса для', 'No rate for') }} {{ s.missingRates.join(', ') }}. {{ t('Эти суммы не вошли в итоги.', 'These amounts are not in the totals.') }}</p> }
        <dl class="card mb-6 grid grid-cols-2 gap-x-6 gap-y-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
          @for (x of numbers(s); track x.name) { <div class="min-w-0"><dt class="text-[13px] text-soft">{{ x.name }}</dt><dd class="mt-0.5 truncate font-semibold tabular-nums" [class]="x.main ? 'text-2xl' : 'text-lg'" [class.text-bad]="x.bad">{{ x.value }}</dd></div> }
        </dl>
        @if (s.internal.income || s.internal.expense) { <p class="mb-6 text-sm text-soft">{{ t('Внутренние переводы не входят в прибыль: пришло', 'Internal transfers are not part of the profit: in') }} {{ f.money(s.internal.income, s.currency, 0) }}, {{ t('ушло', 'out') }} {{ f.money(s.internal.expense, s.currency, 0) }}. <a class="link" routerLink="/finance/reports" [queryParams]="{ tab: 'cash' }">{{ t('Остатки касс', 'Cash balances') }}</a></p> }
        @if (s.months.length > 1) { <section class="card mb-6 p-5"><h2 class="h-section mb-3">{{ t('По месяцам', 'By month') }}</h2><app-bars [months]="s.months" [currency]="s.currency" /></section> }
        <div class="mb-6 grid items-start gap-6 lg:grid-cols-2">
          @for (side of sides(); track side.type) {
            @if (side.list.length) {
              <section class="card p-5"><h2 class="h-section mb-3">{{ side.name }}</h2>
                <ul class="flex flex-col gap-3">
                  @for (c of side.list; track c.name) {
                    <li><div class="flex justify-between gap-3 text-sm"><span class="min-w-0 truncate">{{ c.name || t('Без категории', 'No category') }}</span><span class="shrink-0 tabular-nums"><b class="font-medium">{{ f.money(c.amount, s.currency, 0) }}</b><span class="ml-1.5 text-faint">{{ c.share }}%</span></span></div>
                      <div class="mt-1 h-1.5 rounded-full bg-sunken"><div class="h-full rounded-full" [class]="side.type === 'income' ? 'bg-booking' : 'bg-airbnb'" [style.width.%]="c.width"></div></div></li>
                  }
                </ul></section>
            }
          }
        </div>
        @if (!unitId() && s.units.length > 1) {
          <section class="mb-6"><h2 class="h-section mb-2">{{ t('По объектам', 'By property') }}</h2>
            <div class="card overflow-x-auto"><table class="w-full text-[13px] sm:min-w-[34rem] sm:text-sm">
              <thead><tr class="border-b border-line text-left text-[13px] text-soft"><th class="px-4 py-2.5 font-medium">{{ t('Объект', 'Property') }}</th><th class="hidden px-3 py-2.5 text-right font-medium sm:table-cell">{{ t('Ночей', 'Nights') }}</th><th class="whitespace-nowrap px-2 py-2.5 text-right sm:px-3 font-medium">{{ t('Доход', 'Income') }}</th><th class="whitespace-nowrap px-2 py-2.5 text-right sm:px-3 font-medium">{{ t('Расход', 'Expenses') }}</th><th class="whitespace-nowrap px-3 py-2.5 text-right sm:px-4 font-medium">{{ t('Прибыль', 'Profit') }}</th></tr></thead>
              <tbody class="divide-y divide-line tabular-nums">@for (u of s.units; track u.unitId ?? u.name) { <tr><td class="px-4 py-2.5">@if (u.unitId) { <a class="link" [routerLink]="['/properties', u.unitId]">{{ u.name }}</a> } @else { <span class="text-soft">{{ u.name ?? t('Общее', 'General') }}</span> }</td><td class="hidden px-3 py-2.5 text-right sm:table-cell">{{ u.nights || '' }}</td><td class="whitespace-nowrap px-2 py-2.5 text-right sm:px-3">{{ f.money(u.income, s.currency, 0) }}</td><td class="whitespace-nowrap px-2 py-2.5 text-right sm:px-3">{{ f.money(u.expense, s.currency, 0) }}</td><td class="whitespace-nowrap px-3 py-2.5 text-right sm:px-4 font-semibold" [class.text-bad]="u.profit < 0">{{ f.money(u.profit, s.currency, 0) }}</td></tr> }</tbody>
            </table></div></section>
        }
      } @else { <ui-wait [error]="sum.error()" (retry)="sum.reload()" /> }

      @if (list.data(); as all) {
        <section>
          <div class="mb-2 flex flex-wrap items-center gap-2"><h2 class="h-section mr-auto">{{ t('Операции', 'Transactions') }} <span class="text-sm font-medium text-faint">{{ rows().length }}</span></h2>
            @if (all.length) { <div class="segment" role="group">@for (k of kinds(); track k.id) { <button type="button" [attr.aria-pressed]="kind() === k.id" (click)="kind.set(k.id)">{{ k.name }}</button> }</div>
              <input type="search" class="input w-44" [ngModel]="query()" (ngModelChange)="query.set($event)" [placeholder]="t('Найти', 'Search')" [attr.aria-label]="t('Найти операцию', 'Search transactions')" /> }</div>
          @if (rows().length) {
            <div class="card divide-y divide-line overflow-hidden">
              @for (x of rows().slice(0, limit()); track x.id) {
                <button type="button" class="row" (click)="editing.set(x)">
                  <span class="w-14 shrink-0 text-[13px] text-soft">{{ f.day(x.date) }}</span>
                  <span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">{{ x.description || x.category || (x.type === 'income' ? t('Доход', 'Income') : t('Расход', 'Expense')) }}</span><span class="block truncate text-[13px] text-soft">{{ meta(x) }}</span></span>
                  @if (x.receipt) { <ui-icon name="receipt" class="text-faint" /> }
                  <span class="shrink-0 text-sm font-semibold tabular-nums" [class]="x.type === 'income' ? 'text-good' : ''">{{ x.type === 'income' ? '+' : '−' }}{{ f.money(x.amount, x.currency) }}</span>
                </button>
              }
            </div>
            @if (rows().length > limit()) { <p class="mt-3 text-center"><button type="button" class="btn" (click)="limit.set(limit() + 200)">{{ t('Показать ещё', 'Show more') }}</button></p> }
          } @else { <ui-empty icon="wallet" [title]="t('За этот период операций нет', 'No transactions in this period')" [text]="t('Доход от броней записывается сам. Расход можно добавить фотографией чека.', 'Booking income is recorded for you. Add an expense with a photo of the receipt.')" /> }
        </section>
      }
      @if (sum.data()?.ratesUpdatedAt; as at) { <p class="mt-6 text-[13px] text-faint">{{ t('Курсы валют', 'Exchange rates') }}: {{ f.moment(at) }}, open.er-api.com</p> }
    </ui-page>
    @if (editing(); as x) { <app-tx-dialog [tx]="x === 'new' ? null : x" (closed)="editing.set(null)" /> }`,
})
export class Finance {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  readonly work = busy();
  readonly range = signal<Range>('month');
  readonly own = signal({ from: monthStart(this.store.today()), to: this.store.today() });
  readonly unitId = signal('');
  readonly currency = signal(this.store.ws().defaultCurrency);
  readonly kind = signal<'all' | 'income' | 'expense'>('all');
  readonly query = signal('');
  readonly limit = signal(100);
  readonly editing = signal<Tx | 'new' | null>(null);

  private readonly years = live(() => this.api.get<number[]>('/finance/years'), ['finance']);
  readonly ranges = computed(() => [
    { id: 'month', name: this.t('Этот месяц', 'This month') }, { id: 'last', name: this.t('Прошлый месяц', 'Last month') }, { id: 'year', name: this.t('Этот год', 'This year') }, { id: 'twelve', name: this.t('12 месяцев', '12 months') }, ...(this.years.data() ?? []).filter((y) => String(y) !== this.store.today().slice(0, 4)).map((y) => ({ id: `y${y}`, name: String(y) })), { id: 'own', name: this.t('Свой период', 'Custom') },
  ]);
  readonly kinds = computed(() => [{ id: 'all' as const, name: this.t('Все', 'All') }, { id: 'income' as const, name: this.t('Доход', 'Income') }, { id: 'expense' as const, name: this.t('Расход', 'Expenses') }]);
  readonly period = computed(() => {
    const d = this.store.today();
    const range = this.range();
    switch (range) {
      case 'month': return { from: monthStart(d), to: monthEnd(d) };
      case 'last': return { from: addMonths(d, -1), to: monthEnd(addMonths(d, -1)) };
      case 'year': return { from: `${d.slice(0, 4)}-01-01`, to: `${d.slice(0, 4)}-12-31` };
      case 'twelve': return { from: addMonths(d, -11), to: monthEnd(d) };
      case 'own': return this.own().from <= this.own().to ? this.own() : { from: this.own().to, to: this.own().from };
      default: return { from: `${range.slice(1)}-01-01`, to: `${range.slice(1)}-12-31` };
    }
  });
  private readonly q = computed(() => ({ ...this.period(), unitId: this.unitId() || undefined }));
  readonly sum = live(() => this.api.get<Summary>('/finance/summary', { ...this.q(), currency: this.currency() }), ['finance', 'bookings']);
  readonly list = live(() => this.api.get<Tx[]>('/finance', this.q()), ['finance', 'bookings']);
  readonly currencies = computed(() => [...new Set([this.store.ws().defaultCurrency, 'USD', 'EUR', ...(this.list.data() ?? []).map((x) => x.currency)])]);
  readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return (this.list.data() ?? []).filter((x) => (this.kind() === 'all' || x.type === this.kind()) && (!q || `${x.description} ${x.category} ${x.property} ${x.amount} ${x.subCategory} ${x.account} ${this.store.member(x.workerId)?.name} ${this.store.member(x.staffId)?.name}`.toLowerCase().includes(q)));
  });
  readonly sides = computed(() => (['expense', 'income'] as const).map((type) => {
    const all = (this.sum.data()?.categories ?? []).filter((c) => c.type === type).sort((a, b) => b.amount - a.amount);
    const total = all.reduce((s, c) => s + c.amount, 0) || 1;
    const top = all.slice(0, 7);
    const rest = all.slice(7).reduce((s, c) => s + c.amount, 0);
    const list = rest ? [...top, { type, name: this.t('Остальное', 'Other'), amount: rest }] : top;
    const max = Math.max(...list.map((c) => c.amount), 1);
    return { type, name: type === 'income' ? this.t('Откуда доход', 'Income by category') : this.t('Куда уходят деньги', 'Expenses by category'), list: list.map((c) => ({ ...c, share: Math.round((c.amount / total) * 100), width: (c.amount / max) * 100 })) };
  }));

  numbers(s: Summary) {
    const m = (n: number) => this.f.money(n, s.currency, 0);
    return [
      { name: this.t('Прибыль', 'Profit'), value: m(s.profit), main: true, bad: s.profit < 0 }, { name: this.t('Доход', 'Income'), value: m(s.income) }, { name: this.t('Расход', 'Expenses'), value: m(s.expense) },
      { name: this.t('Занятость', 'Occupancy'), value: `${Math.round(s.occupancy)}%` }, { name: this.t('Средняя цена ночи', 'Average nightly rate'), value: m(s.adr) }, { name: this.t('Продано ночей', 'Nights sold'), value: `${s.nightsSold} ${this.t('из', 'of')} ${s.nightsAvailable}` },
    ] as { name: string; value: string; main?: boolean; bad?: boolean }[];
  }
  meta(x: Tx) { return [x.description ? x.category : null, this.store.unit(x.unitId)?.name ?? x.property, this.store.member(x.workerId)?.name ?? this.store.member(x.staffId)?.name, x.oneOff ? this.t('разовый', 'one off') : null, x.internal ? this.t('внутренний перевод', 'internal transfer') : null].filter(Boolean).join(' · ') || this.t('Общее', 'General'); }
  excel() {
    const p = new URLSearchParams(Object.entries({ ...this.q(), currency: this.currency() }).filter((e): e is [string, string] => Boolean(e[1])));
    void this.work.run(() => this.api.download(`/finance/export?${p}`, `apartel-${this.period().from}_${this.period().to}.xlsx`));
  }
}
