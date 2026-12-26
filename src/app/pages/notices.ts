import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Store } from '../core/store';
import { Notice } from '../core/types';
import { Dialog, Empty, Icon, Wait } from '../ui/kit';
import { IconName } from '../ui/icons';

@Component({
  selector: 'app-notices',
  imports: [Icon, Dialog, Empty, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="btn btn-quiet btn-icon relative" (click)="show()" [attr.aria-label]="t('Уведомления', 'Notifications') + (count() ? ': ' + count() : '')">
      <ui-icon name="bell" />
      @if (count()) { <span class="absolute right-1.5 top-1.5 min-w-4 rounded-md bg-bad px-1 text-[10px] font-semibold leading-4 text-white">{{ count() > 99 ? '99+' : count() }}</span> }
    </button>
    @if (open()) {
      <ui-dialog [title]="t('Уведомления', 'Notifications')" (closed)="open.set(false)">
        @if (list(); as l) {
          <ul class="-mx-5 -my-4 divide-y divide-line">
            @for (n of l; track n.id) {
              <li><button type="button" class="row px-5" (click)="go(n)">
                <ui-icon [name]="icon(n.kind)" [class]="n.kind === 'conflict' ? 'text-bad' : 'text-soft'" />
                <span class="min-w-0 flex-1"><span class="block text-sm" [class.font-semibold]="!n.readAt">{{ n.title }}</span>@if (n.body) { <span class="line-clamp-2 text-sm text-soft">{{ n.body }}</span> }</span>
                <time class="shrink-0 text-xs text-faint">{{ f.when(n.createdAt) }}</time>
              </button></li>
            } @empty { <ui-empty icon="bell" [title]="t('Пока тихо', 'Nothing yet')" [text]="t('Здесь появятся новые брони, сообщения гостей и готовые задачи.', 'New bookings, guest messages and finished tasks will appear here.')" /> }
          </ul>
        } @else { <ui-wait [error]="error()" (retry)="show()" /> }
      </ui-dialog>
    }`,
})
export class NoticeList {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly open = signal(false);
  readonly list = signal<Notice[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly count = () => this.store.boot()?.counts.notifications ?? 0;

  async show() {
    this.open.set(true);
    this.error.set(null);
    try {
      this.list.set(await this.api.get<Notice[]>('/notifications'));
      if (this.count()) await this.api.post('/notifications/read');
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
  go(n: Notice) {
    this.open.set(false);
    if (n.link) void this.router.navigateByUrl(n.link);
  }
  icon(kind: string): IconName {
    return ({ conflict: 'triangle-alert', booking: 'calendar-days', message: 'message-circle', task: 'list-checks', inventory: 'package', channel: 'plug' } as Record<string, IconName>)[kind] ?? 'info';
  }
}
