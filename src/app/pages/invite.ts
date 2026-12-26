import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api';
import { busy } from '../core/actions';
import { Prefs } from '../core/prefs';
import { Store } from '../core/store';
import { Icon, Wait } from '../ui/kit';

@Component({
  selector: 'app-invite',
  imports: [FormsModule, RouterLink, Icon, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      @if (info(); as i) {
        <h1 class="text-2xl font-semibold tracking-tight">{{ i.workspace }}</h1>
        <p class="mt-1 text-soft">{{ i.name }}, {{ t('придумайте пароль для входа.', 'choose a password to sign in.') }}</p>
        <form class="mt-5 flex flex-col gap-4" (ngSubmit)="submit()">
          <label class="field"><span>{{ t('Почта', 'Email') }}</span><input class="input" type="email" name="email" [(ngModel)]="email" required autocomplete="username" /></label>
          <label class="field"><span>{{ t('Пароль', 'Password') }}</span><input class="input" type="password" name="password" [(ngModel)]="password" required minlength="8" autocomplete="new-password" /><span class="hint">{{ t('Не короче 8 знаков', 'At least 8 characters') }}</span></label>
          <button class="btn btn-primary" [disabled]="work.on()">{{ t('Войти', 'Sign in') }}</button>
        </form>
      } @else if (expired()) {
        <ui-icon name="circle-alert" [size]="28" class="text-warn" />
        <h1 class="mt-3 text-2xl font-semibold tracking-tight">{{ t('Ссылка больше не действует', 'This link no longer works') }}</h1>
        <p class="mt-1 text-soft">{{ t('Попросите новую у того, кто вас пригласил. Если пароль уже придуман, просто войдите.', 'Ask the person who invited you for a new one. If you already have a password, just sign in.') }}</p>
        <a class="btn btn-primary mt-5 self-start" routerLink="/login">{{ t('Войти', 'Sign in') }}</a>
      } @else { <ui-wait [error]="error()" (retry)="load()" /> }
    </main>`,
})
export class Invite {
  readonly t = inject(Prefs).t;
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly token = input.required<string>();
  readonly work = busy();
  readonly info = signal<{ name: string; email: string; workspace: string } | null>(null);
  readonly error = signal<string | null>(null);
  readonly expired = signal(false);
  email = '';
  password = '';

  constructor() { queueMicrotask(() => this.load()); }

  load() {
    this.error.set(null);
    this.api.get<{ name: string; email: string; workspace: string }>(`/auth/invite/${this.token()}`).then(
      (i) => { this.email = i.email; this.info.set(i); }, (e: ApiError) => (e.status && e.status < 500 ? this.expired.set(true) : this.error.set(e.message)));
  }
  async submit() {
    const res = await this.work.run(() => this.api.post<{ token: string }>(`/auth/invite/${this.token()}`, { email: this.email, password: this.password }));
    if (!res) return;
    this.store.signOut();
    this.api.setToken(res.token);
    void this.router.navigateByUrl('/');
  }
}
