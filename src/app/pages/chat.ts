import { ChangeDetectionStrategy, Component, ElementRef, booleanAttribute, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Booking, ChatMessage, Client } from '../core/types';
import { Files, Icon, Menu, Wait } from '../ui/kit';
import { GuestDialog } from './guest-dialog';
import { TaskDialog } from './task-dialog';

interface Page { messages: ChatMessage[]; more: boolean }

@Component({
  selector: 'app-chat',
  imports: [FormsModule, RouterLink, Icon, Files, Menu, Wait, GuestDialog, TaskDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex h-full flex-col' },
  template: `
    <header class="flex min-h-14 items-center gap-2 border-b border-line bg-surface px-2 lg:px-4">
      @if (back()) { <button type="button" class="btn btn-quiet btn-icon lg:hidden" (click)="left.emit()" [attr.aria-label]="t('Назад', 'Back')"><ui-icon name="chevron-left" /></button> }
      <div class="min-w-0 flex-1 px-1"><h2 class="truncate font-semibold">{{ client.data()?.name || title() }}</h2><p class="truncate text-[13px] text-soft">{{ note() }}</p></div>
      @if (kind() === 'guest') {
        <ui-menu>
          <button type="button" class="btn btn-quiet justify-start" (click)="card.set(true)"><ui-icon name="user" />{{ t('Карточка гостя', 'Guest card') }}</button>
          <button type="button" class="btn btn-quiet justify-start" (click)="tasking.set(true)"><ui-icon name="list-checks" />{{ t('Создать задачу', 'Create a task') }}</button>
          <button type="button" class="btn btn-quiet justify-start" (click)="patch({ aiMuted: !client.data()?.aiMuted })"><ui-icon name="bot" />{{ client.data()?.aiMuted ? t('Включить ответы ИИ', 'Turn AI replies on') : t('Отключить ответы ИИ', 'Turn AI replies off') }}</button>
          <button type="button" class="btn btn-quiet justify-start" (click)="patch({ status: client.data()?.status === 'Archived' ? 'Replied' : 'Archived' })"><ui-icon name="package" />{{ client.data()?.status === 'Archived' ? t('Вернуть из архива', 'Unarchive') : t('В архив', 'Archive') }}</button>
        </ui-menu>
      }
    </header>
    <div #scroll class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 lg:px-6">
      @if (page.data()) {
        @if (more()) { <div class="mb-3 text-center"><button type="button" class="btn btn-sm" [disabled]="work.on()" (click)="earlier()">{{ t('Показать раньше', 'Show earlier') }}</button></div> }
        <ol class="mx-auto flex max-w-3xl flex-col gap-1.5">
          @for (m of messages(); track m.id; let i = $index) {
            @if (i === 0 || f.dayOf(messages()[i - 1].at) !== f.dayOf(m.at)) { <li class="my-2 self-center text-xs font-medium text-faint">{{ f.relative(f.dayOf(m.at)) }}</li> }
            <li class="flex max-w-[85%] flex-col rounded-2xl px-3.5 py-2 sm:max-w-[75%]" [class]="mine(m) ? 'self-end rounded-br-md bg-accent/15' : 'self-start rounded-bl-md border border-line bg-surface'">
              @if (mine(m) && m.sender === 'bot') { <span class="flex items-center gap-1 text-xs font-medium text-accent-ink"><ui-icon name="sparkles" [size]="13" />{{ t('Ответ ИИ', 'AI reply') }}</span> }
              @else if (m.author && kind() === 'team' && m.sender !== 'staff') { <span class="text-xs font-medium text-soft">{{ m.author }}</span> }
              @if (m.file; as x) {
                @if (x.url && x.mime.startsWith('image/')) { <a [href]="x.url" target="_blank" rel="noopener"><img [src]="x.url" [alt]="x.name" loading="lazy" class="my-1 max-h-72 rounded-lg" /></a> }
                @else { <a class="link my-1 flex items-center gap-2 text-sm" [href]="x.url" target="_blank" rel="noopener"><ui-icon name="file-text" />{{ x.name }}</a> }
              }
              @if (m.text) { <span class="whitespace-pre-wrap break-words text-sm leading-relaxed">{{ m.text }}</span> }
              @if (translated()[m.id]; as tr) { <span class="mt-1 whitespace-pre-wrap break-words border-t border-line pt-1 text-sm text-soft">{{ tr }}</span> }
              <span class="mt-0.5 flex items-center gap-2 self-end text-[11px] text-faint">
                @if (!mine(m) && m.text && store.boot()?.ai?.configured && !translated()[m.id]) { <button type="button" class="cursor-pointer py-1 font-medium text-accent-ink hover:underline" [disabled]="work.on()" (click)="translate(m)">{{ t('Перевести', 'Translate') }}</button> }
                <time>{{ f.time(m.at) }}</time>
                @if (m.status === 'failed') { <span class="font-medium text-bad" [title]="m.error ?? ''">{{ t('Не доставлено', 'Not delivered') }}</span> }
              </span>
            </li>
          } @empty { <li class="self-center py-10 text-sm text-soft">{{ t('Сообщений пока нет', 'No messages yet') }}</li> }
        </ol>
      } @else { <ui-wait [error]="page.error()" (retry)="page.reload()" /> }
    </div>
    <footer class="border-t border-line bg-surface px-3 py-3 lg:px-6">
      <div class="mx-auto flex max-w-3xl flex-col gap-2">
        @if (client.data()?.aiDraft; as draft) {
          <div class="rounded-xl border border-accent/30 bg-accent/5 p-3">
            <p class="flex items-center gap-1.5 text-[13px] font-medium text-accent-ink"><ui-icon name="sparkles" [size]="15" />{{ t('Черновик ответа', 'Draft reply') }}</p>
            <p class="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-sm">{{ draft }}</p>
            <div class="mt-2 flex flex-wrap gap-2"><button type="button" class="btn btn-primary btn-sm" [disabled]="work.on()" (click)="send(draft)">{{ t('Отправить', 'Send') }}</button><button type="button" class="btn btn-sm" (click)="body.set(draft)">{{ t('Изменить', 'Edit') }}</button><button type="button" class="btn btn-quiet btn-sm" [disabled]="work.on()" (click)="makeDraft()">{{ t('Другой вариант', 'Another version') }}</button></div>
          </div>
        }
        @if (file(); as x) { <div class="flex items-center gap-2 text-sm"><ui-icon name="paperclip" class="text-soft" /><span class="min-w-0 truncate">{{ x.name }}</span><button type="button" class="btn btn-quiet btn-sm btn-icon" (click)="file.set(null)" [attr.aria-label]="t('Убрать файл', 'Remove file')"><ui-icon name="x" [size]="16" /></button></div> }
        @if (blocked(); as why) { <p class="notice"><ui-icon name="info" /><span>{{ why }}@if (store.owner() && !whatsapp()) { <a class="link ml-1" routerLink="/settings" [queryParams]="{ tab: 'chats' }">{{ t('Подключить WhatsApp', 'Connect WhatsApp') }}</a> }</span></p> }
        @else {
          <form class="flex items-end gap-1.5" (ngSubmit)="send()">
            <ui-files look="btn-quiet btn-icon" [disabled]="work.on()" (picked)="file.set($event[0])"><ui-icon name="paperclip" /><span class="sr-only">{{ t('Прикрепить файл', 'Attach a file') }}</span></ui-files>
            <textarea class="input !max-h-48 !min-h-[2.75rem] resize-none" name="body" rows="1" [ngModel]="body()" (ngModelChange)="body.set($event)" maxlength="4000" (keydown)="key($event)" [placeholder]="viaWhatsapp() ? t('Сообщение в WhatsApp', 'WhatsApp message') : t('Сообщение', 'Message')" [attr.aria-label]="t('Сообщение', 'Message')"></textarea>
            @if (kind() === 'guest' && store.boot()?.ai?.configured && !client.data()?.aiDraft) { <button type="button" class="btn btn-icon" [disabled]="work.on() || !messages().length" (click)="makeDraft()" [attr.aria-label]="t('Предложить ответ', 'Suggest a reply')" [title]="t('Предложить ответ', 'Suggest a reply')"><ui-icon [name]="drafting() ? 'loader-circle' : 'sparkles'" /></button> }
            <button class="btn btn-primary btn-icon" [disabled]="work.on() || (!body().trim() && !file())" [attr.aria-label]="t('Отправить', 'Send')"><ui-icon name="send" /></button>
          </form>
        }
      </div>
    </footer>
    @if (card()) { @if (client.data(); as c) { <app-guest-dialog [client]="c" (closed)="card.set(false)" /> } }
    @if (tasking()) { <app-task-dialog [preset]="{ type: 'inquiry', clientId: id(), unitId: stay()?.unitId ?? null, bookingId: stay()?.id ?? null, description: lastGuest() }" (closed)="tasking.set(false)" /> }`,
})
export class Chat {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly kind = input.required<'guest' | 'team'>();
  readonly id = input.required<string>();
  readonly title = input('');
  readonly text = input('');
  readonly back = input(false, { transform: booleanAttribute });
  readonly left = output<void>();
  readonly work = busy();
  readonly body = signal('');
  readonly file = signal<File | null>(null);
  readonly card = signal(false);
  readonly tasking = signal(false);
  readonly drafting = signal(false);
  readonly translated = signal<Record<string, string>>({});
  private readonly older = signal<{ id: string; page: Page } | null>(null);
  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');

  readonly page = live(async () => {
    const id = this.id();
    return { id, ...(await this.api.get<Page>(`/inbox/${this.kind()}/${id}`)) };
  }, ['inbox']);
  readonly client = live(() => (this.kind() === 'guest' ? this.api.get<Client>(`/clients/${this.id()}`) : Promise.resolve(undefined)), ['inbox']);
  readonly stays = live(() => (this.kind() === 'guest' ? this.api.get<Booking[]>('/bookings', { clientId: this.id() }) : null), ['bookings']);

  readonly messages = computed(() => {
    const now = this.page.data();
    if (!now || now.id !== this.id()) return [];
    const old = this.older();
    const first = now.messages[0]?.at ?? '';
    return [...(old?.id === now.id ? old.page.messages.filter((m) => m.at < first) : []), ...now.messages];
  });
  readonly more = computed(() => (this.older()?.id === this.id() ? this.older()!.page.more : Boolean(this.page.data()?.more)));
  /** The stay this conversation is most likely about: current, next, or the last one. */
  readonly stay = computed(() => {
    const day = this.store.today();
    const list = (this.stays.data() ?? []).filter((b) => b.status !== 'cancelled').sort((a, b) => a.startDate.localeCompare(b.startDate));
    return list.find((b) => b.endDate >= day) ?? list.at(-1);
  });
  readonly whatsapp = computed(() => Boolean(this.store.boot()?.whatsapp.connected));
  readonly viaWhatsapp = computed(() => this.kind() === 'guest' && (this.client.data()?.platform === 'whatsapp' || !this.client.data()?.platform));
  readonly blocked = computed(() => {
    const c = this.client.data();
    if (this.kind() !== 'guest' || !c || c.platform) return null;
    if (!c.phoneNumber) return this.t('Гость ещё не писал, и у него нет телефона. Добавьте номер в карточке гостя.', 'The guest has not written yet and has no phone number. Add it to the guest card.');
    return this.whatsapp() ? null : this.t('Гость ещё не писал. Первым написать можно по номеру через WhatsApp.', 'The guest has not written yet. You can message first through WhatsApp.');
  });
  readonly note = computed(() => {
    if (this.kind() === 'team') return this.store.manager() ? (this.store.member(this.id())?.telegram ? this.t('Сообщения приходят в Telegram', 'Messages arrive in Telegram') : this.t('Сообщения видны в приложении', 'Messages are shown in the app')) : '';
    const s = this.stay();
    const place = ({ telegram: 'Telegram', whatsapp: 'WhatsApp' } as Record<string, string>)[this.client.data()?.platform ?? ''];
    return [place, s ? `${this.store.unit(s.unitId)?.name ?? ''}, ${this.f.range(s.startDate, s.endDate)}` : null, this.client.data()?.aiMuted ? this.t('ИИ не отвечает', 'AI is off') : null].filter(Boolean).join(' · ');
  });
  readonly lastGuest = computed(() => this.messages().filter((m) => m.sender === 'client').at(-1)?.text ?? '');

  constructor() {
    let shown = '';
    effect(() => {
      const last = this.messages().at(-1);
      if (!last) return;
      untracked(() => {
        const el = this.scroll().nativeElement;
        const near = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
        // Whoever reads older messages is not thrown down by a new one.
        if (shown !== this.id() || near || this.mine(last)) setTimeout(() => el.scrollTo({ top: el.scrollHeight }));
        shown = this.id();
      });
    });
    effect(() => {
      const id = this.id();
      const text = this.text();
      untracked(() => { this.body.set(text); this.file.set(null); this.older.set(null); this.translated.set({}); });
      void id;
    });
    effect(() => {
      const id = this.id();
      const unread = this.kind() === 'guest' ? this.client.data()?.id === id && this.client.data()!.unreadCount > 0 : this.store.manager() && (this.store.member(id)?.unreadCount ?? 0) > 0;
      if (unread && document.visibilityState === 'visible') void this.api.post(`/inbox/${this.kind()}/${id}/read`).catch(() => undefined);
    });
  }

  /** A team member sees own messages on the right, the manager sees them on the left. */
  mine(m: ChatMessage) { return this.store.manager() ? m.sender === 'agent' || m.sender === 'bot' : m.sender === 'staff'; }
  key(e: KeyboardEvent) {
    // On phones Enter starts a new line, there is a button for sending.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
      e.preventDefault();
      void this.send();
    }
  }
  async send(text = this.body()) {
    const file = this.file();
    if (!text.trim() && !file) return;
    const via: Record<string, string> = this.kind() === 'guest' && !this.client.data()?.platform ? { via: 'whatsapp' } : {};
    if (await this.work.run(() => this.api.upload(`/inbox/${this.kind()}/${this.id()}`, file ? [file] : [], { text, ...via }))) {
      this.body.set('');
      this.file.set(null);
      this.hub.touch('inbox');
    }
  }
  async makeDraft() {
    this.drafting.set(true);
    await this.work.run(() => this.api.post(`/inbox/guest/${this.id()}/draft`));
    this.drafting.set(false);
    this.hub.touch('inbox');
  }
  async translate(m: ChatMessage) {
    const r = await this.work.run(() => this.api.post<{ text: string }>('/translate', { text: m.text, language: this.prefs.lang() }));
    if (r) this.translated.update((x) => ({ ...x, [m.id]: r.text }));
  }
  async earlier() {
    const id = this.id();
    const before = this.messages()[0]?.at;
    const r = await this.work.run(() => this.api.get<Page>(`/inbox/${this.kind()}/${id}`, { before }));
    if (r) this.older.update((o) => ({ id, page: { messages: [...r.messages, ...(o?.id === id ? o.page.messages : [])], more: r.more } }));
  }
  async patch(p: Partial<Client>) {
    if (await this.work.run(() => this.api.patch(`/clients/${this.id()}`, p))) {
      this.hub.touch('inbox');
      this.notes.show(this.t('Сохранено', 'Saved'));
    }
  }
}
