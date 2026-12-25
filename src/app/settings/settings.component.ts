import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { CurrencyCode, PortfolioService } from '../shared/portfolio.service';
import { ThemeService } from '../shared/theme.service';
import { ToastService } from '../shared/toast.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
})
export class SettingsComponent {
  private readonly api = inject(ApiService);
  private readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  readonly i18n = inject(I18nService);
  readonly theme = inject(ThemeService);

  readonly orgName = signal(this.portfolio.tenant().name || '');
  readonly defaultCurrency = signal<CurrencyCode>(
    this.portfolio.appSettings().defaultCurrency ||
      this.portfolio.tenant().defaultCurrency ||
      'USD',
  );
  readonly tgBotToken = signal(this.portfolio.appSettings().tgBotToken || '');
  readonly tgAdminGroupId = signal(
    this.portfolio.appSettings().tgAdminGroupId || '',
  );
  readonly autoDraft = signal(this.portfolio.appSettings().autoDraft ?? false);

  readonly currentPassword = signal('');
  readonly newPassword = signal('');

  readonly isSaving = signal(false);
  readonly isTestingTg = signal(false);
  readonly isSyncingTg = signal(false);
  readonly isChangingPassword = signal(false);

  saveGeneral(): void {
    this.isSaving.set(true);
    this.api
      .updateSettings({
        name: this.orgName().trim() || undefined,
        defaultCurrency: this.defaultCurrency(),
        tgBotToken: this.tgBotToken().trim(),
        tgAdminGroupId: this.tgAdminGroupId().trim(),
        autoDraft: this.autoDraft(),
      })
      .subscribe((res) => {
        this.isSaving.set(false);
        if (res.success) this.toast.success(this.i18n.t('saved'));
        else this.toast.error(res.error || 'Error');
      });
  }

  testTelegram(): void {
    const token = this.tgBotToken().trim();
    const chatId = this.tgAdminGroupId().trim();
    if (!token || !chatId) {
      this.toast.error(
        this.i18n.lang() === 'ru'
          ? 'Укажите токен бота и ID чата'
          : 'Enter Bot Token and Chat ID',
      );
      return;
    }
    this.isTestingTg.set(true);
    this.api.testTelegram(token, chatId).subscribe((res) => {
      this.isTestingTg.set(false);
      if (res.success) {
        this.toast.success(
          this.i18n.lang() === 'ru'
            ? 'Тестовое сообщение отправлено в Telegram'
            : 'Test message sent to Telegram',
        );
      } else {
        this.toast.error(res.error || 'Telegram error');
      }
    });
  }

  syncTelegramNow(): void {
    this.isSyncingTg.set(true);
    this.api.syncTelegram().subscribe((res) => {
      this.isSyncingTg.set(false);
      if (res.success) {
        const count = res.data?.count ?? 0;
        this.toast.success(
          this.i18n.lang() === 'ru'
            ? `Синхронизировано сообщений: ${count}`
            : `Synced messages: ${count}`,
        );
      } else {
        this.toast.error(res.error || 'Sync failed');
      }
    });
  }

  updatePassword(): void {
    if (!this.currentPassword() || this.newPassword().length < 8) {
      this.toast.error(
        this.i18n.lang() === 'ru'
          ? 'Новый пароль должен быть не короче 8 символов'
          : 'New password must be at least 8 characters',
      );
      return;
    }
    this.isChangingPassword.set(true);
    this.api
      .changePassword(this.currentPassword(), this.newPassword())
      .subscribe((res) => {
        this.isChangingPassword.set(false);
        if (res.success) {
          this.currentPassword.set('');
          this.newPassword.set('');
          this.toast.success(
            this.i18n.lang() === 'ru' ? 'Пароль обновлён' : 'Password updated',
          );
        } else {
          this.toast.error(res.error || 'Failed to update password');
        }
      });
  }

  clearWorkspace(): void {
    if (!confirm(this.i18n.t('confirmClear'))) return;
    this.api.clearWorkspace().subscribe((res) => {
      if (res.success) {
        this.toast.success(
          this.i18n.lang() === 'ru' ? 'Данные очищены' : 'Workspace cleared',
        );
        this.router.navigate(['/dashboard']);
      } else {
        this.toast.error(res.error || 'Failed to clear workspace');
      }
    });
  }
}
