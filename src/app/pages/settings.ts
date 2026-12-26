import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { Prefs } from '../core/prefs';
import { Store } from '../core/store';
import { Page } from '../ui/kit';
import { SettingsAi } from './settings-ai';
import { SettingsChats } from './settings-chats';
import { SettingsMe } from './settings-me';
import { SettingsWork } from './settings-work';

@Component({
  selector: 'app-settings',
  imports: [Page, SettingsMe, SettingsWork, SettingsAi, SettingsChats],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="store.owner() ? t('Настройки', 'Settings') : t('Профиль', 'Profile')">
      @if (tabs().length > 1) {
        <div class="no-scrollbar -mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0"><div class="segment" role="tablist">
          @for (x of tabs(); track x.id) { <button type="button" role="tab" class="whitespace-nowrap" [attr.aria-selected]="now() === x.id" (click)="go(x.id)">{{ x.name }}</button> }</div></div>
      }
      @switch (now()) {
        @case ('ai') { <app-settings-ai /> }
        @case ('chats') { <app-settings-chats /> }
        @case ('me') { <app-settings-me /> }
        @default { <app-settings-work /> }
      }
    </ui-page>`,
})
export class Settings {
  readonly t = inject(Prefs).t;
  readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly tab = input<string>();
  readonly tabs = computed(() => (this.store.owner() ? [{ id: 'work', name: this.t('Организация', 'Workspace') }, { id: 'ai', name: this.t('Модели ИИ', 'AI models') }, { id: 'chats', name: this.t('Telegram и WhatsApp', 'Telegram and WhatsApp') }] : []).concat({ id: 'me', name: this.t('Профиль', 'Profile') }));
  readonly now = computed(() => this.tabs().find((x) => x.id === this.tab())?.id ?? this.tabs()[0].id);
  go(tab: string) { void this.router.navigate(['/settings'], { queryParams: { tab }, replaceUrl: true }); }
}
