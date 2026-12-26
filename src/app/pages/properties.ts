import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { busy } from '../core/actions';
import { Api } from '../core/api';
import { addDays } from '../core/dates';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Booking, Channels, Group, Unit } from '../core/types';
import { Dialog, Empty, Icon, Page } from '../ui/kit';
import { AddProperties } from './add-properties';

@Component({
  selector: 'app-properties',
  imports: [FormsModule, RouterLink, Page, Icon, Empty, Dialog, AddProperties],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Объекты', 'Properties')">
      <ng-container tools>
        @if (store.units().length > 6) { <input type="search" class="input w-52" [ngModel]="query()" (ngModelChange)="query.set($event)" [placeholder]="t('Название или адрес', 'Name or address')" [attr.aria-label]="t('Найти объект', 'Find a property')" /> }
        @if (archived()) { <button type="button" class="btn" [attr.aria-pressed]="showArchived()" (click)="showArchived.set(!showArchived())">{{ showArchived() ? t('Скрыть архив', 'Hide archive') : t('Архив', 'Archive') }}</button> }
        <button type="button" class="btn btn-primary" (click)="adding.set(true)"><ui-icon name="plus" />{{ t('Добавить', 'Add') }}</button>
      </ng-container>
      @for (g of groups(); track g.id) {
        <section class="mb-7">
          <h2 class="mb-2 flex items-center gap-1 text-base font-semibold">{{ g.name }} <span class="ml-1 text-sm font-medium text-faint">{{ g.units.length }}</span>
            <button type="button" class="btn btn-quiet btn-sm btn-icon" (click)="renaming.set({ id: g.id, name: g.name })" [attr.aria-label]="t('Переименовать', 'Rename') + ': ' + g.name"><ui-icon name="pencil" [size]="15" /></button></h2>
          <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            @for (u of g.units; track u.id) {
              <a class="card flex gap-3 overflow-hidden p-3 transition-colors hover:border-faint" [routerLink]="['/properties', u.id]" [class.opacity-60]="u.status === 'Archived'">
                @if (u.photos[0]; as p) { <img [src]="p.url" alt="" loading="lazy" class="h-20 w-20 shrink-0 rounded-lg bg-sunken object-cover" /> }
                @else { <span class="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-sunken text-faint"><ui-icon name="building-2" [size]="24" /></span> }
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate font-semibold">{{ u.name }}</span>
                  <span class="truncate text-[13px] text-soft">{{ u.officialAddress || t('Адрес не указан', 'No address') }}</span>
                  <span class="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
                    @if (u.status !== 'Active') { <span class="chip chip-warn">{{ u.status === 'Archived' ? t('В архиве', 'Archived') : u.status === 'Office' ? t('Не сдаётся', 'Not for rent') : t('Ремонт', 'Repairs') }}</span> }
                    @else if (state(u.id); as s) { <span class="chip" [class]="s.free ? 'chip-good' : 'chip-accent'">{{ s.text }}</span> }
                    @for (c of feeds(u.id); track c) { <span class="chip">{{ f.source(c) }}</span> }
                    <span class="ml-auto text-sm font-medium tabular-nums">{{ u.basePrice ? f.money(u.basePrice) : '' }}</span>
                  </span>
                </span>
              </a>
            }
          </div>
        </section>
      } @empty {
        @if (query()) { <ui-empty icon="search" [title]="t('Ничего не нашлось', 'Nothing found')" /> }
        @else {
          <ui-empty icon="building-2" [title]="t('Добавьте первую квартиру', 'Add your first apartment')" [text]="t('Можно по одной, сразу списком или из файла, где вы вели учёт раньше.', 'One by one, as a list, or from the file you kept records in.')">
            <button type="button" class="btn btn-primary" (click)="adding.set(true)">{{ t('Добавить', 'Add') }}</button><a class="btn" routerLink="/imports">{{ t('Загрузить файл', 'Load a file') }}</a></ui-empty>
        }
      }
    </ui-page>
    @if (adding()) { <app-add-properties (closed)="closeAdd($event)" /> }
    @if (renaming(); as r) {
      <ui-dialog size="sm" [title]="t('Название здания или группы', 'Building or group name')" (closed)="renaming.set(null)">
        <form id="rename" (ngSubmit)="rename(r.id, name.value)"><input #name class="input" [value]="r.name" maxlength="160" required [attr.aria-label]="t('Название', 'Name')" /></form>
        <ng-container foot><button type="submit" form="rename" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button></ng-container>
      </ui-dialog>
    }`,
})
export class Properties {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly router = inject(Router);
  readonly add = input<string>();
  readonly work = busy();
  readonly query = signal('');
  readonly adding = signal(false);
  readonly showArchived = signal(false);
  readonly renaming = signal<{ id: string; name: string } | null>(null);
  readonly bookings = live(() => this.api.get<Booking[]>('/bookings', { from: this.store.today(), to: addDays(this.store.today(), 60) }), ['bookings', 'channels']);
  readonly channels = live(() => this.api.get<Channels>('/channels'), ['channels']);
  readonly archived = computed(() => this.store.units().some((u) => u.status === 'Archived'));

  readonly groups = computed<Group[]>(() => {
    const q = this.query().trim().toLowerCase();
    const fits = (u: Unit, g: Group) => (this.showArchived() || u.status !== 'Archived') && (!q || `${u.name} ${g.name} ${u.officialAddress ?? ''}`.toLowerCase().includes(q));
    return this.store.groups().map((g) => ({ ...g, units: g.units.filter((u) => fits(u, g)) })).filter((g) => g.units.length);
  });
  private readonly states = computed(() => {
    const day = this.store.today();
    const map = new Map<string, { free: boolean; text: string }>();
    if (!this.bookings.data()) return map;
    for (const u of this.store.units()) {
      const list = this.bookings.data()!.filter((b) => b.unitId === u.id && b.status !== 'cancelled').sort((a, b) => a.startDate.localeCompare(b.startDate));
      const now = list.find((b) => b.startDate <= day && b.endDate > day);
      const next = list.find((b) => b.startDate > day);
      map.set(u.id, now ? { free: false, text: `${this.t('Занято до', 'Taken until')} ${this.f.day(now.endDate)}` } : { free: true, text: next ? `${this.t('Свободно до', 'Free until')} ${this.f.day(next.startDate)}` : this.t('Свободно', 'Free') });
    }
    return map;
  });

  constructor() {
    effect(() => { if (this.add()) untracked(() => this.adding.set(true)); });
  }
  state(id: string) { return this.states().get(id); }
  feeds(id: string) { return [...new Set(this.channels.data()?.units.find((u) => u.unitId === id)?.feeds.map((x) => x.channel) ?? [])]; }
  closeAdd(id: string | null) {
    this.adding.set(false);
    if (id) void this.router.navigate(['/properties', id]);
    else if (this.add()) void this.router.navigate(['/properties'], { replaceUrl: true });
  }
  async rename(id: string, name: string) {
    if (!name.trim()) return;
    if (await this.work.run(() => this.api.patch(`/units/groups/${id}`, { name }))) {
      this.hub.touch('units');
      this.renaming.set(null);
    }
  }
}
