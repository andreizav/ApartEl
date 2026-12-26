import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Entity, ImportJob, ImportRow } from '../core/types';
import { Dialog, Empty, Icon, Wait } from '../ui/kit';
import { ENTITIES, importError } from './imports';

type Kind = 'text' | 'day' | 'money' | 'number' | 'long' | 'unit' | 'source' | 'type' | 'state';
interface Col { key: string; ru: string; en: string; kind: Kind; main?: boolean }
const c = (key: string, ru: string, en: string, kind: Kind = 'text', main = false): Col => ({ key, ru, en, kind, main });
const COLUMNS: Record<Entity, Col[]> = {
  bookings: [c('unit', 'Объект', 'Property', 'unit', true), c('guestName', 'Гость', 'Guest', 'text', true), c('startDate', 'Заезд', 'Check-in', 'day', true), c('endDate', 'Выезд', 'Check-out', 'day', true), c('price', 'Сумма', 'Price', 'money', true), c('source', 'Откуда', 'Source', 'source', true), c('guestPhone', 'Телефон', 'Phone'), c('currency', 'Валюта', 'Currency'), c('paid', 'Оплачено', 'Paid', 'number'), c('commission', 'Комиссия', 'Commission', 'number'), c('guests', 'Гостей', 'Guests', 'number'), c('externalRef', 'Код брони', 'Code'), c('status', 'Состояние', 'Status', 'state'), c('description', 'Заметка', 'Note', 'long')],
  units: [c('name', 'Название', 'Name', 'text', true), c('groupName', 'Здание', 'Building', 'text', true), c('officialAddress', 'Адрес', 'Address', 'text', true), c('basePrice', 'Цена за ночь', 'Per night', 'number', true), c('cleaningFee', 'Уборка', 'Cleaning', 'number'), c('maxGuests', 'Гостей', 'Guests', 'number'), c('bedrooms', 'Спален', 'Bedrooms', 'number'), c('wifiSsid', 'Wi-Fi', 'Wi-Fi'), c('wifiPassword', 'Пароль Wi-Fi', 'Wi-Fi password'), c('accessCodes', 'Коды, ключи', 'Codes, keys'), c('airbnbUrl', 'Airbnb', 'Airbnb'), c('bookingUrl', 'Booking.com', 'Booking.com'), c('notes', 'Заметки', 'Notes', 'long')],
  transactions: [c('date', 'Дата', 'Date', 'day', true), c('type', 'Вид', 'Type', 'type', true), c('amount', 'Сумма', 'Amount', 'money', true), c('category', 'Категория', 'Category', 'text', true), c('description', 'За что', 'What for', 'long', true), c('unit', 'Объект', 'Property', 'unit', true), c('currency', 'Валюта', 'Currency'), c('subCategory', 'Подкатегория', 'Subcategory'), c('group', 'Группа', 'Group', 'text', true), c('worker', 'Исполнитель', 'Worker', 'text', true), c('accountable', 'Ответственный', 'Accountable'), c('account', 'Касса', 'Cash box'), c('rate', 'Курс к доллару', 'Rate per dollar', 'number'), c('oneOff', 'Разовый расход (1 — да)', 'One off (1 is yes)', 'number')],
  clients: [c('name', 'Имя', 'Name', 'text', true), c('phoneNumber', 'Телефон', 'Phone', 'text', true), c('email', 'Почта', 'Email', 'text', true), c('country', 'Страна', 'Country', 'text', true), c('notes', 'Заметки', 'Notes', 'long')],
  inventory: [c('name', 'Название', 'Name', 'text', true), c('category', 'Раздел', 'Category', 'text', true), c('quantity', 'Есть', 'In stock', 'number', true), c('minQuantity', 'Минимум', 'Minimum', 'number', true), c('measure', 'Единица', 'Unit', 'text', true), c('price', 'Цена', 'Price', 'number', true), c('unit', 'Объект', 'Property', 'unit', true)],
  categories: [c('name', 'Статья', 'Item', 'text', true), c('section', 'Раздел отчёта', 'Report section', 'text', true), c('type', 'Тип', 'Type', 'type', true), c('subs', 'Подстатьи', 'Sub-items', 'long', true)],
  plans: [c('category', 'Статья', 'Item', 'text', true), c('month', 'Месяц', 'Month', 'day', true), c('plan', 'План', 'Plan', 'money', true), c('fact', 'Факт', 'Fact', 'money', true), c('type', 'Тип', 'Type', 'type', true), c('currency', 'Валюта', 'Currency')],
  rates: [c('date', 'День', 'Day', 'day', true), c('code', 'Валюта', 'Currency', 'text', true), c('perUsd', 'За 1 доллар', 'Per US dollar', 'number', true)],
  staff: [c('name', 'Имя', 'Name', 'text', true), c('role', 'Кем работает', 'Job', 'text', true), c('phone', 'Телефон', 'Phone', 'text', true), c('email', 'Почта', 'Email', 'text', true), c('payRate', 'Оплата', 'Pay', 'number', true)],
};

@Component({
  selector: 'app-import-review',
  imports: [FormsModule, RouterLink, Icon, Dialog, Empty, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-7' },
  template: `
    <a class="link inline-flex items-center gap-1 text-sm" routerLink="/imports"><ui-icon name="chevron-left" [size]="16" />{{ t('Все файлы', 'All files') }}</a>
    @if (job.data(); as j) {
      <div class="mb-5 mt-2 flex flex-wrap items-center gap-3"><div class="min-w-0 flex-1 basis-60"><h1 class="truncate text-2xl font-semibold tracking-tight">{{ j.fileName }}</h1>
          <p class="text-sm text-soft"><a class="link" [href]="j.fileUrl" target="_blank" rel="noopener">{{ t('Открыть исходный файл', 'Open the original') }}</a>@if (j.provider) { · {{ t('прочитано моделью', 'read by') }} {{ j.provider }} }</p></div>
        @if (j.status === 'review' || j.status === 'failed') { <button type="button" class="btn" [disabled]="work.on()" (click)="retry()"><ui-icon name="refresh-cw" />{{ t('Прочитать заново', 'Read again') }}</button> }
        @if (j.status === 'done') { <button type="button" class="btn btn-danger" [disabled]="work.on()" (click)="undo()"><ui-icon name="undo-2" />{{ t('Отменить загрузку', 'Undo the import') }}</button> }
      </div>
      @switch (j.status) {
        @case ('failed') { <p class="notice notice-bad"><ui-icon name="circle-alert" class="text-bad" />{{ error() }}</p> }
        @case ('undone') { <p class="notice"><ui-icon name="undo-2" />{{ t('Загрузка отменена, её записи удалены.', 'The import was undone and its records removed.') }}</p> }
        @case ('done') {
          <div class="card p-5"><p class="flex items-center gap-2 text-lg font-semibold"><ui-icon name="circle-check" [size]="24" class="text-good" />{{ t('Данные сохранены', 'The data is saved') }}</p>
            <ul class="mt-3 grid gap-1 text-sm">@for (e of entities; track e) { @if (j.summary?.created?.[e]; as n) { <li><a class="link" [routerLink]="links[e]">{{ f.entity(e) }}: {{ n }}</a></li> } } @if (completed(); as n) { <li><a class="link" routerLink="/calendar">{{ t('Дополнено броней', 'Bookings completed') }}: {{ n }}</a></li> }</ul>
            @if (j.summary?.skipped?.length) { <p class="mt-4 text-sm font-medium">{{ t('Не записано', 'Not saved') }}:</p><ul class="mt-1 list-disc pl-5 text-sm text-soft">@for (s of j.summary!.skipped; track $index) { <li>{{ s }}</li> }</ul> }</div>
        }
        @case ('review') {
          @if (!total()) { <ui-empty icon="search" [title]="t('В файле не нашлось данных', 'No data was found in the file')" [text]="t('Проверьте, тот ли это файл, или прочитайте его заново.', 'Check that this is the right file, or read it again.')" /> }
          @else {
            @if (j.notes.length) { <ul class="card mb-5 flex flex-col gap-2 p-4 text-sm">@for (n of j.notes; track $index) { <li class="flex items-start gap-2"><ui-icon [name]="n.tone === 'good' ? 'circle-check' : n.tone === 'warn' ? 'triangle-alert' : 'info'" [size]="18" class="mt-0.5" [class]="n.tone === 'good' ? 'text-good' : n.tone === 'warn' ? 'text-warn' : 'text-faint'" />{{ t(n.ru, n.en) }}</li> }</ul> }
            @if (guessed(); as g) { <div class="card mb-5 flex flex-wrap items-center gap-3 p-4 text-sm"><span class="min-w-0 flex-1 basis-60">{{ t('Валюта в файле не указана', 'The file does not name the currency') }} ({{ g.count }}). {{ t('Сейчас взята', 'Now used') }} {{ g.currency }}.</span>
                <select class="input w-auto" [ngModel]="g.currency" (ngModelChange)="recurrency($event)" [disabled]="work.on()" [attr.aria-label]="t('Валюта сумм', 'Currency of the amounts')">@for (c of currencies; track c) { <option [value]="c">{{ c }}</option> }</select></div> }
            @if (unknown().length) { <details class="card mb-5 p-4 text-sm"><summary class="cursor-pointer font-medium">{{ t('Новые названия объектов', 'New property names') }}: {{ unknown().length }}. {{ t('Если это уже известный объект под другим именем, укажите какой', 'If one is a known property under another name, choose it') }}</summary>
                <ul class="mt-3 grid gap-2 sm:grid-cols-2">@for (u of unknown(); track u) { <li class="flex items-center gap-2"><span class="min-w-0 flex-1 truncate">{{ u }}</span>
                    <select class="input w-44" [ngModel]="''" (ngModelChange)="rename(u, $event)" [disabled]="work.on()" [attr.aria-label]="u"><option value="">{{ t('Создать новый', 'Create new') }}</option>@for (x of targets(); track x) { @if (x !== u) { <option [value]="x">{{ x }}</option> } }</select></li> }</ul></details> }
            <div class="no-scrollbar -mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"><div class="segment" role="tablist">
              @for (e of present(); track e) { <button type="button" role="tab" class="whitespace-nowrap" [attr.aria-selected]="entity() === e" (click)="pick(e)">{{ f.entity(e) }} <span class="ml-1 text-faint">{{ j.counts[e]!.ready }}/{{ j.counts[e]!.total }}</span></button> }</div></div>
            <div class="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <label class="flex min-h-9 cursor-pointer items-center gap-2"><input type="checkbox" [checked]="allOn()" [indeterminate]="!allOn() && someOn()" (change)="toggleAll()" />{{ t('Выбрать все', 'Select all') }}</label>
              @if (attention()) { <label class="flex min-h-9 cursor-pointer items-center gap-2"><input type="checkbox" [checked]="onlyAttention()" (change)="onlyAttention.set(!onlyAttention())" />{{ t('Только с вопросами', 'Only with questions') }} ({{ attention() }})</label> }
              <span class="text-faint">{{ t('Нажмите на строку, чтобы исправить', 'Click a row to correct it') }}</span>
            </div>
            <ul class="card divide-y divide-line sm:hidden">
              @for (r of rows().slice(0, limit()); track r.id) {
                <li class="flex items-start gap-3 px-4 py-3" [class.text-faint]="!r.include">
                  <input type="checkbox" class="mt-0.5" [checked]="r.include" [disabled]="r.state === 'error' || work.on()" (change)="toggle(r)" [attr.aria-label]="t('Сохранить строку', 'Save this row')" />
                  <button type="button" class="min-w-0 flex-1 cursor-pointer text-left" (click)="open(r)">
                    <span class="flex items-baseline justify-between gap-3"><span class="font-medium">{{ show(r, columns()[0]) || '—' }}</span>@if (sum(r); as s) { <span class="whitespace-nowrap font-medium tabular-nums">{{ s }}</span> }</span>
                    <span class="block text-sm text-soft">{{ brief(r) }}</span>
                    @for (i of r.issues; track i) { <span class="mt-0.5 flex items-start gap-1 text-[13px]" [class]="tone(r)"><ui-icon [name]="r.state === 'update' ? 'plus' : 'triangle-alert'" [size]="14" class="mt-0.5" />{{ i }}</span> }
                  </button>
                </li>
              }
            </ul>
            <div class="card hidden overflow-x-auto sm:block"><table class="w-full text-sm">
              <thead><tr class="border-b border-line text-left text-[13px] text-soft"><th class="w-10 py-2.5 pl-4"><span class="sr-only">{{ t('Сохранить', 'Save') }}</span></th>@for (col of columns(); track col.key) { <th class="whitespace-nowrap px-3 py-2.5 font-medium" [class.text-right]="col.kind === 'money' || col.kind === 'number'">{{ t(col.ru, col.en) }}</th> }</tr></thead>
              <tbody class="divide-y divide-line">
                @for (r of rows().slice(0, limit()); track r.id) {
                  <tr class="cursor-pointer hover:bg-sunken/60" [class.text-faint]="!r.include" (click)="open(r)">
                    <td class="py-2.5 pl-4 align-top" (click)="$event.stopPropagation()"><input type="checkbox" [checked]="r.include" [disabled]="r.state === 'error' || work.on()" (change)="toggle(r)" [attr.aria-label]="t('Сохранить строку', 'Save this row')" /></td>
                    @for (col of columns(); track col.key; let first = $first) {
                      <td class="px-3 py-2.5 align-top" [class.text-right]="col.kind === 'money' || col.kind === 'number'" [class.tabular-nums]="col.kind !== 'text'">
                        @if (first) { <button type="button" class="cursor-pointer text-left font-medium">{{ show(r, col) || '—' }}</button>
                          @for (i of r.issues; track i) { <span class="mt-0.5 flex items-start gap-1 text-[13px]" [class]="tone(r)"><ui-icon [name]="r.state === 'update' ? 'plus' : 'triangle-alert'" [size]="14" class="mt-0.5" />{{ i }}</span> } }
                        @else { <span class="line-clamp-2 min-w-20">{{ show(r, col) }}</span> }
                      </td>
                    }
                  </tr>
                }
              </tbody></table></div>
            @if (rows().length > limit()) { <p class="mt-3 text-center"><button type="button" class="btn" (click)="limit.set(limit() + 200)">{{ t('Показать ещё', 'Show more') }} ({{ rows().length - limit() }})</button></p> }
            <div class="sticky bottom-20 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3 shadow-pop lg:bottom-4">
              @if (j.counts.bookings) { <label class="flex cursor-pointer items-center gap-2 pl-1 text-sm"><input type="checkbox" [checked]="income()" (change)="income.set(!income())" />{{ t('Записать доход от броней', 'Record booking income') }}</label>
                @if (j.counts.transactions && income()) { <span class="text-[13px] text-warn">{{ t('В файле есть и операции: проверьте, чтобы доход не попал дважды', 'The file also has transactions: make sure income is not counted twice') }}</span> } }
              <button type="button" class="btn btn-primary ml-auto" [disabled]="work.on() || !ready()" (click)="commit()">@if (work.on()) { <ui-icon name="loader-circle" /> }{{ t('Сохранить', 'Save') }} {{ prefs.plural(ready(), ['запись', 'записи', 'записей'], ['record', 'records']) }}</button>
            </div>
          }
        }
        @default { <div class="card flex flex-col items-center gap-4 p-10 text-center"><ui-icon name="loader-circle" [size]="28" class="text-accent-ink" />
            <p class="font-medium">{{ j.status === 'queued' ? t('Файл ждёт очереди', 'The file is waiting') : j.status === 'saving' ? t('Сохраняю', 'Saving') : t('Читаю файл', 'Reading the file') }}</p>
            <div class="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-sunken"><div class="h-full rounded-full bg-accent transition-[width]" [style.width.%]="j.progress"></div></div>
            <p class="max-w-md text-sm text-soft">{{ t('Можно уйти с этой страницы, чтение продолжится.', 'You can leave this page, reading continues.') }}</p></div> }
      }
    } @else { <ui-wait [error]="job.error()" (retry)="job.reload()" /> }

    @if (editing(); as r) {
      <ui-dialog [title]="t('Исправить строку', 'Correct the row')" (closed)="editing.set(null)">
        <form id="fix" class="grid grid-cols-2 gap-4" (ngSubmit)="fix(r)">
          @for (col of all[r.entity]; track col.key) {
            <label class="field" [class.col-span-2]="col.kind === 'long' || col.kind === 'unit'"><span>{{ t(col.ru, col.en) }}</span>
              @switch (col.kind) {
                @case ('long') { <textarea class="input !min-h-[4rem]" [name]="col.key" [(ngModel)]="draft[col.key]"></textarea> }
                @case ('day') { <input class="input" type="date" [name]="col.key" [(ngModel)]="draft[col.key]" /> }
                @case ('unit') { <input class="input" list="units" [name]="col.key" [(ngModel)]="draft[col.key]" autocomplete="off" /> }
                @case ('source') { <select class="input" [name]="col.key" [(ngModel)]="draft[col.key]">@for (s of sources; track s) { <option [value]="s">{{ f.source(s) }}</option> }</select> }
                @case ('type') { <select class="input" [name]="col.key" [(ngModel)]="draft[col.key]"><option value="expense">{{ t('Расход', 'Expense') }}</option><option value="income">{{ t('Доход', 'Income') }}</option></select> }
                @case ('state') { <select class="input" [name]="col.key" [(ngModel)]="draft[col.key]"><option value="confirmed">{{ t('Подтверждена', 'Confirmed') }}</option><option value="cancelled">{{ t('Отменена', 'Cancelled') }}</option></select> }
                @default { <input class="input" [name]="col.key" [(ngModel)]="draft[col.key]" [attr.inputmode]="col.kind === 'money' || col.kind === 'number' ? 'decimal' : null" /> }
              }</label>
          }
        </form>
        <datalist id="units">@for (u of store.units(); track u.id) { <option [value]="u.name"></option> }</datalist>
        <ng-container foot><button type="button" class="btn" (click)="editing.set(null)">{{ t('Отмена', 'Cancel') }}</button><button type="submit" form="fix" class="btn btn-primary" [disabled]="work.on()">{{ t('Готово', 'Done') }}</button></ng-container>
      </ui-dialog>
    }`,
})
export class ImportReview {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly id = input.required<string>();
  readonly work = busy();
  readonly all = COLUMNS;
  readonly entities = ENTITIES;
  readonly links: Record<Entity, string> = { bookings: '/calendar', units: '/properties', transactions: '/finance', clients: '/guests', inventory: '/inventory', staff: '/team', categories: '/finance/reports', plans: '/finance/reports', rates: '/finance/reports' };
  readonly sources = ['direct', 'airbnb', 'booking', 'vrbo', 'expedia', 'other'];
  readonly job = live(() => this.api.get<ImportJob>(`/imports/${this.id()}`), ['imports']);
  readonly chosen = signal<Entity | null>(null);
  readonly onlyAttention = signal(false);
  readonly income = signal(true);
  readonly limit = signal(200);
  readonly editing = signal<ImportRow | null>(null);
  draft: Record<string, string> = {};

  readonly error = computed(() => importError(this.job.data()?.error ?? null, this.prefs.lang()));
  readonly present = computed(() => ENTITIES.filter((e) => this.job.data()?.counts[e]));
  readonly entity = computed(() => (this.chosen() && this.present().includes(this.chosen()!) ? this.chosen()! : (this.present()[0] ?? 'bookings')));
  readonly columns = computed(() => COLUMNS[this.entity()].filter((x) => x.main));
  private readonly mine = computed(() => (this.job.data()?.rows ?? []).filter((r) => r.entity === this.entity()));
  private readonly asks = (r: ImportRow) => r.state === 'error' || r.state === 'duplicate' || (r.issues.length > 0 && r.state !== 'update');
  readonly attention = computed(() => this.mine().filter(this.asks).length);
  readonly rows = computed(() => (this.onlyAttention() && this.attention() ? this.mine().filter(this.asks) : this.mine()));
  readonly total = computed(() => this.job.data()?.rows?.length ?? 0);
  readonly ready = computed(() => (this.job.data()?.rows ?? []).filter((r) => r.include).length);
  /** "Select all" does not bring back repetitions: they are ticked one by one. */
  private readonly bulk = computed(() => {
    const sound = this.mine().filter((r) => r.state !== 'error');
    const fresh = sound.filter((r) => r.state !== 'duplicate');
    return fresh.length ? fresh : sound;
  });
  readonly allOn = computed(() => this.bulk().length > 0 && this.bulk().every((r) => r.include));
  readonly someOn = computed(() => this.mine().some((r) => r.include));
  /** Properties the file would add; each may turn out to be a known one. */
  readonly unknown = computed(() => (this.job.data()?.rows ?? []).filter((r) => r.entity === 'units' && r.state === 'new' && r.include).map((r) => String(r.data['name'])));
  readonly targets = computed(() => [...new Set([...this.store.units().map((u) => u.name), ...this.unknown()])].sort((a, b) => a.localeCompare(b)));
  readonly currencies = ['UAH', 'USD', 'EUR', 'PLN', 'ILS', 'GBP', 'TRY', 'GEL', 'RUB', 'KZT'];
  readonly guessed = computed(() => {
    const rows = (this.job.data()?.rows ?? []).filter((r) => r.include && String(r.data['note'] ?? '').includes('guessed'));
    return rows.length ? { count: rows.length, currency: String(rows[0].data['currency']) } : null;
  });
  readonly completed = computed(() => (this.job.data()?.summary as { updated?: unknown[] } | null)?.updated?.length ?? 0);

  pick(e: Entity) { this.chosen.set(e); this.limit.set(200); this.onlyAttention.set(false); }
  show(r: ImportRow, col: Col): string {
    const v = r.data[col.key];
    if (v === null || v === undefined || v === '') return '';
    if (col.kind === 'day') return /^\d{4}-\d\d-\d\d$/.test(String(v)) ? this.f.day(String(v)) : String(v);
    if (col.kind === 'money') return v ? this.f.money(Number(v), String(r.data['currency'] || '')) : '';
    if (col.kind === 'number') return this.f.number(Number(v));
    if (col.kind === 'source') return this.f.source(String(v));
    if (col.kind === 'type') return v === 'income' ? this.t('Доход', 'Income') : this.t('Расход', 'Expense');
    return String(v);
  }
  tone(r: ImportRow): string { return r.state === 'error' ? 'text-bad' : r.state === 'update' ? 'text-good' : 'text-warn'; }
  /** The same row on a phone: name and sum above, the rest in one line. */
  sum(r: ImportRow): string {
    const col = this.columns().find((x) => x.kind === 'money');
    return col ? this.show(r, col) : '';
  }
  brief(r: ImportRow): string {
    const stay = r.entity === 'bookings' && r.data['startDate'] && r.data['endDate'];
    return this.columns().slice(1).filter((x) => x.kind !== 'money' && !(stay && x.key === 'endDate'))
      .map((x) => (stay && x.key === 'startDate' ? this.f.range(String(r.data['startDate']), String(r.data['endDate'])) : this.show(r, x))).filter(Boolean).join(' · ');
  }
  open(r: ImportRow) {
    this.draft = Object.fromEntries(COLUMNS[r.entity].map((x) => [x.key, r.data[x.key] === null || r.data[x.key] === undefined ? '' : String(r.data[x.key])]));
    this.editing.set(r);
  }
  private async edit(rows: { id: string; include?: boolean; data?: Record<string, string> }[]) {
    const ok = await this.work.run(() => this.api.patch(`/imports/${this.id()}`, { rows }));
    this.job.reload();
    return ok;
  }
  async rename(from: string, to: string) {
    if (!to) return;
    await this.work.run(() => this.api.post(`/imports/${this.id()}/rename`, { kind: 'units', from, to }));
    this.job.reload();
  }
  async recurrency(currency: string) {
    await this.work.run(() => this.api.post(`/imports/${this.id()}/currency`, { currency }));
    this.job.reload();
  }
  toggle(r: ImportRow) { void this.edit([{ id: r.id, include: !r.include }]); }
  toggleAll() {
    const include = !this.allOn();
    void this.edit((include ? this.bulk() : this.mine().filter((r) => r.include)).map((r) => ({ id: r.id, include })));
  }
  async fix(r: ImportRow) {
    if (await this.edit([{ id: r.id, data: this.draft }])) this.editing.set(null);
  }
  async commit() {
    if (await this.work.run(() => this.api.post(`/imports/${this.id()}/commit`, { bookingIncome: this.income() }))) {
      this.job.reload();
      this.hub.touch('units', 'bookings', 'finance', 'inventory', 'team', 'inbox', 'imports');
      window.scrollTo({ top: 0 });
    }
  }
  async retry() { if (await this.work.run(() => this.api.post(`/imports/${this.id()}/retry`))) this.job.reload(); }
  async undo() {
    if (!(await this.notes.confirm({ title: this.t('Отменить загрузку?', 'Undo the import?'), text: this.t('Всё, что добавил этот файл, исчезнет. То, чем вы уже пользовались после загрузки, останется.', 'Everything this file added is removed. What you have used since then stays.'), action: this.t('Отменить загрузку', 'Undo the import'), danger: true }))) return;
    if (await this.work.run(() => this.api.post(`/imports/${this.id()}/undo`), this.t('Загрузка отменена', 'The import was undone'))) {
      this.job.reload();
      this.hub.touch('units', 'bookings', 'finance', 'inventory', 'team', 'inbox', 'imports');
    }
  }
}
