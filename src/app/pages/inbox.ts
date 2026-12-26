import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Store, live } from '../core/store';
import { Client, Threads } from '../core/types';
import { Avatar, Dialog, Empty, Icon, Wait } from '../ui/kit';
import { Chat } from './chat';

interface Line { kind: 'guest' | 'team'; id: string; name: string; note: string; unread: number; at: string; text: string; draft: boolean }

@Component({
  selector: 'app-inbox',
  imports: [FormsModule, RouterLink, Icon, Avatar, Empty, Wait, Chat, Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!store.manager()) {
      <div class="h-[calc(100dvh-3.5rem-3.75rem-env(safe-area-inset-bottom))] lg:h-dvh"><app-chat kind="team" [id]="store.me().id" [title]="t('Чат с управляющим', 'Chat with the manager')" /></div>
    } @else {
      <div class="grid h-[calc(100dvh-3.5rem-3.75rem-env(safe-area-inset-bottom))] lg:h-dvh lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div class="min-h-0 flex-col border-r border-line bg-surface lg:flex" [class]="open() ? 'hidden' : 'flex'">
          <div class="flex items-center gap-2 px-4 pb-2 pt-4"><h1 class="flex-1 text-xl font-semibold tracking-tight">{{ t('Сообщения', 'Messages') }}</h1><button type="button" class="btn btn-icon" (click)="adding.set(true)" [attr.aria-label]="t('Написать гостю', 'Message a guest')"><ui-icon name="plus" /></button></div>
          <div class="flex flex-col gap-2 px-4 pb-3">
            <div class="segment w-full" role="group">
              <button type="button" class="flex-1" [attr.aria-pressed]="tab() === 'guest'" (click)="tab.set('guest')">{{ t('Гости', 'Guests') }}@if (unread().guest) { <span class="ml-1.5 text-accent-ink">{{ unread().guest }}</span> }</button>
              <button type="button" class="flex-1" [attr.aria-pressed]="tab() === 'team'" (click)="tab.set('team')">{{ t('Команда', 'Team') }}@if (unread().team) { <span class="ml-1.5 text-accent-ink">{{ unread().team }}</span> }</button>
            </div>
            @if (lines().length > 7 || query()) { <input type="search" class="input" [ngModel]="query()" (ngModelChange)="query.set($event)" [placeholder]="t('Найти по имени', 'Find by name')" [attr.aria-label]="t('Найти по имени', 'Find by name')" /> }
          </div>
          @if (threads.data()) {
            <ul class="min-h-0 flex-1 divide-y divide-line overflow-y-auto border-t border-line">
              @for (l of lines(); track l.kind + l.id) {
                <li><button type="button" class="row" [class]="l.id === open()?.id ? 'bg-accent/10' : ''" (click)="pick(l)">
                  <ui-avatar [name]="l.name" />
                  <span class="min-w-0 flex-1"><span class="flex items-baseline gap-2"><span class="truncate text-sm font-semibold">{{ l.name }}</span><time class="ml-auto shrink-0 text-xs text-faint">{{ l.at ? f.when(l.at) : '' }}</time></span>
                    <span class="flex items-center gap-2"><span class="truncate text-[13px] text-soft">{{ l.text || l.note }}</span>
                      @if (l.unread) { <span class="ml-auto shrink-0 rounded-md bg-accent px-1.5 text-xs font-semibold leading-5 text-on-accent">{{ l.unread }}</span> } @else if (l.draft) { <span class="chip chip-accent ml-auto shrink-0">{{ t('Черновик', 'Draft') }}</span> }</span></span>
                </button></li>
              } @empty {
                @if (tab() === 'team') { <ui-empty icon="id-card" [title]="t('Команды пока нет', 'No team yet')"><a class="btn" routerLink="/team">{{ t('Добавить людей', 'Add people') }}</a></ui-empty> }
                @else if (query()) { <ui-empty icon="search" [title]="t('Никого не нашлось', 'Nobody found')" /> }
                @else { <ui-empty icon="message-circle" [title]="t('Гости ещё не писали', 'No guest messages yet')" [text]="connected() ? t('Дайте гостям ссылку на вашего бота, и переписка появится здесь.', 'Give guests a link to your bot and conversations will appear here.') : t('Подключите Telegram или WhatsApp, и сообщения гостей придут сюда.', 'Connect Telegram or WhatsApp to receive guest messages here.')">
                  @if (!connected() && store.owner()) { <a class="btn btn-primary" routerLink="/settings" [queryParams]="{ tab: 'chats' }">{{ t('Подключить', 'Connect') }}</a> }</ui-empty> }
              }
            </ul>
          } @else { <ui-wait [error]="threads.error()" (retry)="threads.reload()" /> }
        </div>
        @if (open(); as o) { <app-chat class="min-h-0 min-w-0" [kind]="o.kind" [id]="o.id" [title]="o.name" [text]="text() ?? ''" back (left)="leave()" /> }
        @else { <div class="hidden items-center justify-center text-soft lg:flex">{{ t('Выберите переписку слева', 'Choose a conversation on the left') }}</div> }
      </div>
      @if (adding()) {
        <ui-dialog size="sm" [title]="t('Кому написать', 'Who to message')" (closed)="adding.set(false)">
          <input type="search" class="input" [ngModel]="find()" (ngModelChange)="find.set($event)" [placeholder]="t('Имя или телефон гостя', 'Guest name or phone')" [attr.aria-label]="t('Имя или телефон гостя', 'Guest name or phone')" />
          <ul class="-mx-5 mt-3 divide-y divide-line">
            @for (c of found(); track c.id) { <li><button type="button" class="row px-5" (click)="pick({ kind: 'guest', id: c.id })"><ui-avatar [name]="c.name" /><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">{{ c.name }}</span><span class="block text-[13px] text-soft">{{ c.phoneNumber || t('Без телефона', 'No phone') }}</span></span></button></li> }
            @empty { <li class="px-5 py-4 text-sm text-soft">{{ t('Такого гостя нет.', 'No such guest.') }} <a class="link" routerLink="/guests">{{ t('Добавить', 'Add') }}</a></li> }
          </ul>
        </ui-dialog>
      }
    }`,
})
export class Inbox {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly guest = input<string>();
  readonly member = input<string>();
  readonly text = input<string>();
  readonly tab = signal<'guest' | 'team'>('guest');
  readonly query = signal('');
  readonly adding = signal(false);
  readonly find = signal('');
  readonly threads = live(() => (this.store.manager() ? this.api.get<Threads>('/inbox') : null), ['inbox', 'team']);
  readonly clients = live(() => (this.store.manager() && (this.adding() || this.guest()) ? this.api.get<Client[]>('/clients') : null), []);
  readonly connected = computed(() => Boolean(this.store.boot()?.telegram.connected || this.store.boot()?.whatsapp.connected));

  readonly open = computed<{ kind: 'guest' | 'team'; id: string; name: string } | null>(() => {
    const g = this.guest();
    const m = this.member();
    if (g) return { kind: 'guest', id: g, name: this.threads.data()?.guests.find((x) => x.id === g)?.name ?? this.clients.data()?.find((x) => x.id === g)?.name ?? '' };
    if (m) return { kind: 'team', id: m, name: this.store.member(m)?.name ?? '' };
    return null;
  });
  readonly unread = computed(() => ({
    guest: (this.threads.data()?.guests ?? []).reduce((s, x) => s + x.unread, 0), team: (this.threads.data()?.team ?? []).reduce((s, x) => s + x.unread, 0),
  }));
  readonly lines = computed<Line[]>(() => {
    const d = this.threads.data();
    if (!d) return [];
    const mine = this.t('Вы: ', 'You: ');
    const list: Line[] = this.tab() === 'guest'
      ? d.guests.map((g) => ({ kind: 'guest', id: g.id, name: g.name, note: g.platform ?? '', unread: g.unread, at: g.last?.at ?? '', text: g.last ? (g.last.sender === 'client' ? '' : mine) + g.last.text : '', draft: g.hasDraft }))
      : d.team.filter((m) => m.id !== this.store.me().id).map((m) => ({ kind: 'team', id: m.id, name: m.name, note: m.role || this.t('Нет сообщений', 'No messages'), unread: m.unread, at: m.last?.at ?? '', text: m.last ? (m.last.sender === 'staff' ? '' : mine) + m.last.text : '', draft: false }));
    list.sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.at.localeCompare(a.at));
    const q = this.query().trim().toLowerCase();
    return q ? list.filter((l) => l.name.toLowerCase().includes(q)) : list;
  });
  readonly found = computed(() => {
    const q = this.find().trim().toLowerCase();
    return (this.clients.data() ?? []).filter((c) => !q || `${c.name} ${c.phoneNumber ?? ''}`.toLowerCase().includes(q)).slice(0, 30);
  });

  constructor() {
    effect(() => { if (this.member()) untracked(() => this.tab.set('team')); });
  }
  pick(l: { kind: 'guest' | 'team'; id: string }) {
    this.adding.set(false);
    void this.router.navigate(['/inbox'], { queryParams: l.kind === 'guest' ? { guest: l.id } : { member: l.id } });
  }
  leave() { void this.router.navigate(['/inbox']); }
}
