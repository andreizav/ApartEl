import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { busy } from '../core/actions';
import { Api } from '../core/api';
import { Prefs } from '../core/prefs';
import { Store } from '../core/store';
import { Workspace } from '../core/types';
import { Dialog, Icon } from '../ui/kit';

@Component({
  selector: 'app-settings-work',
  imports: [FormsModule, Icon, Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex max-w-2xl flex-col gap-8' },
  template: `
    <form class="grid grid-cols-2 gap-4" (ngSubmit)="save()">
      <label class="field col-span-2"><span>{{ t('Название', 'Name') }}</span><input class="input" name="name" [ngModel]="d().name" (ngModelChange)="set({ name: $event })" required maxlength="160" /></label>
      <label class="field"><span>{{ t('Основная валюта', 'Main currency') }}</span><input class="input uppercase" name="currency" list="cur" [ngModel]="d().defaultCurrency" (ngModelChange)="set({ defaultCurrency: $event.toUpperCase() })" required minlength="3" maxlength="3" /><datalist id="cur">@for (c of currencies; track c) { <option [value]="c"></option> }</datalist></label>
      <label class="field"><span>{{ t('Часовой пояс', 'Time zone') }}</span><input class="input" name="zone" list="zones" [ngModel]="d().timezone" (ngModelChange)="set({ timezone: $event })" required /><datalist id="zones">@for (z of zones; track z) { <option [value]="z"></option> }</datalist></label>
      <label class="field"><span>{{ t('Заезд с', 'Check-in from') }}</span><input class="input" type="time" name="in" [ngModel]="d().checkInTime" (ngModelChange)="set({ checkInTime: $event })" required /></label>
      <label class="field"><span>{{ t('Выезд до', 'Check-out until') }}</span><input class="input" type="time" name="out" [ngModel]="d().checkOutTime" (ngModelChange)="set({ checkOutTime: $event })" required /></label>
      <label class="field col-span-2"><span>{{ t('Что знать об аренде у вас', 'What to know about staying with you') }}</span><textarea class="input" name="info" [ngModel]="d().houseInfo" (ngModelChange)="set({ houseInfo: $event })" maxlength="8000" [placeholder]="t('Парковка, трансфер, ранний заезд, доплаты, отмена', 'Parking, transfer, early check-in, extra fees, cancellation')"></textarea><span class="hint">{{ t('ИИ отвечает гостям по этим сведениям и по карточке объекта', 'The AI answers guests using this and the property card') }}</span></label>
      <div class="col-span-2 flex flex-col">
        <label class="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" name="clean" [ngModel]="d().autoCleaning" (ngModelChange)="set({ autoCleaning: $event })" />{{ t('Создавать уборку после каждого выезда', 'Create a cleaning after every check-out') }}</label>
        @if (d().autoCleaning) { <label class="field mb-3 pl-8"><span>{{ t('Что проверить при уборке, по пункту в строке', 'Cleaning checklist, one item per line') }}</span><textarea class="input" name="checklist" [ngModel]="d().cleaningChecklist" (ngModelChange)="set({ cleaningChecklist: $event })" maxlength="4000" [placeholder]="t('Сменить бельё\nВынести мусор\nПроверить посуду', 'Change the linen\nTake out the rubbish\nCheck the dishes')"></textarea></label> }
        <label class="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" name="income" [ngModel]="d().autoIncome" (ngModelChange)="set({ autoIncome: $event })" />{{ t('Записывать доход и комиссию из броней', 'Record income and commission from bookings') }}</label>
      </div>
      <label class="field col-span-2"><span>{{ t('Язык сообщений команде и уведомлений', 'Language of team messages and notifications') }}</span><select class="input" name="locale" [ngModel]="d().locale" (ngModelChange)="set({ locale: $event })"><option value="ru">Русский</option><option value="en">English</option></select></label>
      <div class="col-span-2"><button class="btn btn-primary" [disabled]="work.on() || !dirty()">{{ t('Сохранить', 'Save') }}</button></div>
    </form>
    <section><h2 class="h-section">{{ t('Ваши данные', 'Your data') }}</h2>
      <p class="mt-1 text-sm text-soft">{{ t('Всё одной таблицей Excel: объекты, брони, гости, операции, инвентарь.', 'Everything in one Excel file: properties, bookings, guests, transactions, supplies.') }}</p>
      <div class="mt-3 flex flex-wrap gap-2"><button type="button" class="btn" [disabled]="work.on()" (click)="download()"><ui-icon name="download" />{{ t('Скачать', 'Download') }}</button><button type="button" class="btn btn-danger" (click)="erasing.set(true)">{{ t('Удалить данные', 'Delete data') }}</button></div></section>
    @if (erasing()) {
      <ui-dialog size="sm" [title]="t('Удалить данные', 'Delete data')" (closed)="erasing.set(false)">
        <form id="erase" class="grid gap-4" (ngSubmit)="erase()">
          <p class="text-sm">{{ t('Объекты, брони, гости, переписка и финансы исчезнут без возможности вернуть. Сначала скачайте копию.', 'Properties, bookings, guests, messages and finances will be gone for good. Download a copy first.') }}</p>
          <label class="flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" name="account" [(ngModel)]="account" class="mt-0.5" />{{ t('Удалить и саму организацию вместе с командой', 'Also delete the workspace itself and the team') }}</label>
          <label class="field"><span>{{ t('Ваш пароль', 'Your password') }}</span><input class="input" type="password" name="password" [(ngModel)]="password" autocomplete="current-password" required /></label>
        </form>
        <ng-container foot><button type="button" class="btn" (click)="erasing.set(false)">{{ t('Отмена', 'Cancel') }}</button><button type="submit" form="erase" class="btn btn-danger" [disabled]="work.on()">{{ t('Удалить навсегда', 'Delete forever') }}</button></ng-container>
      </ui-dialog>
    }`,
})
export class SettingsWork {
  readonly t = inject(Prefs).t;
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly work = busy();
  readonly erasing = signal(false);
  readonly currencies = ['UAH', 'USD', 'EUR', 'PLN', 'ILS', 'GBP', 'TRY', 'GEL', 'RUB', 'KZT'];
  readonly zones = Intl.supportedValuesOf('timeZone');
  private readonly edits = signal<Partial<Workspace>>({});
  readonly d = computed(() => ({ ...this.store.ws(), ...this.edits() }));
  readonly dirty = computed(() => Object.keys(this.edits()).length > 0);
  account = false;
  password = '';
  set(p: Partial<Workspace>) { this.edits.update((e) => ({ ...e, ...p })); }
  async save() {
    if (!(await this.work.run(() => this.api.patch('/workspace', this.edits()), this.t('Сохранено', 'Saved')))) return;
    await this.store.load();
    this.edits.set({});
  }
  download() { void this.work.run(() => this.api.download('/workspace/export', 'apartel.xlsx')); }
  async erase() {
    if (!(await this.work.run(() => this.api.post('/workspace/erase', { password: this.password, account: this.account }), this.t('Данные удалены', 'The data is deleted')))) return;
    this.erasing.set(false);
    this.password = '';
    if (!this.account) return void this.store.load();
    this.store.signOut();
    void this.router.navigateByUrl('/login');
  }
}
