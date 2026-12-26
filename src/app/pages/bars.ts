import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';

interface Month { month: string; income: number; expense: number }

/** Income and expenses side by side for every month, one scale for both. */
@Component({
  selector: 'app-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-soft">
      <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-booking"></span>{{ t('Доход', 'Income') }}</span>
      <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-airbnb"></span>{{ t('Расход', 'Expenses') }}</span>
      <span class="ml-auto min-h-5 tabular-nums text-ink" aria-live="polite">@if (shown(); as m) { {{ f.month(m.month + '-01') }}: {{ f.money(m.income, currency(), 0) }} / {{ f.money(m.expense, currency(), 0) }} }</span>
    </div>
    <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs text-faint">
      <div class="flex h-44 flex-col-reverse justify-between text-right tabular-nums">@for (x of ticks(); track x) { <span class="-my-2 leading-4">{{ short(x) }}</span> }</div>
      <div class="relative h-44" (mouseleave)="at.set(null)">
        @for (x of ticks(); track x) { <div class="absolute inset-x-0 border-t border-line" [style.bottom.%]="(x / top()) * 100"></div> }
        <div class="absolute inset-0 flex">
          @for (m of months(); track m.month; let i = $index) {
            <button type="button" class="flex h-full min-w-0 flex-1 cursor-default items-end justify-center gap-0.5 rounded-md" [class.bg-sunken]="at() === i" (mouseenter)="at.set(i)" (focus)="at.set(i)" (blur)="at.set(null)" (click)="at.set(i)" [attr.aria-label]="f.month(m.month + '-01') + ': ' + t('доход', 'income') + ' ' + f.money(m.income, currency(), 0) + ', ' + t('расход', 'expenses') + ' ' + f.money(m.expense, currency(), 0)">
              <span class="w-[36%] max-w-6 rounded-t bg-booking" [style.height.%]="(m.income / top()) * 100"></span><span class="w-[36%] max-w-6 rounded-t bg-airbnb" [style.height.%]="(m.expense / top()) * 100"></span>
            </button>
          }
        </div>
      </div>
      <span></span>
      <div class="mt-1.5 flex">@for (m of months(); track m.month; let i = $index) { <span class="min-w-0 flex-1 truncate text-center">{{ i % every() === 0 ? f.month(m.month + '-01', false) : '' }}</span> }</div>
    </div>`,
})
export class Bars {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly months = input.required<Month[]>();
  readonly currency = input.required<string>();
  readonly at = signal<number | null>(null);
  readonly shown = computed(() => (this.at() === null ? null : this.months()[this.at()!]));
  readonly every = computed(() => Math.ceil(this.months().length / 12));
  readonly ticks = computed(() => {
    const max = Math.max(1, ...this.months().flatMap((m) => [m.income, m.expense]));
    const raw = max / 3;
    const unit = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * unit).find((s) => s >= raw)!;
    return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
  });
  readonly top = computed(() => this.ticks().at(-1)!);
  short(n: number) {
    return n >= 1e6 ? `${this.f.number(n / 1e6)} ${this.t('млн', 'M')}` : n >= 1000 ? `${this.f.number(n / 1000)} ${this.t('тыс.', 'k')}` : this.f.number(n);
  }
}
