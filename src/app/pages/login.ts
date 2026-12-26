import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api } from '../core/api';
import { busy } from '../core/actions';
import { Prefs } from '../core/prefs';
import { Icon } from '../ui/kit';

@Component({
  selector: 'app-login',
  imports: [FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <div class="mb-6 flex items-center justify-between">
        <img src="/icon-192.png" alt="" class="h-12 w-12 rounded-xl" />
        <button type="button" class="btn btn-quiet btn-sm" (click)="prefs.lang.set(prefs.lang() === 'en' ? 'ru' : 'en')"><ui-icon name="languages" [size]="16" />{{ prefs.lang() === 'en' ? 'Русский' : 'English' }}</button>
      </div>
      <h1 class="text-2xl font-semibold tracking-tight">{{ creating() ? t('Новая организация', 'New workspace') : t('Вход в ApartEl', 'Sign in to ApartEl') }}</h1>
      <form class="mt-5 flex flex-col gap-4" (ngSubmit)="submit()">
        @if (creating()) {
          <label class="field"><span>{{ t('Название организации', 'Workspace name') }}</span><input class="input" name="org" [(ngModel)]="form.orgName" required maxlength="160" autocomplete="organization" /></label>
          <label class="field"><span>{{ t('Ваше имя', 'Your name') }}</span><input class="input" name="name" [(ngModel)]="form.name" maxlength="160" autocomplete="name" /></label>
        }
        <label class="field"><span>{{ t('Почта', 'Email') }}</span><input class="input" type="email" name="email" [(ngModel)]="form.email" required autocomplete="username" inputmode="email" /></label>
        <label class="field"><span>{{ t('Пароль', 'Password') }}</span>
          <span class="relative block">
            <input class="input pr-11" [type]="shown() ? 'text' : 'password'" name="password" [(ngModel)]="form.password" required [minlength]="creating() ? 8 : 1" [autocomplete]="creating() ? 'new-password' : 'current-password'" />
            <button type="button" class="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center text-faint hover:text-ink" (click)="shown.set(!shown())" [attr.aria-label]="t('Показать пароль', 'Show password')"><ui-icon [name]="shown() ? 'eye-off' : 'eye'" /></button>
          </span>
          @if (creating()) { <span class="hint">{{ t('Не короче 8 знаков', 'At least 8 characters') }}</span> }
        </label>
        <button class="btn btn-primary mt-1" [disabled]="work.on()">{{ creating() ? t('Создать', 'Create') : t('Войти', 'Sign in') }}</button>
      </form>
      @if (open() || creating()) {
        <button type="button" class="link mt-5 self-start text-sm" (click)="creating.set(!creating())">{{ creating() ? t('Уже есть аккаунт', 'I already have an account') : t('Создать новую организацию', 'Create a new workspace') }}</button>
      }
    </main>`,
})
export class Login {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly work = busy();
  readonly creating = signal(false);
  readonly open = signal(false);
  readonly shown = signal(false);
  form = { orgName: '', name: '', email: '', password: '' };

  constructor() {
    this.api.get<{ registration: boolean }>('/auth/config').then((c) => this.open.set(c.registration), () => undefined);
  }

  async submit() {
    const { orgName, name, email, password } = this.form;
    if (!email || !password || (this.creating() && !orgName)) return;
    const res = await this.work.run(() => this.creating()
      ? this.api.post<{ token: string }>('/auth/register', { orgName, name, email, password, language: this.prefs.lang() })
      : this.api.post<{ token: string }>('/auth/login', { email, password }));
    if (!res) return;
    this.api.setToken(res.token);
    void this.router.navigateByUrl('/');
  }
}
