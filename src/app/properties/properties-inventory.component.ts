import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { InventoryCategory, PortfolioService } from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';

@Component({
  selector: 'app-properties-inventory',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <div class="flex items-center justify-between gap-3">
        <p class="text-xs text-slate-500">
          {{ i18n.lang() === 'ru' ? 'Учёт расходников и быстрое пополнение склада' : 'Stock levels and quick restocking' }}
        </p>
        <button
          type="button"
          (click)="addCategory()"
          class="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
        >
          + {{ i18n.lang() === 'ru' ? 'Категория' : 'Category' }}
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        @for (cat of portfolio.inventory(); track cat.id) {
          <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
            <div class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 class="text-sm font-semibold text-slate-900 dark:text-white">{{ cat.name }}</h3>
              <button type="button" (click)="addItem(cat)" class="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                + {{ i18n.lang() === 'ru' ? 'Позиция' : 'Item' }}
              </button>
            </div>
            <div class="divide-y divide-slate-100 dark:divide-slate-800">
              @for (item of cat.items; track item.id) {
                <div class="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="text-xs font-medium text-slate-900 dark:text-white truncate">{{ item.name }}</div>
                    <div class="text-[11px] text-slate-500">{{ item.price ?? 0 | number:'1.2-2' }}</div>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" (click)="stepStock(item.id, -1)" class="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800">−</button>
                    <span class="w-8 text-center text-xs font-bold tabular-nums">{{ item.quantity }}</span>
                    <button type="button" (click)="stepStock(item.id, 1)" class="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800">+</button>
                  </div>
                </div>
              } @empty {
                <div class="px-4 py-6 text-center text-xs text-slate-400">—</div>
              }
            </div>
          </div>
        } @empty {
          <div class="md:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-400">
            {{ i18n.lang() === 'ru' ? 'Склад пуст. Добавьте первую категорию.' : 'Inventory is empty. Add your first category.' }}
          </div>
        }
      </div>
    </div>
  `,
})
export class PropertiesInventoryComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  addCategory(): void {
    const name = prompt(this.i18n.lang() === 'ru' ? 'Название категории:' : 'Category name:');
    if (!name?.trim()) return;
    const next: InventoryCategory[] = [
      ...this.portfolio.inventory(),
      { id: `inv-cat-${Date.now()}`, name: name.trim(), items: [] },
    ];
    this.api.updateInventory(next).subscribe((res) => {
      if (res.success) this.toast.success(this.i18n.t('saved'));
      else this.toast.error(res.error || 'Failed to save');
    });
  }

  addItem(cat: InventoryCategory): void {
    const name = prompt(this.i18n.lang() === 'ru' ? 'Название позиции:' : 'Item name:');
    if (!name?.trim()) return;
    const priceRaw = prompt(this.i18n.lang() === 'ru' ? 'Цена за шт.:' : 'Unit price:', '0');
    const price = Math.max(0, Number(priceRaw) || 0);
    const next = this.portfolio.inventory().map((c) =>
      c.id === cat.id
        ? {
            ...c,
            items: [
              ...c.items,
              { id: `inv-item-${Date.now()}`, name: name.trim(), quantity: 0, price },
            ],
          }
        : c,
    );
    this.api.updateInventory(next).subscribe((res) => {
      if (res.success) this.toast.success(this.i18n.t('saved'));
      else this.toast.error(res.error || 'Failed to save');
    });
  }

  stepStock(itemId: string, delta: number): void {
    this.api.updateInventoryStock(itemId, delta).subscribe((res) => {
      if (!res.success) this.toast.error(res.error || 'Failed to update stock');
    });
  }
}
