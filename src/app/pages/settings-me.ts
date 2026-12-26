import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { busy } from '../core/actions';
import { Api } from '../core/api';
import { Lang, Prefs } from '../core/prefs';
import { Store } from '../core/store';
import { Icon } from '../ui/kit';

@Component({
  selector: 'app-settings-me',
  imports: [FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex max-w-xl flex-col gap-8' },
  template: `
    <section class="grid gap-4">
      <form class="flex items-end gap-2" (ngSubmit)="rename()"><label class="field flex-1"><span>{{ t('Имя', 'Name') }}</span><input class="input" name="name" [(ngModel)]="name" maxlength="160" autocomplete="name" /></label>@if (name.trim() && name !== store.me().name) { <button class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button> }</form>
      <p class="text-sm text-soft">{{ store.me().email }} · {{ access() }}</p>
      <div class="flex flex-wrap gap-6">
        <div class="field"><span>{{ t('Язык', 'Language') }}</span><div class="segment" role="group"><button type="button" [attr.aria-pressed]="prefs.lang() === 'ru'" (click)="language('ru')">Русский</button><button type="button" [attr.aria-pressed]="prefs.lang() === 'en'" (click)="language('en')">English</button></div></div>
        <div class="field"><span>{{ t('Оформление', 'Theme') }}</span><div class="segment" role="group">@for (x of themes; track x.id) { <button type="button" [attr.aria-pressed]="prefs.theme() === x.id" (click)="prefs.theme.set(x.id)">{{ t(x.ru, x.en) }}</button> }</div></div>
      </div>
    </section>
    <form class="grid gap-4" (ngSubmit)="password()">
      <h2 class="h-section">{{ t('Сменить пароль', 'Change password') }}</h2>
      <input type="text" name="user" autocomplete="username" class="hidden" [value]="store.me().email" />
      <label class="field"><span>{{ t('Текущий пароль', 'Current password') }}</span><input class="input" type="password" name="old" [(ngModel)]="pass.old" autocomplete="current-password" required /></label>
      <label class="field"><span>{{ t('Новый пароль', 'New password') }}</span><input class="input" type="password" name="new" [(ngModel)]="pass.next" autocomplete="new-password" minlength="8" required /><span class="hint">{{ t('Не короче 8 знаков. Другие устройства придётся войти заново.', 'At least 8 characters. Other devices will have to sign in again.') }}</span></label>
      <button class="btn justify-self-start" [disabled]="work.on() || !pass.old || pass.next.length < 8">{{ t('Сменить пароль', 'Change password') }}</button>
    </form>
    <button type="button" class="btn self-start" (click)="out()"><ui-icon name="log-out" />{{ t('Выйти', 'Sign out') }}</button>`,
})
export class SettingsMe {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly work = busy();
  readonly themes = [{ id: 'auto', ru: 'Как в системе', en: 'System' }, { id: 'light', ru: 'Светлое', en: 'Light' }, { id: 'dark', ru: 'Тёмное', en: 'Dark' }] as const;
  name = this.store.me().name;
  pass = { old: '', next: '' };
  access() { return { owner: this.t('Владелец', 'Owner'), manager: this.t('Управляющий', 'Manager'), staff: this.t('Сотрудник', 'Team member') }[this.store.me().access]; }
  async rename() { if (await this.work.run(() => this.api.patch('/me', { name: this.name }), this.t('Сохранено', 'Saved'))) await this.store.load(); }
  language(language: Lang) {
    this.prefs.lang.set(language);
    void this.work.run(() => this.api.patch('/me', { language }));
  }
  async password() {
    const r = await this.work.run(() => this.api.patch<{ token: string }>('/auth/password', { currentPassword: this.pass.old, newPassword: this.pass.next }), this.t('Пароль изменён', 'Password changed'));
    if (!r) return;
    this.api.setToken(r.token);
    this.pass = { old: '', next: '' };
  }
  out() {
    this.store.signOut();
    void this.router.navigateByUrl('/login');
  }
}
