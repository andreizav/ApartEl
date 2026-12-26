import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { addDays, addMonths, daysBetween, isWeekend, monthStart } from '../core/dates';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Store, live } from '../core/store';
import { Booking, Unit } from '../core/types';
import { Empty, Icon, Wait } from '../ui/kit';
import { BookingDialog } from './booking-dialog';

interface Bar { b: Booking; left: number; width: number; look: string; color: string; label: string; clash: boolean }
interface Row { unit: Unit; bars: Bar[] }

@Component({
  selector: 'app-calendar',
  imports: [FormsModule, RouterLink, Icon, Empty, Wait, BookingDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #screen class="flex h-[calc(100dvh-3.5rem-3.75rem-env(safe-area-inset-bottom))] flex-col bg-page lg:h-dvh">
      <div class="flex flex-wrap items-center gap-2 px-4 py-3">
        <h1 class="mr-auto text-xl font-semibold tracking-tight">{{ f.month(start()) }}</h1>
        <div class="flex items-center">
          <button type="button" class="btn btn-quiet btn-icon" (click)="shift(-1)" [attr.aria-label]="t('Раньше', 'Earlier')"><ui-icon name="chevron-left" /></button>
          <button type="button" class="btn" (click)="goTo(store.today())">{{ t('Сегодня', 'Today') }}</button>
          <button type="button" class="btn btn-quiet btn-icon" (click)="shift(1)" [attr.aria-label]="t('Позже', 'Later')"><ui-icon name="chevron-right" /></button>
        </div>
        <input type="month" class="input hidden w-40 md:block" [ngModel]="start().slice(0, 7)" (ngModelChange)="$event && goTo($event + '-01')" [attr.aria-label]="t('Месяц', 'Month')" />
        @if (store.units().length > 8) { <input type="search" class="input w-36" [ngModel]="query()" (ngModelChange)="query.set($event)" [placeholder]="t('Объект', 'Property')" [attr.aria-label]="t('Найти объект', 'Find a property')" /> }
        <button type="button" class="btn btn-icon hidden sm:inline-flex" (click)="full()" [attr.aria-label]="t('На весь экран', 'Full screen')"><ui-icon name="maximize" /></button>
        <button type="button" class="btn btn-primary" (click)="editing.set({ preset: {} })" [disabled]="!store.units().length" [attr.aria-label]="t('Новая бронь', 'New booking')"><ui-icon name="plus" /><span class="hidden sm:inline">{{ t('Бронь', 'Booking') }}</span></button>
      </div>

      @if (!store.units().length) {
        <ui-empty icon="calendar-days" [title]="t('Сначала добавьте объекты', 'Add your properties first')" [text]="t('Календарь покажет занятость всех квартир в одном окне.', 'The calendar shows the occupancy of all apartments in one view.')"><a class="btn btn-primary" routerLink="/properties">{{ t('Добавить объекты', 'Add properties') }}</a></ui-empty>
      } @else if (!bookings.data()) { <ui-wait [error]="bookings.error()" (retry)="bookings.reload()" /> } @else {
        <div #grid class="relative min-h-0 flex-1 select-none overflow-auto border-t border-line bg-surface" [style.--w.px]="w">
          <div class="sticky top-0 z-20 flex w-max bg-surface">
            <div class="sticky left-0 z-10 w-28 shrink-0 border-b border-r border-line bg-surface sm:w-52"></div>
            @for (d of days(); track d) {
              <div class="flex h-12 w-[var(--w)] shrink-0 flex-col items-center justify-center border-b border-line text-xs" [class.bg-sunken]="weekend(d)" [class.text-soft]="d !== store.today()">
                <span class="text-[11px]">{{ f.weekday(d) }}</span>
                <span class="flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-sm font-semibold" [class]="d === store.today() ? 'bg-accent text-on-accent' : ''">{{ +d.slice(8) }}</span>
              </div>
            }
          </div>
          @for (g of rows(); track g.id) {
            @if (rows().length > 1) { <div class="sticky left-0 z-10 w-28 truncate bg-surface px-3 pb-1 pt-3 text-xs font-semibold text-soft sm:w-52">{{ g.name }}</div> }
            @for (r of g.rows; track r.unit.id) {
              <div class="flex w-max [content-visibility:auto] [contain-intrinsic-size:auto_2.75rem]">
                <a [routerLink]="['/properties', r.unit.id]" class="sticky left-0 z-10 flex h-11 w-28 shrink-0 items-center border-b border-r border-line bg-surface px-3 text-[13px] font-medium leading-tight hover:text-accent-ink sm:w-52 sm:text-sm sm:leading-tight" [title]="r.unit.name"><span class="line-clamp-2">{{ r.unit.name }}</span></a>
                <div class="relative h-11 cursor-cell border-b border-line" [style.width.px]="w * span" [style.background-image]="stripes()" [attr.data-unit]="r.unit.id" (pointerdown)="down($event, r.unit.id)" (click)="tap($event, r.unit.id)">
                  @if (sel(); as s) { @if (s.unitId === r.unit.id) { <div class="pointer-events-none absolute inset-y-1 rounded-md bg-accent/25 ring-1 ring-accent" [style.left.px]="(s.a + 0.5) * w" [style.width.px]="(s.b - s.a) * w"></div> } }
                  @for (x of r.bars; track x.b.id) {
                    <button type="button" class="absolute inset-y-1 flex cursor-pointer items-center overflow-hidden rounded-md border-l-[3px] pl-1.5 pr-1 text-left text-xs font-medium leading-tight text-ink hover:brightness-95" [class]="x.look" [style.--bar]="x.color" [class.ring-2]="x.clash" [class.ring-bad]="x.clash"
                      [style.left.px]="x.left" [style.width.px]="x.width" (pointerdown)="$event.stopPropagation()" (click)="$event.stopPropagation(); editing.set({ booking: x.b, preset: {} })" [attr.aria-label]="title(x.b)" [title]="title(x.b)"><span class="truncate">{{ x.label }}</span></button>
                  }
                </div>
              </div>
            }
          }
        </div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface px-4 py-2 text-xs text-soft">
          @for (l of legend; track l.s) { <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm" [class]="l.dot"></span>{{ f.source(l.s) }}</span> }
          <span class="hidden md:inline">{{ t('Проведите по пустым дням, чтобы добавить бронь', 'Drag over empty days to add a booking') }}</span>
        </div>
      }
    </div>
    @if (editing(); as e) { <app-booking-dialog [booking]="e.booking ?? null" [preset]="e.preset" (closed)="close()" /> }`,
})
export class Calendar {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly date = input<string>();
  readonly bookingId = input<string>(undefined, { alias: 'booking' });
  readonly span = 62;
  readonly w = matchMedia('(min-width: 640px)').matches ? 44 : 38;
  readonly weekend = isWeekend;
  readonly start = signal(this.initial());
  readonly query = signal('');
  readonly editing = signal<{ booking?: Booking; preset: { unitId?: string; startDate?: string; endDate?: string } } | null>(null);
  readonly sel = signal<{ unitId: string; a: number; b: number } | null>(null);
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly screen = viewChild.required<ElementRef<HTMLElement>>('screen');
  private dragged = false;

  readonly days = computed(() => Array.from({ length: this.span }, (_, i) => addDays(this.start(), i)));
  readonly bookings = live(() => this.api.get<Booking[]>('/bookings', { from: this.start(), to: addDays(this.start(), this.span) }), ['bookings', 'channels']);
  readonly legend = [
    { s: 'direct', dot: 'bg-direct' }, { s: 'airbnb', dot: 'bg-airbnb' }, { s: 'booking', dot: 'bg-booking' }, { s: 'other', dot: 'bg-other' }, { s: 'blocked', dot: 'bg-faint' },
  ];

  readonly stripes = computed(() => {
    const first = [...Array(7).keys()].find((i) => new Date(`${addDays(this.start(), i)}T00:00:00Z`).getUTCDay() === 6)!;
    const w = this.w;
    const week = 7 * w;
    const today = daysBetween(this.start(), this.store.today());
    const line = `repeating-linear-gradient(90deg, transparent 0 ${w - 1}px, rgb(var(--line) / .7) ${w - 1}px ${w}px)`;
    // Saturday and Sunday; when the window begins on Sunday the first strip is one day wide.
    const a = first * w;
    const shade = `repeating-linear-gradient(90deg, rgb(var(--sunken)) 0 ${Math.max(0, a + 2 * w - week)}px, transparent ${Math.max(0, a + 2 * w - week)}px ${a}px, rgb(var(--sunken)) ${a}px ${Math.min(week, a + 2 * w)}px, transparent ${Math.min(week, a + 2 * w)}px ${week}px)`;
    const now = today >= 0 && today < this.span ? `linear-gradient(90deg, transparent ${today * w}px, rgb(var(--accent) / .1) ${today * w}px ${(today + 1) * w}px, transparent ${(today + 1) * w}px),` : '';
    return `${now}${line},${shade}`;
  });

  readonly rows = computed(() => {
    const byUnit = new Map<string, Booking[]>();
    for (const b of this.bookings.data() ?? []) if (b.status !== 'cancelled') byUnit.set(b.unitId, [...(byUnit.get(b.unitId) ?? []), b]);
    const q = this.query().trim().toLowerCase();
    return this.store.groups().map((g) => ({
      id: g.id, name: g.name,
      rows: g.units.filter((u) => u.status !== 'Archived' && u.status !== 'Office' && (!q || `${u.name} ${g.name}`.toLowerCase().includes(q))).map((unit): Row => {
        const list = byUnit.get(unit.id) ?? [];
        return { unit, bars: list.map((b) => this.bar(b, list)) };
      }),
    })).filter((g) => g.rows.length);
  });

  constructor() {
    effect(() => {
      const id = this.bookingId();
      const found = id ? this.bookings.data()?.find((b) => b.id === id) : undefined;
      if (found) untracked(() => this.editing.set({ booking: found, preset: {} }));
    });
    effect(() => {
      const d = this.date();
      if (d && /^\d{4}-\d\d-\d\d$/.test(d)) untracked(() => this.start.set(addDays(d, -3)));
    });
  }

  private initial() {
    return addDays(this.store.today(), -3);
  }
  goTo(day: string) {
    this.start.set(day === this.store.today() ? this.initial() : day);
    this.grid()?.nativeElement.scrollTo({ left: 0 });
  }
  shift(n: number) {
    const s = this.start();
    this.goTo(s === monthStart(s) || n > 0 ? addMonths(s, n) : monthStart(s));
  }
  full() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void this.screen().nativeElement.requestFullscreen?.();
  }

  private bar(b: Booking, all: Booking[]): Bar {
    // From the middle of the arrival day to the middle of the departure day, so one day can hold both.
    const a = Math.max(0, (daysBetween(this.start(), b.startDate) + 0.5) * this.w);
    const z = Math.min(this.span * this.w, (daysBetween(this.start(), b.endDate) + 0.5) * this.w);
    const known = ['direct', 'airbnb', 'booking'].includes(b.source);
    const look = b.source === 'blocked' ? 'bar bar-closed text-soft' : `bar${b.status === 'pending' ? ' border border-dashed' : ''}`;
    return {
      b, left: a + 1, width: Math.max(10, z - a - 2), look, color: b.source === 'blocked' ? 'var(--faint)' : `var(--s-${known ? b.source : 'other'})`, clash: all.some((o) => o !== b && o.startDate < b.endDate && o.endDate > b.startDate),
      label: b.source === 'blocked' ? b.description || this.t('Закрыто', 'Closed') : b.guestName || this.f.source(b.source),
    };
  }
  title(b: Booking): string {
    return [b.guestName || this.f.source(b.source), this.f.range(b.startDate, b.endDate), b.price ? this.f.money(b.price, b.currency) : '', b.price > b.paid && b.source !== 'blocked' ? this.t('не оплачено', 'not paid') : ''].filter(Boolean).join(' · ');
  }

  private index(x: number, el: HTMLElement) {
    return Math.max(0, Math.min(this.span - 1, Math.floor((x - el.getBoundingClientRect().left) / this.w)));
  }
  /** With a mouse a stay is drawn; on a touch screen dragging scrolls, and a tap adds one night. */
  down(e: PointerEvent, unitId: string) {
    this.dragged = false;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const from = this.index(e.clientX, el);
    const move = (m: PointerEvent) => {
      const at = this.index(m.clientX, el);
      if (at === from && !this.sel()) return;
      this.dragged = true;
      this.sel.set({ unitId, a: Math.min(from, at), b: Math.max(from, at, Math.min(from, at) + 1) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const s = this.sel();
      if (s) this.editing.set({ preset: { unitId, startDate: addDays(this.start(), s.a), endDate: addDays(this.start(), s.b) } });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
  tap(e: MouseEvent, unitId: string) {
    if (this.dragged) return;
    const at = this.index(e.clientX, e.currentTarget as HTMLElement);
    const startDate = addDays(this.start(), at);
    this.editing.set({ preset: { unitId, startDate, endDate: addDays(startDate, 1) } });
  }
  close() {
    this.editing.set(null);
    this.sel.set(null);
    if (this.bookingId()) void this.router.navigate(['/calendar'], { replaceUrl: true });
  }
}
