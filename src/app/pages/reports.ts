import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { busy } from '../core/actions';
import { Api } from '../core/api';
import { addMonths, monthEnd, monthStart } from '../core/dates';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { CashBox, ProfitReport, ReportCell, ReportLine, Works } from '../core/types';
import { Dialog, Empty, Icon, Page, Wait } from '../ui/kit';

type Tab = 'profit' | 'works' | 'cash';
type Costs = 'all' | 'regular' | 'oneoff';
/** `diff` compares only what was planned: a plan for one month says nothing about the year. */
interface Sum extends ReportCell { diff: number | null }
interface Shown { name: string; head: boolean; sign: 1 | -1; line: ReportLine | null; months: Sum[]; total: Sum }

const one = (c: ReportCell): Sum => ({ ...c, diff: c.plan === null ? null : c.fact - c.plan });
const some = (list: (number | null)[]) => (list.some((v) => v !== null) ? list.reduce<number>((n, v) => n + (v ?? 0), 0) : null);
const add = (cells: Sum[]): Sum => ({
  plan: some(cells.map((c) => c.plan)), diff: some(cells.map((c) => c.diff)), fact: cells.reduce((n, c) => n + c.fact, 0), file: cells.some((c) => c.file),
});

/** Reports people used to build by hand: profit and loss with a plan, cleanings by people, cash boxes. */
@Component({
  selector: 'app-reports',
  imports: [FormsModule, RouterLink, Page, Icon, Empty, Wait, Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="link mx-auto mt-5 flex w-full max-w-6xl items-center gap-1 px-4 text-sm sm:px-6" routerLink="/finance"><ui-icon name="chevron-left" [size]="16" />{{ t('Финансы', 'Finances') }}</a>
    <ui-page class="!pt-2" [title]="t('Отчёты', 'Reports')">
      <ng-container tools>@if (view() === 'profit') { <button type="button" class="btn" [disabled]="work.on()" (click)="excel()"><ui-icon name="download" />Excel</button> }</ng-container>
      <div class="mb-5 flex flex-wrap items-center gap-2">
        <div class="segment" role="tablist">@for (x of tabs(); track x.id) { <button type="button" role="tab" [attr.aria-selected]="view() === x.id" (click)="open(x.id)">{{ x.name }}</button> }</div>
        @if (view() === 'profit') {
          <select class="input w-auto" [ngModel]="year()" (ngModelChange)="picked.set(+$event)" [attr.aria-label]="t('Год', 'Year')">@for (y of yearList(); track y) { <option [value]="y">{{ y }}</option> }</select>
          <select class="input w-auto" [ngModel]="currency()" (ngModelChange)="currency.set($event)" [attr.aria-label]="t('Валюта', 'Currency')">@for (c of currencies(); track c) { <option [value]="c">{{ c }}</option> }</select>
          <select class="input w-auto" [ngModel]="costs()" (ngModelChange)="costs.set($event)" [attr.aria-label]="t('Какие расходы', 'Which costs')"><option value="all">{{ t('Все расходы', 'All costs') }}</option><option value="regular">{{ t('Без разовых', 'Without one-off') }}</option><option value="oneoff">{{ t('Только разовые', 'One-off only') }}</option></select>
        }
        @if (view() === 'works') {
          <button type="button" class="btn btn-icon" (click)="month.set(shift(-1))" [attr.aria-label]="t('Предыдущий месяц', 'Previous month')"><ui-icon name="chevron-left" /></button>
          <input class="input w-auto" type="month" [ngModel]="shownMonth().slice(0, 7)" (ngModelChange)="$event && month.set($event + '-01')" [attr.aria-label]="t('Месяц', 'Month')" />
          <button type="button" class="btn btn-icon" (click)="month.set(shift(1))" [attr.aria-label]="t('Следующий месяц', 'Next month')"><ui-icon name="chevron-right" /></button>
        }
      </div>

      @switch (view()) {
        @case ('profit') {
          @if (report.data(); as r) {
            @if (r.missingRates.length) { <p class="notice notice-warn mb-4"><ui-icon name="triangle-alert" class="text-warn" />{{ t('Нет курса для', 'No rate for') }} {{ r.missingRates.join(', ') }}. {{ t('Эти суммы не вошли в отчёт.', 'These amounts are not in the report.') }}</p> }
            @if (rows().length) {
              <div class="card overflow-x-auto"><table class="w-full border-collapse text-[13px] tabular-nums">
                <thead><tr class="border-b border-line text-soft"><th class="sticky left-0 z-[1] bg-surface px-3 py-2.5 text-left font-medium">{{ t('Статья', 'Item') }}</th>
                  @for (m of active(); track m) { <th class="whitespace-nowrap px-3 py-2.5 text-right font-medium">{{ monthName(m) }}</th> }<th class="px-3 py-2.5 text-right font-medium">{{ t('Итого', 'Total') }}</th></tr></thead>
                <tbody class="divide-y divide-line">
                  @for (x of rows(); track $index) {
                    <tr [class]="x.head ? 'bg-sunken font-semibold' : ''">
                      <th scope="row" class="sticky left-0 z-[1] max-w-[11rem] truncate px-3 py-2 text-left sm:max-w-none" [class]="x.head ? 'bg-sunken font-semibold' : 'bg-surface pl-6 font-normal'">{{ x.name }}</th>
                      @for (m of active(); track m) {
                        <td class="p-0 text-right">
                          @if (x.line) { <button type="button" class="w-full cursor-pointer whitespace-nowrap px-3 py-2 text-right hover:bg-sunken" (click)="edit(x, m)" [attr.aria-label]="x.name + ', ' + monthName(m) + ': ' + t('изменить план', 'change the plan')">{{ n(x.months[m].fact * x.sign) }}@if (x.months[m].file) { <span class="text-faint" [title]="t('Из загруженного отчёта: операций за этот месяц нет', 'From a loaded report: no transactions this month')">*</span> }
                              @if (x.months[m].plan !== null) { <span class="block text-xs" [class]="off(x, x.months[m]) ? 'text-bad' : 'text-faint'">{{ t('план', 'plan') }} {{ n(x.months[m].plan! * x.sign) }}</span> }</button> }
                          @else { <span class="block whitespace-nowrap px-3 py-2">{{ n(x.months[m].fact * x.sign) }}@if (x.months[m].plan !== null) { <span class="block text-xs font-normal text-faint">{{ t('план', 'plan') }} {{ n(x.months[m].plan! * x.sign) }}</span> }</span> }
                        </td>
                      }
                      <td class="whitespace-nowrap px-3 py-2 text-right font-semibold">{{ n(x.total.fact * x.sign) }}@if (x.total.diff !== null) { <span class="block text-xs font-normal" [class]="off(x, x.total) ? 'text-bad' : 'text-faint'">{{ t('откл.', 'diff') }} {{ n(x.total.diff * x.sign) }}</span> }</td>
                    </tr>
                  }
                </tbody></table></div>
              <p class="mt-3 text-[13px] text-soft">{{ t('Нажмите на сумму, чтобы задать план. Прошлые суммы пересчитаны по курсу своего дня.', 'Click an amount to set a plan. Past amounts use the rate of their own day.') }}@if (fromFile()) { {{ t('* взято из загруженного отчёта.', '* taken from a loaded report.') }} }</p>
            } @else { <ui-empty icon="trending-up" [title]="t('За этот год данных нет', 'No data for this year')" [text]="t('Загрузите журнал расходов или добавьте операции.', 'Load a cash journal or add transactions.')" /> }
          } @else { <ui-wait [error]="report.error()" (retry)="report.reload()" /> }
        }
        @case ('works') {
          @if (works.data(); as w) {
            @if (w.people.length) {
              <div class="card overflow-x-auto"><table class="w-full border-collapse text-[13px] tabular-nums">
                <thead><tr class="border-b border-line text-soft"><th class="sticky left-0 z-[1] bg-surface px-3 py-2.5 text-left font-medium">{{ t('Кто и где', 'Who and where') }}</th><th class="px-3 py-2.5 text-right font-medium">{{ t('Раз', 'Times') }}</th><th class="px-3 py-2.5 text-right font-medium">{{ t('Сумма', 'Amount') }}</th>@for (d of w.days; track d) { <th class="px-2 py-2.5 text-right font-medium">{{ +d.slice(8) }}</th> }</tr></thead>
                <tbody class="divide-y divide-line">
                  @for (p of w.people; track p.name) {
                    <tr class="bg-sunken font-semibold"><th scope="row" class="sticky left-0 z-[1] bg-sunken px-3 py-2 text-left">{{ p.name }}</th><td class="px-3 py-2 text-right">{{ p.count }}</td><td class="whitespace-nowrap px-3 py-2 text-right">{{ f.money(p.total, w.currency, 0) }}</td>@for (d of w.days; track d) { <td class="px-2 py-2 text-right">{{ p.days[d] ? n(p.days[d]) : '' }}</td> }</tr>
                    @for (u of p.units; track u.name) { <tr><th scope="row" class="sticky left-0 z-[1] whitespace-nowrap bg-surface py-2 pl-6 pr-3 text-left font-normal">{{ u.name || t('Общее', 'General') }}</th><td class="px-3 py-2 text-right">{{ u.count }}</td><td class="whitespace-nowrap px-3 py-2 text-right">{{ f.money(u.total, w.currency, 0) }}</td>@for (d of w.days; track d) { <td class="px-2 py-2 text-right">{{ u.days[d] ? n(u.days[d]) : '' }}</td> }</tr> }
                  }
                  <tr class="font-semibold"><th scope="row" class="sticky left-0 z-[1] bg-surface px-3 py-2.5 text-left">{{ t('Итого', 'Total') }}</th><td class="px-3 py-2.5 text-right">{{ w.count }}</td><td class="whitespace-nowrap px-3 py-2.5 text-right">{{ f.money(w.total, w.currency, 0) }}</td><td [attr.colspan]="w.days.length"></td></tr>
                </tbody></table></div>
            } @else { <ui-empty icon="brush-cleaning" [title]="t('За этот месяц уборок нет', 'No cleanings this month')" [text]="t('Сюда попадают расходы, у которых указан исполнитель, и оплаченные задачи.', 'Expenses with a worker and paid tasks appear here.')" /> }
          } @else { <ui-wait [error]="works.error()" (retry)="works.reload()" /> }
        }
        @case ('cash') {
          @if (cash.data(); as boxes) {
            @if (boxes.length) {
              <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">@for (b of boxes; track b.account + b.currency) {
                <li class="card p-5"><p class="text-sm text-soft">{{ b.account }}</p><p class="mt-0.5 text-2xl font-semibold tabular-nums" [class.text-bad]="b.balance < 0">{{ f.money(b.balance, b.currency) }}</p>
                  <p class="mt-2 text-[13px] text-soft">{{ t('Пришло', 'In') }} {{ f.money(b.income, b.currency) }}, {{ t('ушло', 'out') }} {{ f.money(b.expense, b.currency) }}</p><p class="text-[13px] text-faint">{{ t('Последняя операция', 'Last transaction') }}: {{ f.day(b.last) }}</p></li> }</ul>
            } @else { <ui-empty icon="banknote" [title]="t('Касс пока нет', 'No cash boxes yet')" [text]="t('Укажите кассу в операции или загрузите журнал с остатком на начало.', 'Name a cash box in a transaction or load a journal with an opening balance.')" /> }
          } @else { <ui-wait [error]="cash.error()" (retry)="cash.reload()" /> }
        }
      }
    </ui-page>
    @if (editing(); as e) {
      <ui-dialog [title]="e.name + ', ' + monthName(e.month)" (closed)="editing.set(null)">
        <form id="plan" (ngSubmit)="save()"><p class="mb-4 text-sm text-soft">{{ t('Факт', 'Fact') }}: {{ f.money(e.fact, currency()) }}</p>
          <label class="field"><span>{{ t('План на месяц', 'Plan for the month') }}, {{ currency() }}</span><input class="input" type="number" name="plan" min="0" step="0.01" inputmode="decimal" [(ngModel)]="draft" /><span class="hint">{{ t('Оставьте пустым, чтобы убрать план', 'Leave empty to remove the plan') }}</span></label></form>
        <ng-container foot><button type="button" class="btn" (click)="editing.set(null)">{{ t('Отмена', 'Cancel') }}</button><button type="submit" form="plan" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button></ng-container>
      </ui-dialog>
    }`,
})
export class Reports {
  readonly t = inject(Prefs).t;
  private readonly prefs = inject(Prefs);
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly router = inject(Router);
  readonly tab = input<string>();
  readonly view = signal<Tab>('profit');
  readonly work = busy();
  readonly picked = signal<number | null>(null);
  readonly month = signal<string | null>(null);
  readonly currency = signal(this.store.ws().defaultCurrency);
  readonly costs = signal<Costs>('all');
  readonly editing = signal<{ name: string; category: string; type: 'income' | 'expense'; month: number; fact: number } | null>(null);
  draft: number | null = null;

  readonly years = live(() => this.api.get<number[]>('/finance/years'), ['finance', 'bookings']);
  private readonly now = computed(() => Number(this.store.today().slice(0, 4)));
  readonly yearList = computed(() => [...new Set([this.now(), ...(this.years.data() ?? [])])].sort((a, b) => b - a));
  /** Old books open at their own year rather than at an empty current one. */
  readonly year = computed(() => this.picked() ?? this.years.data()?.find((y) => y <= this.now()) ?? this.now());
  readonly shownMonth = computed(() => this.month() ?? (this.year() === this.now() ? monthStart(this.store.today()) : `${this.year()}-01-01`));
  readonly currencies = computed(() => [...new Set([this.store.ws().defaultCurrency, 'USD', 'EUR', 'UAH'])]);
  readonly report = live(() => (this.years.data() && this.view() === 'profit' ? this.api.get<ProfitReport>('/finance/report', { year: this.year(), currency: this.currency(), costs: this.costs() }) : null), ['finance', 'bookings']);
  readonly works = live(() => (this.years.data() && this.view() === 'works' ? this.api.get<Works>('/finance/works', { from: this.shownMonth(), to: monthEnd(this.shownMonth()) }) : null), ['finance', 'tasks']);
  readonly cash = live(() => (this.view() === 'cash' ? this.api.get<CashBox[]>('/finance/cash') : null), ['finance']);

  readonly tabs = computed(() => [{ id: 'profit' as const, name: this.t('Прибыль и убытки', 'Profit and loss') }, { id: 'works' as const, name: this.t('Уборки', 'Cleanings') }, { id: 'cash' as const, name: this.t('Кассы', 'Cash') }]);
  /** Months without any figure only take up room. */
  readonly active = computed(() => {
    const lines = this.report.data()?.sections.flatMap((s) => s.lines) ?? [];
    const all = Array.from({ length: 12 }, (_, m) => m);
    const used = all.filter((m) => lines.some((l) => l.months[m].fact || l.months[m].plan !== null));
    return used.length ? all.slice(used[0], this.year() === this.now() ? 12 : used.at(-1)! + 1) : all;
  });
  readonly rows = computed<Shown[]>(() => {
    const sections = this.report.data()?.sections ?? [];
    const sum = (lines: ReportLine[], sign = 1) => Array.from({ length: 12 }, (_, m) => { const c = add(lines.map((l) => one(l.months[m]))); return { ...c, fact: c.fact * sign, plan: c.plan === null ? null : c.plan * sign, diff: c.diff === null ? null : c.diff * sign }; });
    const out: Shown[] = [];
    for (const s of sections) {
      const sign = s.type === 'income' ? 1 : -1;
      const months = sum(s.lines);
      out.push({ name: s.name ?? (sign > 0 ? this.t('Доход', 'Income') : this.t('Прочие статьи', 'Other items')), head: true, sign, line: null, months, total: add(months) });
      for (const l of s.lines) out.push({ name: l.category || this.t('Без статьи', 'No item'), head: false, sign, line: l.category ? l : null, months: l.months.map(one), total: add(l.months.map(one)) });
    }
    if (out.length) {
      const each = sections.map((s) => sum(s.lines, s.type === 'income' ? 1 : -1));
      const months = Array.from({ length: 12 }, (_, m) => add(each.map((x) => x[m])));
      out.push({ name: this.t('Прибыль', 'Profit'), head: true, sign: 1, line: null, months, total: add(months) });
    }
    return out;
  });
  readonly fromFile = computed(() => this.rows().some((r) => r.months.some((m) => m.file)));

  constructor() {
    effect(() => { const x = this.tab(); if (x === 'works' || x === 'cash' || x === 'profit') this.view.set(x); });
  }

  open(tab: Tab) {
    this.view.set(tab);
    void this.router.navigate([], { queryParams: { tab }, replaceUrl: true });
  }
  shift(by: number) { return addMonths(this.shownMonth(), by); }
  n(v: number): string { return Math.round(v) ? this.f.number(Math.round(v)) : '0'; }
  monthName(m: number): string { return new Intl.DateTimeFormat(this.prefs.lang() === 'en' ? 'en-GB' : 'ru-RU', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, m, 1))); }
  /** Spent more or earned less than planned. */
  off(x: Shown, c: Sum): boolean { return c.diff !== null && c.diff * x.sign < 0; }
  edit(x: Shown, month: number) {
    this.draft = x.months[month].plan;
    this.editing.set({ name: x.name, category: x.line!.category, type: x.sign > 0 ? 'income' : 'expense', month, fact: x.months[month].fact });
  }
  async save() {
    const e = this.editing()!;
    const body = { month: `${this.year()}-${String(e.month + 1).padStart(2, '0')}-01`, type: e.type, category: e.category, plan: this.draft === null || String(this.draft) === '' ? null : this.draft, currency: this.currency() };
    if (await this.work.run(() => this.api.put('/finance/plan', body), this.t('План сохранён', 'Plan saved'))) {
      this.editing.set(null);
      this.report.reload();
      this.hub.touch('finance');
    }
  }
  excel() {
    void this.work.run(() => this.api.download(`/finance/report/export?${new URLSearchParams({ year: String(this.year()), currency: this.currency(), costs: this.costs() })}`, `pl-${this.year()}.xlsx`));
  }
}
