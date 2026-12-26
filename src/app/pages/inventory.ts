import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Item } from '../core/types';
import { Dialog, Empty, Icon, Page, Wait } from '../ui/kit';

interface Movement { id: string; delta: number; reason: string; note: string | null; createdAt: string }

@Component({
  selector: 'app-inventory',
  imports: [FormsModule, Page, Icon, Dialog, Empty, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Инвентарь', 'Supplies')">
      <ng-container tools>
        @if (low().length) { <button type="button" class="btn" [attr.aria-pressed]="onlyLow()" (click)="onlyLow.set(!onlyLow())"><ui-icon name="shopping-cart" />{{ onlyLow() ? t('Показать всё', 'Show all') : t('Купить', 'To buy') + ': ' + low().length }}</button> }
        @if (store.manager()) { <button type="button" class="btn btn-primary" (click)="edit(null)"><ui-icon name="plus" />{{ t('Добавить', 'Add') }}</button> }
      </ng-container>
      @if (items.data()) {
        @for (g of groups(); track g.name) {
          <section class="mb-6"><h2 class="mb-2 text-sm font-semibold text-soft">{{ g.name || t('Без раздела', 'No category') }}</h2>
            <div class="card divide-y divide-line">
              @for (i of g.list; track i.id) {
                <div class="flex items-center gap-1 pr-2">
                  <button type="button" class="row min-w-0 flex-1" [disabled]="!store.manager()" (click)="edit(i)"><span class="min-w-0 flex-1"><span class="block truncate font-medium">{{ i.name }}</span><span class="block truncate text-[13px] text-soft">{{ note(i) }}</span></span>
                    @if (i.quantity < i.minQuantity) { <span class="chip chip-warn">{{ t('Мало', 'Low') }}</span> }
                    <span class="min-w-14 text-right font-semibold tabular-nums">{{ i.quantity }} <span class="text-sm font-normal text-soft">{{ i.measure }}</span></span></button>
                  <button type="button" class="btn btn-quiet btn-icon" [disabled]="i.quantity < 1" (click)="move(i, 'use')" [attr.aria-label]="t('Списать', 'Use') + ': ' + i.name" [title]="t('Списать', 'Use')"><ui-icon name="minus" /></button>
                  @if (store.manager()) { <button type="button" class="btn btn-quiet btn-icon" (click)="move(i, 'purchase')" [attr.aria-label]="t('Пополнить', 'Restock') + ': ' + i.name" [title]="t('Пополнить', 'Restock')"><ui-icon name="plus" /></button> }
                </div>
              }
            </div></section>
        } @empty { <ui-empty icon="package" [title]="t('Инвентаря пока нет', 'No supplies yet')" [text]="t('Добавьте бельё, моющие средства, кофе и укажите минимум: система напомнит, когда пора купить.', 'Add linen, detergents, coffee and set a minimum: the system tells you when to buy more.')" /> }
      } @else { <ui-wait [error]="items.error()" (retry)="items.reload()" /> }
    </ui-page>
    @if (editing(); as i) {
      <ui-dialog [title]="i.id ? i.name : t('Новая позиция', 'New item')" (closed)="editing.set(null)">
        <form id="item" class="grid grid-cols-2 gap-4" (ngSubmit)="save(i.id)">
          <label class="field col-span-2"><span>{{ t('Название', 'Name') }}</span><input class="input" name="name" [(ngModel)]="d.name" required maxlength="160" /></label>
          <label class="field"><span>{{ t('Раздел', 'Category') }}</span><input class="input" name="cat" list="cats" [(ngModel)]="d.category" maxlength="120" /><datalist id="cats">@for (g of names(); track g) { <option [value]="g"></option> }</datalist></label>
          <label class="field"><span>{{ t('Единица', 'Unit of measure') }}</span><input class="input" name="measure" [(ngModel)]="d.measure" maxlength="20" [placeholder]="t('шт, л, кг', 'pcs, l, kg')" /></label>
          <label class="field"><span>{{ t('Сейчас есть', 'In stock') }}</span><input class="input" type="number" name="qty" min="0" inputmode="numeric" [(ngModel)]="d.quantity" /></label>
          <label class="field"><span>{{ t('Напомнить, если меньше', 'Remind when below') }}</span><input class="input" type="number" name="min" min="0" inputmode="numeric" [(ngModel)]="d.minQuantity" /></label>
          <label class="field"><span>{{ t('Цена за единицу', 'Price each') }}, {{ store.ws().defaultCurrency }}</span><input class="input" type="number" name="price" min="0" step="0.01" inputmode="decimal" [(ngModel)]="d.price" /></label>
          <label class="field"><span>{{ t('Где лежит', 'Where') }}</span><select class="input" name="unit" [(ngModel)]="d.unitId"><option [ngValue]="null">{{ t('Общий склад', 'Shared storage') }}</option>@for (u of store.activeUnits(); track u.id) { <option [ngValue]="u.id">{{ u.name }}</option> }</select></label>
        </form>
        @if (history().length) {
          <h3 class="h-section mt-5">{{ t('История', 'History') }}</h3>
          <ul class="mt-1 divide-y divide-line text-sm">@for (h of history(); track h.id) { <li class="flex items-center gap-3 py-2"><span class="w-12 shrink-0 font-semibold tabular-nums" [class]="h.delta > 0 ? 'text-good' : ''">{{ h.delta > 0 ? '+' : '' }}{{ h.delta }}</span><span class="min-w-0 flex-1 truncate text-soft">{{ h.note || reason(h.reason) }}</span><time class="shrink-0 text-faint">{{ f.when(h.createdAt) }}</time></li> }</ul>
        }
        <ng-container foot>
          @if (i.id) { <button type="button" class="btn btn-danger mr-auto" [disabled]="work.on()" (click)="remove(i)">{{ t('Удалить', 'Delete') }}</button> }
          <button type="submit" form="item" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button>
        </ng-container>
      </ui-dialog>
    }
    @if (moving(); as m) {
      <ui-dialog size="sm" [title]="(m.reason === 'use' ? t('Списать', 'Use') : t('Пополнить', 'Restock')) + ': ' + m.item.name" (closed)="moving.set(null)">
        <form id="move" class="grid gap-4" (ngSubmit)="apply()">
          <label class="field"><span>{{ t('Сколько', 'How many') + (m.item.measure ? ', ' + m.item.measure : '') }}</span><input class="input" type="number" name="amount" min="1" [max]="m.reason === 'use' ? m.item.quantity : 100000" inputmode="numeric" [(ngModel)]="mv.amount" required /></label>
          @if (m.reason === 'purchase') {
            <label class="field"><span>{{ t('Цена за единицу', 'Price each') }}, {{ store.ws().defaultCurrency }}</span><input class="input" type="number" name="price" min="0" step="0.01" inputmode="decimal" [(ngModel)]="mv.price" /></label>
            <label class="flex min-h-10 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" name="expense" [(ngModel)]="mv.expense" />{{ t('Записать в расходы', 'Record as an expense') }} @if (mv.price && mv.amount) { <b class="ml-auto tabular-nums">{{ f.money(mv.price * mv.amount) }}</b> }</label>
          }
          <label class="field"><span>{{ t('Заметка', 'Note') }}</span><input class="input" name="note" [(ngModel)]="mv.note" maxlength="300" /></label>
        </form>
        <ng-container foot><button type="submit" form="move" class="btn btn-primary" [disabled]="work.on()">{{ m.reason === 'use' ? t('Списать', 'Use') : t('Пополнить', 'Restock') }}</button></ng-container>
      </ui-dialog>
    }`,
})
export class Inventory {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly work = busy();
  readonly onlyLow = signal(false);
  readonly editing = signal<{ id: string; name: string } | null>(null);
  readonly moving = signal<{ item: Item; reason: 'use' | 'purchase' } | null>(null);
  readonly history = signal<Movement[]>([]);
  readonly items = live(() => this.api.get<Item[]>('/inventory'), ['inventory']);
  readonly low = computed(() => (this.items.data() ?? []).filter((i) => i.quantity < i.minQuantity));
  readonly names = computed(() => [...new Set((this.items.data() ?? []).map((i) => i.category).filter(Boolean))].sort());
  readonly groups = computed(() => {
    const list = this.onlyLow() && this.low().length ? this.low() : (this.items.data() ?? []);
    return [...new Set(list.map((i) => i.category))].sort().map((name) => ({ name, list: list.filter((i) => i.category === name) }));
  });
  d = { name: '', category: '', quantity: 0, minQuantity: 0, measure: '', price: 0, unitId: null as string | null };
  mv = { amount: 1, price: 0, expense: true, note: '' };

  note(i: Item) { return [this.store.unit(i.unitId)?.name ?? this.t('Общий склад', 'Shared storage'), i.minQuantity ? `${this.t('минимум', 'minimum')} ${i.minQuantity}` : null].filter(Boolean).join(' · '); }
  reason(r: string) { return ({ purchase: this.t('Пополнение', 'Restock'), use: this.t('Списание', 'Used'), import: this.t('Из файла', 'From a file'), count: this.t('Пересчёт', 'Recount') } as Record<string, string>)[r] ?? this.t('Изменение', 'Change'); }
  edit(i: Item | null) {
    this.d = { name: i?.name ?? '', category: i?.category ?? '', quantity: i?.quantity ?? 0, minQuantity: i?.minQuantity ?? 0, measure: i?.measure ?? '', price: i?.price ?? 0, unitId: i?.unitId ?? null };
    this.history.set([]);
    this.editing.set(i ?? { id: '', name: '' });
    if (i) void this.api.get<Movement[]>(`/inventory/${i.id}/history`).then((h) => this.history.set(h.slice(0, 12)), () => undefined);
  }
  async save(id: string) {
    if (!this.d.name.trim()) return this.notes.show(this.t('Впишите название', 'Enter a name'), 'bad');
    const body = { ...this.d, quantity: Number(this.d.quantity) || 0, minQuantity: Number(this.d.minQuantity) || 0, price: Number(this.d.price) || 0 };
    if (await this.work.run(() => (id ? this.api.patch(`/inventory/${id}`, body) : this.api.post('/inventory', body)), this.t('Сохранено', 'Saved'))) this.done();
  }
  async remove(i: { id: string; name: string }) {
    if (!(await this.notes.confirm({ title: `${this.t('Удалить', 'Delete')}: ${i.name}?`, action: this.t('Удалить', 'Delete'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete(`/inventory/${i.id}`), this.t('Удалено', 'Deleted'))) this.done();
  }
  move(item: Item, reason: 'use' | 'purchase') {
    this.mv = { amount: reason === 'use' ? 1 : Math.max(1, item.minQuantity - item.quantity), price: item.price, expense: true, note: '' };
    this.moving.set({ item, reason });
  }
  async apply() {
    const m = this.moving()!;
    const body = { reason: m.reason, amount: Number(this.mv.amount), note: this.mv.note || undefined, ...(m.reason === 'purchase' ? { price: Number(this.mv.price) || 0, expense: this.mv.expense } : {}) };
    if (await this.work.run(() => this.api.post(`/inventory/${m.item.id}/move`, body), this.t('Сохранено', 'Saved'))) this.done();
  }
  private done() {
    this.editing.set(null);
    this.moving.set(null);
    this.hub.touch('inventory', 'finance');
  }
}
