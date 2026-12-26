import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store } from '../core/store';
import { Member } from '../core/types';
import { Avatar, Copy, Dialog, Empty, Icon, Page } from '../ui/kit';

const LANGUAGES: Record<string, string> = { ru: 'Русский', en: 'English', uk: 'Українська', he: 'עברית', es: 'Español', pl: 'Polski', ka: 'ქართული', tr: 'Türkçe' };

@Component({
  selector: 'app-team',
  imports: [FormsModule, RouterLink, Page, Icon, Avatar, Dialog, Empty, Copy],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Команда', 'Team')" [note]="t('Уборщики и мастера видят только свои задачи, чат с вами и инвентарь.', 'Cleaners and technicians see only their tasks, the chat with you and supplies.')">
      <button tools type="button" class="btn btn-primary" (click)="edit(null)"><ui-icon name="plus" />{{ t('Добавить', 'Add') }}</button>
      <div class="card divide-y divide-line">
        @for (m of store.team(); track m.id) {
          <div class="flex flex-wrap items-center gap-x-2 pr-3" [class.opacity-60]="m.status === 'Inactive'">
            <button type="button" class="row min-w-0 flex-1 basis-64" (click)="edit(m)">
              <ui-avatar [name]="m.name" />
              <span class="min-w-0 flex-1"><span class="block truncate font-medium">{{ m.name }} @if (m.id === store.me().id) { <span class="font-normal text-faint">({{ t('вы', 'you') }})</span> }</span>
                <span class="block truncate text-sm text-soft">{{ line(m) }}</span></span>
            </button>
            <div class="flex flex-wrap gap-1.5 pb-3 pl-16 sm:pb-0 sm:pl-0">
              @if (m.status === 'Inactive') { <span class="chip">{{ t('Доступ закрыт', 'No access') }}</span> }
              @else {
                @if (m.canSignIn) { <span class="chip chip-good">{{ t('Входит в приложение', 'Uses the app') }}</span> }
                @else { <button type="button" class="btn btn-sm" [disabled]="work.on()" (click)="invite(m)">{{ m.invitePending ? t('Новая ссылка', 'New link') : t('Пригласить', 'Invite') }}</button> }
                @if (m.telegram) { <span class="chip chip-good">Telegram</span> }
                @else if (store.boot()?.telegram?.connected) { <button type="button" class="btn btn-sm" [disabled]="work.on()" (click)="telegram(m)">{{ t('Связать Telegram', 'Link Telegram') }}</button> }
              }
            </div>
          </div>
        }
      </div>
      @if (store.team().length < 2) { <ui-empty icon="id-card" [title]="t('Добавьте тех, кто убирает и чинит', 'Add those who clean and repair')" [text]="t('Задачи и сообщения придут им в приложение или в Telegram.', 'They get tasks and messages in the app or in Telegram.')" /> }
      @if (!store.boot()?.telegram?.connected && store.owner()) { <p class="notice mt-4"><ui-icon name="send" /><span>{{ t('С Telegram команда получает задачи и отмечает их готовыми прямо в чате, без приложения.', 'With Telegram the team gets tasks and marks them done right in the chat, without the app.') }} <a class="link" routerLink="/settings" [queryParams]="{ tab: 'chats' }">{{ t('Подключить бота', 'Connect a bot') }}</a></span></p> }
    </ui-page>
    @if (editing(); as m) {
      <ui-dialog [title]="m.id ? m.name : t('Новый человек', 'New person')" (closed)="editing.set(null)">
        <form id="member" class="grid grid-cols-2 gap-4" (ngSubmit)="save(m)">
          <label class="field col-span-2"><span>{{ t('Имя', 'Name') }}</span><input class="input" name="name" [(ngModel)]="d.name" required maxlength="160" /></label>
          <label class="field"><span>{{ t('Кем работает', 'Job') }}</span><input class="input" name="role" [(ngModel)]="d.role" maxlength="80" [placeholder]="t('Уборка, ремонт…', 'Cleaning, repairs…')" /></label>
          <label class="field"><span>{{ t('Телефон', 'Phone') }}</span><input class="input" type="tel" name="phone" [(ngModel)]="d.phone" maxlength="60" /></label>
          <label class="field"><span>{{ t('Оплата за уборку', 'Pay per cleaning') }}, {{ store.ws().defaultCurrency }}</span><input class="input" type="number" name="rate" min="0" step="0.01" inputmode="decimal" [(ngModel)]="d.payRate" /></label>
          <label class="field"><span>{{ t('Язык', 'Language') }}</span><select class="input" name="lang" [(ngModel)]="d.language">@for (l of languages; track l[0]) { <option [value]="l[0]">{{ l[1] }}</option> }</select></label>
          @if (m.access !== 'owner') {
            <fieldset class="col-span-2 flex flex-col gap-1"><legend class="mb-1 text-sm font-medium text-soft">{{ t('Доступ', 'Access') }}</legend>
              <label class="flex min-h-10 cursor-pointer items-start gap-3 py-1"><input type="radio" name="access" value="staff" [(ngModel)]="d.access" class="mt-0.5" [disabled]="!store.owner()" /><span class="text-sm"><b class="font-medium">{{ t('Сотрудник', 'Team member') }}</b><span class="block text-soft">{{ t('Свои задачи, чат и инвентарь', 'Own tasks, chat and supplies') }}</span></span></label>
              <label class="flex min-h-10 cursor-pointer items-start gap-3 py-1"><input type="radio" name="access" value="manager" [(ngModel)]="d.access" class="mt-0.5" [disabled]="!store.owner()" /><span class="text-sm"><b class="font-medium">{{ t('Управляющий', 'Manager') }}</b><span class="block text-soft">{{ t('Всё, кроме настроек, ключей и подключений', 'Everything except settings, keys and connections') }}</span></span></label></fieldset>
          }
        </form>
        <ng-container foot>
          @if (m.id && m.access !== 'owner' && m.id !== store.me().id) {
            <button type="button" class="btn btn-danger mr-auto" [disabled]="work.on()" (click)="remove(m)">{{ t('Удалить', 'Delete') }}</button>
            <button type="button" class="btn" [disabled]="work.on()" (click)="toggle(m)">{{ m.status === 'Active' ? t('Закрыть доступ', 'Block access') : t('Вернуть доступ', 'Restore access') }}</button>
          }
          <button type="submit" form="member" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button>
        </ng-container>
      </ui-dialog>
    }
    @if (link(); as l) {
      <ui-dialog size="sm" [title]="l.title" (closed)="link.set(null)">
        <p class="text-sm text-soft">{{ l.text }}</p><p class="mt-3 select-all break-all rounded-lg bg-sunken p-3 text-sm">{{ l.url }}</p>
        <ng-container foot>@if (canShare) { <button type="button" class="btn" (click)="share(l.url)">{{ t('Отправить', 'Share') }}</button> }<ui-copy [text]="l.url" /></ng-container>
      </ui-dialog>
    }`,
})
export class Team {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly work = busy();
  readonly editing = signal<Partial<Member> & { id: string; name: string } | null>(null);
  readonly link = signal<{ title: string; text: string; url: string } | null>(null);
  readonly languages = Object.entries(LANGUAGES);
  readonly canShare = 'share' in navigator;
  readonly size = computed(() => this.store.team().length);
  d = { name: '', role: '', phone: '', payRate: null as number | null, language: 'ru', access: 'staff' as Member['access'] };

  line(m: Member) { return [...new Set([m.access === 'staff' ? null : this.f.access(m.access), m.role, m.phone])].filter(Boolean).join(' · ') || this.f.access(m.access); }
  edit(m: Member | null) {
    this.d = { name: m?.name ?? '', role: m?.role ?? '', phone: m?.phone ?? '', payRate: m?.payRate ?? null, language: m?.language ?? this.store.ws().locale, access: m?.access ?? 'staff' };
    this.editing.set(m ?? { id: '', name: '' });
  }
  async save(m: { id: string; access?: string }) {
    if (!this.d.name.trim()) return this.notes.show(this.t('Впишите имя', 'Enter a name'), 'bad');
    const { access, ...rest } = this.d;
    const body = { ...rest, ...(m.access === 'owner' || !this.store.owner() ? {} : { access }) };
    const saved = await this.work.run(() => (m.id ? this.api.patch<Member>(`/team/${m.id}`, body) : this.api.post<Member>('/team', body)), this.t('Сохранено', 'Saved'));
    if (!saved) return;
    this.editing.set(null);
    await this.store.load();
    if (!m.id) await this.invite(saved);
  }
  async toggle(m: Partial<Member>) {
    if (await this.work.run(() => this.api.patch(`/team/${m.id}`, { status: m.status === 'Active' ? 'Inactive' : 'Active' }), this.t('Сохранено', 'Saved'))) this.done();
  }
  async remove(m: Partial<Member>) {
    if (!(await this.notes.confirm({ title: `${this.t('Удалить', 'Delete')}: ${m.name}?`, text: this.t('Переписка с этим человеком тоже удалится. Задачи останутся без исполнителя.', 'The conversation with this person is deleted too. Tasks stay without an assignee.'), action: this.t('Удалить', 'Delete'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete(`/team/${m.id}`), this.t('Удалено', 'Deleted'))) this.done();
  }
  private done() {
    this.editing.set(null);
    this.hub.touch('team');
  }
  async invite(m: Member) {
    const r = await this.work.run(() => this.api.post<{ url: string; days: number }>(`/team/${m.id}/invite`));
    if (r) this.link.set({ title: `${this.t('Приглашение', 'Invitation')}: ${m.name}`, url: r.url, text: this.t(`Отправьте эту ссылку. По ней человек придумает пароль и войдёт. Действует ${r.days} дней, один раз.`, `Send this link. The person sets a password and signs in. Works once, for ${r.days} days.`) });
    this.hub.touch('team');
  }
  async telegram(m: Member) {
    const r = await this.work.run(() => this.api.post<{ url: string }>(`/team/${m.id}/telegram`));
    if (r) this.link.set({ title: `Telegram: ${m.name}`, url: r.url, text: this.t('Отправьте эту ссылку. Человек откроет бота, нажмёт «Старт» и начнёт получать задачи.', 'Send this link. The person opens the bot, taps Start and begins to receive tasks.') });
  }
  share(url: string) { void navigator.share({ url }).catch(() => undefined); }
}
