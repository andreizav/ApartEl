import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Prefs } from '../core/prefs';
import { Live, Store } from '../core/store';
import { Unit } from '../core/types';
import { Dialog, Icon } from '../ui/kit';

interface Listing { channel: string; url: string; name: string; image: string; description: string; read: boolean }

/** One property, or a whole building at once: names in a list, everything common typed one time. */
@Component({
  selector: 'app-add-properties',
  imports: [FormsModule, RouterLink, Dialog, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog [title]="t('Новые объекты', 'New properties')" (closed)="closed.emit(null)">
      <div class="segment mb-4" role="group">
        <button type="button" [attr.aria-pressed]="!many()" (click)="many.set(false)">{{ t('Один', 'One') }}</button>
        <button type="button" [attr.aria-pressed]="many()" (click)="many.set(true)">{{ t('Сразу несколько', 'Several at once') }}</button>
      </div>
      <form id="add" class="grid grid-cols-2 gap-4" (ngSubmit)="save()">
        @if (!many()) {
          <div class="field col-span-2"><span>{{ t('Ссылка на объявление, если есть', 'Listing link, if you have one') }}</span>
            <span class="flex gap-2"><input class="input" type="url" name="link" [(ngModel)]="link" placeholder="https://www.airbnb.com/rooms/…" [attr.aria-label]="t('Ссылка на объявление', 'Listing link')" /><button type="button" class="btn" [disabled]="!link || work.on()" (click)="read()">{{ t('Заполнить', 'Fill in') }}</button></span>
            <span class="hint">Airbnb, Booking.com, Vrbo</span></div>
          @if (listing(); as l) {
            <div class="notice col-span-2" [class.notice-good]="l.read">
              @if (l.image) { <img [src]="l.image" alt="" class="h-16 w-20 shrink-0 rounded-md object-cover" /> } @else { <ui-icon name="info" /> }
              <span>{{ l.read ? t('Название и фото взяты из объявления. Проверьте и дополните.', 'Name and photo were taken from the listing. Check and complete them.') : t('Площадка не отдала данные объявления. Ссылка сохранится, остальное впишите сами.', 'The channel did not share the listing details. The link is kept, type the rest yourself.') }}</span></div>
          }
          <label class="field col-span-2"><span>{{ t('Название', 'Name') }}</span><input class="input" name="name" [(ngModel)]="d.name" required maxlength="160" [placeholder]="t('Например: Студия на Ришельевской, 12', 'For example: Studio on Main Street 12')" /></label>
        } @else {
          <label class="field col-span-2"><span>{{ t('Названия, по одному в строке', 'Names, one per line') }}</span><textarea class="input" name="names" [ngModel]="names()" (ngModelChange)="names.set($event)" rows="6" [placeholder]="t('Квартира 11\\nКвартира 12\\nСтудия 14', 'Apartment 11\\nApartment 12\\nStudio 14')"></textarea>
            <span class="hint">{{ list().length ? t('Будет добавлено: ', 'Will be added: ') + list().length : t('Можно вставить столбец из таблицы', 'You can paste a column from a spreadsheet') }}</span></label>
          <fieldset class="col-span-2 flex flex-wrap items-end gap-2">
            <label class="field w-36"><span>{{ t('Или по номерам', 'Or by numbers') }}</span><input class="input" name="prefix" [(ngModel)]="series.prefix" maxlength="60" /></label>
            <label class="field w-20"><span>{{ t('с', 'from') }}</span><input class="input" type="number" name="from" [(ngModel)]="series.from" min="0" /></label>
            <label class="field w-20"><span>{{ t('по', 'to') }}</span><input class="input" type="number" name="to" [(ngModel)]="series.to" min="0" /></label>
            <button type="button" class="btn" (click)="fill()">{{ t('Вписать', 'Fill in') }}</button>
          </fieldset>
        }
        <label class="field col-span-2"><span>{{ t('Здание или группа', 'Building or group') }}</span><input class="input" name="group" list="groups" [(ngModel)]="d.groupName" maxlength="160" [placeholder]="t('Например: ЖК Парковый', 'For example: Park House')" /><datalist id="groups">@for (g of store.groups(); track g.id) { <option [value]="g.name"></option> }</datalist></label>
        <label class="field col-span-2"><span>{{ t('Адрес', 'Address') }}</span><input class="input" name="address" [(ngModel)]="d.officialAddress" maxlength="300" autocomplete="off" /></label>
        <label class="field"><span>{{ t('Цена за ночь', 'Price per night') }}, {{ store.ws().defaultCurrency }}</span><input class="input" type="number" name="price" min="0" step="0.01" inputmode="decimal" [(ngModel)]="d.basePrice" /></label>
        <label class="field"><span>{{ t('Гостей', 'Guests') }}</span><input class="input" type="number" name="guests" min="0" max="100" inputmode="numeric" [(ngModel)]="d.maxGuests" /></label>
        <label class="field col-span-2"><span>{{ t('Кто убирает', 'Cleaner') }}</span><select class="input" name="cleaner" [(ngModel)]="d.assignedCleanerId"><option [ngValue]="null">{{ t('Не назначен', 'Nobody') }}</option>@for (m of store.team(); track m.id) { <option [ngValue]="m.id">{{ m.name }}</option> }</select></label>
      </form>
      <p class="mt-4 text-sm text-soft">{{ t('Уже есть таблица или документ?', 'Already have a spreadsheet or a document?') }} <a class="link" routerLink="/imports">{{ t('Загрузите файл', 'Load the file') }}</a>{{ t(', данные разложатся сами.', ', the data will be sorted for you.') }}</p>
      <ng-container foot>
        <button type="button" class="btn" (click)="closed.emit(null)">{{ t('Отмена', 'Cancel') }}</button>
        <button type="submit" form="add" class="btn btn-primary" [disabled]="work.on()">{{ t('Добавить', 'Add') }}</button>
      </ng-container>
    </ui-dialog>`,
})
export class AddProperties {
  readonly t = inject(Prefs).t;
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly notes = inject(Notes);
  private readonly hub = inject(Live);
  /** Id of the new property, when one was added. */
  readonly closed = output<string | null>();
  readonly work = busy();
  readonly many = signal(false);
  readonly names = signal('');
  readonly listing = signal<Listing | null>(null);
  readonly list = computed(() => [...new Set(this.names().split(/[\n\t]/).map((n) => n.trim()).filter(Boolean))]);
  link = '';
  series = { prefix: this.t('Квартира', 'Apartment'), from: 1, to: 10 };
  d = { name: '', groupName: '', officialAddress: '', basePrice: null as number | null, maxGuests: null as number | null, assignedCleanerId: null as string | null };

  async read() {
    const l = await this.work.run(() => this.api.post<Listing>('/channels/listing', { url: this.link.trim() }));
    if (!l) return;
    this.listing.set(l);
    if (l.name && !this.d.name) this.d.name = l.name.slice(0, 160);
  }
  fill() {
    const { prefix, from, to } = this.series;
    if (to < from || to - from > 499) return this.notes.show(this.t('За один раз можно добавить до 500 объектов', 'Up to 500 properties at a time'), 'bad');
    const next = Array.from({ length: to - from + 1 }, (_, i) => `${prefix} ${from + i}`.trim());
    this.names.set([...this.list(), ...next].join('\n'));
  }
  async save() {
    const common = {
      groupName: this.d.groupName || undefined, officialAddress: this.d.officialAddress || undefined, basePrice: this.d.basePrice ?? undefined, maxGuests: this.d.maxGuests ?? undefined, assignedCleanerId: this.d.assignedCleanerId,
    };
    if (this.many()) {
      if (!this.list().length) return this.notes.show(this.t('Впишите названия', 'Type the names'), 'bad');
      if (!(await this.work.run(() => this.api.post('/units/many', { names: this.list(), common }), this.t('Объекты добавлены', 'Properties added')))) return;
      this.hub.touch('units');
      return this.closed.emit(null);
    }
    if (!this.d.name.trim()) return this.notes.show(this.t('Впишите название', 'Type a name'), 'bad');
    const l = this.listing();
    const unit = await this.work.run(() => this.api.post<Unit>('/units', {
      ...common, name: this.d.name, ...(l?.channel === 'airbnb' ? { airbnbUrl: l.url } : l?.channel === 'booking' ? { bookingUrl: l.url } : {}), ...(l?.image ? { photos: [l.image] } : {}), ...(l?.description ? { description: l.description.slice(0, 6000) } : {}),
    }), this.t('Объект добавлен', 'Property added'));
    if (!unit) return;
    await this.store.load();
    this.closed.emit(unit.id);
  }
}
