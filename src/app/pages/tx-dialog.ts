import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { CashBox, Tx } from '../core/types';
import { Dialog, Files, Icon } from '../ui/kit';

interface Receipt { fileId: string; url: string; date: string; amount: number; currency: string; category: string; description: string }

@Component({
  selector: 'app-tx-dialog',
  imports: [FormsModule, RouterLink, Dialog, Icon, Files],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog [title]="tx() ? t('Операция', 'Transaction') : t('Новая операция', 'New transaction')" (closed)="closed.emit()">
      @if (locked()) { <p class="notice mb-4"><ui-icon name="info" /><span>{{ t('Эта сумма берётся из брони.', 'This amount comes from a booking.') }} <a class="link" routerLink="/calendar" [queryParams]="{ booking: tx()!.bookingId, date: tx()!.date }">{{ t('Открыть бронь', 'Open the booking') }}</a></span></p> }
      <form id="tx" class="grid grid-cols-2 gap-4" (ngSubmit)="save()">
        <div class="col-span-2 flex flex-wrap items-center gap-3">
          <div class="segment" role="group"><button type="button" [disabled]="locked()" [attr.aria-pressed]="d().type === 'expense'" (click)="set({ type: 'expense' })">{{ t('Расход', 'Expense') }}</button><button type="button" [disabled]="locked()" [attr.aria-pressed]="d().type === 'income'" (click)="set({ type: 'income' })">{{ t('Доход', 'Income') }}</button></div>
          @if (!tx() && store.boot()?.ai?.configured) { <ui-files accept="image/*" [disabled]="reading.on()" (picked)="read($event[0])"><ui-icon [name]="reading.on() ? 'loader-circle' : 'camera'" />{{ reading.on() ? t('Читаю чек…', 'Reading…') : t('Заполнить по фото чека', 'Fill in from a receipt') }}</ui-files> }
        </div>
        @if (receipt(); as r) { <a class="col-span-2 flex items-center gap-3 text-sm" [href]="r" target="_blank" rel="noopener"><img [src]="r" alt="" class="h-16 w-16 rounded-lg bg-sunken object-cover" /><span class="link">{{ t('Фото чека', 'Receipt photo') }}</span></a> }
        <label class="field"><span>{{ t('Сумма', 'Amount') }}</span><input class="input" type="number" name="amount" min="0.01" step="0.01" inputmode="decimal" [ngModel]="d().amount" (ngModelChange)="set({ amount: $event })" [disabled]="locked()" required /></label>
        <label class="field"><span>{{ t('Валюта', 'Currency') }}</span><input class="input uppercase" name="currency" list="currencies" [ngModel]="d().currency" (ngModelChange)="set({ currency: $event.toUpperCase() })" [disabled]="locked()" maxlength="3" minlength="3" required /></label>
        <label class="field"><span>{{ t('Дата', 'Date') }}</span><input class="input" type="date" name="date" [ngModel]="d().date" (ngModelChange)="set({ date: $event })" [disabled]="locked()" required /></label>
        <label class="field"><span>{{ t('Категория', 'Category') }}</span><input class="input" name="category" list="categories" [ngModel]="d().category" (ngModelChange)="set({ category: $event })" [disabled]="locked()" maxlength="120" /></label>
        <label class="field col-span-2"><span>{{ t('Объект', 'Property') }}</span><select class="input" name="unit" [ngModel]="d().unitId ?? ''" (ngModelChange)="set({ unitId: $event || null })" [disabled]="locked()"><option value="">{{ t('Общее, без объекта', 'General, no property') }}</option>@for (u of store.units(); track u.id) { <option [value]="u.id">{{ u.name }}</option> }</select></label>
        <label class="field"><span>{{ t('Кто выполнил', 'Who did it') }}</span><select class="input" name="worker" [ngModel]="d().workerId ?? ''" (ngModelChange)="set({ workerId: $event || null })" [disabled]="locked()"><option value="">—</option>@for (m of store.team(); track m.id) { <option [value]="m.id">{{ m.name }}</option> }</select></label>
        <label class="field"><span>{{ t('Кто отвечает за деньги', 'Accountable') }}</span><select class="input" name="staff" [ngModel]="d().staffId ?? ''" (ngModelChange)="set({ staffId: $event || null })" [disabled]="locked()"><option value="">—</option>@for (m of store.team(); track m.id) { <option [value]="m.id">{{ m.name }}</option> }</select></label>
        <label class="field"><span>{{ t('Подстатья', 'Sub-item') }}</span><input class="input" name="sub" [ngModel]="d().subCategory" (ngModelChange)="set({ subCategory: $event })" [disabled]="locked()" maxlength="120" /></label>
        <label class="field"><span>{{ t('Касса', 'Cash box') }}</span><input class="input" name="account" list="accounts" [ngModel]="d().account" (ngModelChange)="set({ account: $event })" [disabled]="locked()" maxlength="80" [placeholder]="t('Не учитывать', 'Not tracked')" /></label>
        <label class="flex min-h-9 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" name="oneoff" [ngModel]="d().oneOff" (ngModelChange)="set({ oneOff: $event })" [disabled]="locked()" />{{ t('Разовый расход', 'One off') }}</label>
        <label class="flex min-h-9 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" name="internal" [ngModel]="d().internal" (ngModelChange)="set({ internal: $event })" [disabled]="locked()" />{{ t('Перевод между своими', 'Internal transfer') }}</label>
        <datalist id="accounts">@for (b of accounts(); track b) { <option [value]="b"></option> }</datalist>
        <label class="field col-span-2"><span>{{ t('За что', 'What for') }}</span><textarea class="input !min-h-[4rem]" name="text" [ngModel]="d().description" (ngModelChange)="set({ description: $event })" [disabled]="locked()" maxlength="1000"></textarea></label>
        <datalist id="categories">@for (c of names(); track c) { <option [value]="c"></option> }</datalist>
        <datalist id="currencies">@for (c of currencies; track c) { <option [value]="c"></option> }</datalist>
      </form>
      <ng-container foot>
        @if (!locked()) {
          @if (tx()) { <button type="button" class="btn btn-danger mr-auto" [disabled]="work.on()" (click)="remove()">{{ t('Удалить', 'Delete') }}</button> }
          <button type="submit" form="tx" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button>
        }
      </ng-container>
    </ui-dialog>`,
})
export class TxDialog {
  readonly t = inject(Prefs).t;
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly tx = input<Tx | null>(null);
  readonly closed = output<void>();
  readonly work = busy();
  readonly reading = busy();
  readonly currencies = ['UAH', 'USD', 'EUR', 'PLN', 'ILS', 'GBP', 'TRY', 'GEL', 'RUB', 'KZT'];
  readonly categories = live(() => this.api.get<{ type: string; name: string }[]>('/finance/categories'), []);
  private readonly boxes = live(() => this.api.get<CashBox[]>('/finance/cash'), []);
  readonly accounts = computed(() => [...new Set((this.boxes.data() ?? []).map((b) => b.account))]);
  private readonly fileId = signal<string | null>(null);
  private readonly photo = signal<string | null>(null);
  private readonly edits = signal<Partial<Tx>>({});
  readonly d = computed(() => ({ type: 'expense' as Tx['type'], amount: null as number | null, currency: this.store.ws().defaultCurrency, date: this.store.today(), category: '' as string | null, description: '' as string | null, unitId: null as string | null, subCategory: '' as string | null, staffId: null as string | null, workerId: null as string | null, account: null as string | null, oneOff: false, internal: false, ...this.tx(), ...this.edits() }));
  readonly locked = computed(() => this.tx()?.source === 'booking');
  readonly receipt = computed(() => this.photo() ?? this.tx()?.receipt ?? null);
  readonly names = computed(() => (this.categories.data() ?? []).filter((c) => c.type === this.d().type).map((c) => c.name));
  set(p: Partial<Tx>) { this.edits.update((e) => ({ ...e, ...p })); }

  async read(file: File) {
    const r = await this.reading.run(() => this.api.upload<Receipt>('/ai/receipt', [file]));
    if (!r) return;
    this.fileId.set(r.fileId);
    this.photo.set(r.url);
    this.set({ type: 'expense', amount: r.amount, currency: r.currency, date: r.date, category: r.category, description: r.description });
    this.notes.show(this.t('Чек прочитан, проверьте сумму', 'Receipt read, check the amount'));
  }
  async save() {
    const d = this.d();
    if (!d.amount || d.amount <= 0 || !d.date) return this.notes.show(this.t('Укажите сумму и дату', 'Enter the amount and date'), 'bad');
    const body = { type: d.type, amount: d.amount, currency: d.currency, date: d.date, category: d.category ?? '', description: d.description ?? '', unitId: d.unitId, subCategory: d.subCategory ?? '', staffId: d.staffId, workerId: d.workerId, account: d.account?.trim() || null, oneOff: d.oneOff, internal: d.internal, ...(this.fileId() ? { fileId: this.fileId() } : {}) };
    if (await this.work.run(() => (this.tx() ? this.api.patch(`/finance/${this.tx()!.id}`, body) : this.api.post('/finance', body)), this.t('Сохранено', 'Saved'))) this.done();
  }
  async remove() {
    if (!(await this.notes.confirm({ title: this.t('Удалить операцию?', 'Delete the transaction?'), action: this.t('Удалить', 'Delete'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete(`/finance/${this.tx()!.id}`), this.t('Удалено', 'Deleted'))) this.done();
  }
  private done() {
    this.hub.touch('finance');
    this.closed.emit();
  }
}
