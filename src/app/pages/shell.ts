import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Prefs } from '../core/prefs';
import { Live, Store } from '../core/store';
import { Icon, Wait } from '../ui/kit';
import { IconName } from '../ui/icons';
import { NoticeList } from './notices';

interface Link { path: string; icon: IconName; name: string; badge?: number }

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Wait, NoticeList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!store.boot()) { <ui-wait class="min-h-dvh" [error]="store.error()" (retry)="store.load()" /> } @else {
      <div class="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside class="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
          <div class="flex items-center gap-2 pb-3 pl-4 pr-2 pt-4">
            <img src="/icon-192.png" alt="" class="h-8 w-8 rounded-lg" />
            <span class="line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-tight">{{ store.ws().name }}</span>
            <app-notices />
          </div>
          <nav class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-1" [attr.aria-label]="t('Разделы', 'Sections')">
            @for (l of main(); track l.path) {
              <a [routerLink]="l.path" routerLinkActive="!bg-accent/10 !text-accent-ink" ariaCurrentWhenActive="page" class="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-soft transition-colors hover:bg-sunken hover:text-ink">
                <ui-icon [name]="l.icon" /><span class="flex-1">{{ l.name }}</span>
                @if (l.badge) { <span class="rounded-md bg-accent px-1.5 text-xs font-semibold leading-5 text-on-accent">{{ l.badge }}</span> }
              </a>
            }
          </nav>
          <div class="flex flex-col gap-0.5 border-t border-line p-2.5">
            @for (l of tools(); track l.path) {
              <a [routerLink]="l.path" routerLinkActive="!bg-accent/10 !text-accent-ink" ariaCurrentWhenActive="page" class="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-soft transition-colors hover:bg-sunken hover:text-ink">
                <ui-icon [name]="l.icon" /><span class="flex-1">{{ l.name }}</span>
                @if (l.badge) { <span class="rounded-md bg-accent px-1.5 text-xs font-semibold leading-5 text-on-accent">{{ l.badge }}</span> }
              </a>
            }
          </div>
        </aside>

        <div class="min-w-0 pb-[calc(3.75rem+env(safe-area-inset-bottom))] lg:pb-0">
          <header class="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface pl-4 pr-2 lg:hidden">
            <img src="/icon-192.png" alt="" class="h-7 w-7 rounded-md" />
            <span class="min-w-0 flex-1 truncate font-semibold">{{ store.ws().name }}</span>
            @if (store.manager()) { <a routerLink="/assistant" class="btn btn-quiet btn-icon" [attr.aria-label]="t('Ассистент', 'Assistant')"><ui-icon name="sparkles" /></a> }
            <app-notices />
          </header>
          @if (!live.online()) { <p class="bg-warn/10 px-4 py-2 text-center text-sm text-warn" role="status">{{ t('Нет связи с сервером. Данные обновятся, когда она вернётся.', 'No connection to the server. Data will update when it is back.') }}</p> }
          <main><router-outlet /></main>
        </div>

        <nav class="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface pb-safe lg:hidden" [attr.aria-label]="t('Разделы', 'Sections')">
          @for (l of tabs(); track l.path) {
            <a [routerLink]="l.path" routerLinkActive="!text-accent-ink" ariaCurrentWhenActive="page" (click)="more.set(false)" class="relative flex h-[3.75rem] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-soft">
              <ui-icon [name]="l.icon" [size]="21" />{{ l.name }}
              @if (l.badge) { <span class="absolute left-1/2 top-1.5 ml-1.5 rounded-md bg-accent px-1 text-[10px] font-semibold leading-4 text-on-accent">{{ l.badge > 99 ? '99+' : l.badge }}</span> }
            </a>
          }
          @if (rest().length) {
            <button type="button" class="flex h-[3.75rem] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-soft" [class.text-accent-ink]="more()" (click)="more.set(!more())" [attr.aria-expanded]="more()"><ui-icon name="menu" [size]="21" />{{ t('Ещё', 'More') }}</button>
          }
        </nav>
        @if (more()) {
          <div class="fixed inset-0 z-10 bg-black/40 lg:hidden" (click)="more.set(false)"></div>
          <div class="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 grid grid-cols-2 gap-1 rounded-t-2xl border-t border-line bg-surface p-3 lg:hidden">
            @for (l of rest(); track l.path) {
              <a [routerLink]="l.path" class="flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-sunken"><ui-icon [name]="l.icon" class="text-soft" /><span class="flex-1">{{ l.name }}</span>
                @if (l.badge) { <span class="rounded-md bg-accent px-1.5 text-xs font-semibold leading-5 text-on-accent">{{ l.badge }}</span> }</a>
            }
          </div>
        }
      </div>
    }`,
})
export class Shell {
  readonly t = inject(Prefs).t;
  readonly store = inject(Store);
  readonly live = inject(Live);
  readonly more = signal(false);

  readonly main = computed<Link[]>(() => {
    const c = this.store.boot()?.counts;
    const tasks: Link = { path: '/tasks', icon: 'list-checks', name: this.t('Задачи', 'Tasks'), badge: this.store.manager() ? undefined : c?.tasks };
    const inbox: Link = { path: '/inbox', icon: 'message-circle', name: this.t('Сообщения', 'Messages'), badge: c?.inbox };
    const supplies: Link = { path: '/inventory', icon: 'package', name: this.t('Инвентарь', 'Supplies') };
    if (!this.store.manager()) return [tasks, inbox, supplies];
    return [
      { path: '/today', icon: 'house', name: this.t('Сегодня', 'Today') },
      { path: '/calendar', icon: 'calendar-days', name: this.t('Календарь', 'Calendar') },
      inbox, tasks,
      { path: '/properties', icon: 'building-2', name: this.t('Объекты', 'Properties') },
      { path: '/channels', icon: 'plug', name: this.t('Площадки', 'Channels') },
      { path: '/guests', icon: 'users', name: this.t('Гости', 'Guests') },
      { path: '/finance', icon: 'wallet', name: this.t('Финансы', 'Finances') },
      supplies,
      { path: '/team', icon: 'id-card', name: this.t('Команда', 'Team') },
    ];
  });
  readonly tools = computed<Link[]>(() => {
    const settings: Link = { path: '/settings', icon: 'settings', name: this.t('Настройки', 'Settings') };
    if (!this.store.manager()) return [settings];
    return [
      { path: '/imports', icon: 'file-up', name: this.t('Загрузка файлов', 'File import'), badge: this.store.boot()?.counts.imports },
      { path: '/assistant', icon: 'sparkles', name: this.t('Ассистент', 'Assistant') }, settings,
    ];
  });
  readonly tabs = computed(() => (this.store.manager() ? this.main().slice(0, 4) : [...this.main(), ...this.tools()]));
  readonly rest = computed(() => (this.store.manager() ? [...this.main().slice(4), ...this.tools()] : []));

  constructor() {
    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.more.set(false));
  }
}
