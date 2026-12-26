import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Prefs } from '../core/prefs';
import { Live, live } from '../core/store';
import { Integrations } from '../core/types';
import { Copy, Icon, Wait } from '../ui/kit';

@Component({
  selector: 'app-settings-chats',
  imports: [FormsModule, RouterLink, Icon, Copy, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid items-start gap-6 lg:grid-cols-2' },
  template: `
    @if (data.data(); as x) {
      <section class="card p-5">
        <div class="flex items-center gap-2"><h2 class="h-section flex-1">Telegram</h2>@if (x.telegram.connected) { <span class="chip" [class]="x.telegram.error ? 'chip-bad' : 'chip-good'">{{ x.telegram.error ? t('Ошибка', 'Error') : t('Подключён', 'Connected') }}</span> }</div>
        @if (x.telegram.connected) {
          @if (x.telegram.error) { <p class="notice notice-bad mt-3">{{ x.telegram.error }}</p> }
          <p class="mt-3 text-sm font-medium">{{ t('Ссылка для гостей', 'Link for guests') }}</p>
          <p class="text-sm text-soft">{{ t('Добавьте её в объявление или отправьте гостю. Его сообщения придут в «Сообщения».', 'Add it to your listing or send it to a guest. Their messages arrive in Messages.') }}</p>
          <div class="mt-2 flex items-center gap-2"><span class="min-w-0 flex-1 truncate text-sm">t.me/{{ x.telegram.bot }}</span><ui-copy small [text]="'https://t.me/' + x.telegram.bot" /></div>
          <p class="mt-4 text-sm font-medium">{{ t('Команда', 'Team') }}</p>
          <p class="text-sm text-soft">{{ t('Личную ссылку для каждого возьмите в разделе', 'Take a personal link for everyone in') }} <a class="link" routerLink="/team">{{ t('«Команда»', 'Team') }}</a>. {{ t('Задачи придут в чат с кнопками «Начать» и «Готово».', 'Tasks arrive in the chat with Start and Done buttons.') }}</p>
          <p class="mt-4 flex items-center gap-2 text-sm font-medium">{{ t('Рабочая группа', 'Work group') }} @if (x.telegram.group) { <span class="chip chip-good">{{ t('Привязана', 'Linked') }}</span> }</p>
          <p class="text-sm text-soft">{{ x.telegram.group ? t('Новые брони, отмены и вопросы гостей приходят в группу. Чтобы сменить группу, отправьте код в новой.', 'New bookings, cancellations and guest questions go to the group. To change it, send the code in another group.') : t('Чтобы получать новые брони и вопросы гостей в общий чат, добавьте бота в группу и отправьте там:', 'To get new bookings and guest questions in a shared chat, add the bot to a group and send there:') }}</p>
          <div class="mt-2 flex items-center gap-2"><code class="min-w-0 flex-1 truncate rounded-md bg-sunken px-2 py-1 text-sm">/connect {{ x.telegram.groupCode }}</code><ui-copy small [text]="'/connect ' + x.telegram.groupCode" /></div>
          <div class="mt-5 flex flex-wrap gap-2">@if (x.telegram.group) { <button type="button" class="btn" [disabled]="work.on()" (click)="test()">{{ t('Проверить', 'Send a test') }}</button> }<button type="button" class="btn btn-danger" [disabled]="work.on()" (click)="drop('telegram')">{{ t('Отключить', 'Disconnect') }}</button></div>
        } @else {
          <ol class="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-sm text-soft"><li>{{ t('Откройте', 'Open') }} <a class="link" href="https://t.me/BotFather" target="_blank" rel="noopener">&#64;BotFather</a> {{ t('в Telegram и отправьте /newbot.', 'in Telegram and send /newbot.') }}</li><li>{{ t('Придумайте боту имя, например «Аркадия, бронирование».', 'Give the bot a name, for example "Arcadia bookings".') }}</li><li>{{ t('Скопируйте токен из ответа и вставьте сюда.', 'Copy the token from the reply and paste it here.') }}</li></ol>
          <form class="mt-4 flex gap-2" (ngSubmit)="telegram()"><input class="input" type="password" name="token" [(ngModel)]="token" autocomplete="off" maxlength="200" placeholder="123456789:AA…" [attr.aria-label]="t('Токен бота', 'Bot token')" /><button class="btn btn-primary" [disabled]="work.on() || token.length < 10">{{ t('Подключить', 'Connect') }}</button></form>
        }
      </section>

      <section class="card p-5">
        <div class="flex items-center gap-2"><h2 class="h-section flex-1">WhatsApp</h2>@if (x.whatsapp.status === 'connected') { <span class="chip chip-good">{{ t('Подключён', 'Connected') }}</span> }</div>
        @if (x.whatsapp.error && x.whatsapp.status !== 'connected') { <p class="notice notice-bad mt-3"><ui-icon name="circle-alert" class="text-bad" />{{ x.whatsapp.error }}</p> }
        @if (x.whatsapp.status === 'connected') {
          <p class="mt-3 text-sm"><b class="font-medium">{{ x.whatsapp.phone }}</b></p><p class="mt-1 text-sm text-soft">{{ x.whatsapp.mode === 'qr' ? t('Работает как связанное устройство вашего телефона.', 'Works as a linked device of your phone.') : t('Официальный WhatsApp Business API.', 'Official WhatsApp Business API.') }}</p>
          @if (x.whatsapp.mode === 'cloud') {
            <p class="mt-4 text-sm font-medium">{{ t('Webhook для Meta', 'Webhook for Meta') }}</p>
            <div class="mt-2 flex items-center gap-2"><span class="min-w-0 flex-1 truncate text-sm">{{ hook(x) }}</span><ui-copy small [text]="hook(x)" /></div>
            <div class="mt-2 flex items-center gap-2"><span class="min-w-0 flex-1 truncate text-sm">{{ x.whatsapp.verifyToken }}</span><ui-copy small label="Verify token" [text]="x.whatsapp.verifyToken ?? ''" /></div>
            @if (!x.publicUrl?.startsWith('https://')) { <p class="notice notice-warn mt-3">{{ t('Meta присылает сообщения только на адрес в интернете с https. Пока его нет, можно лишь отправлять.', 'Meta delivers messages only to a public https address. Until there is one, you can only send.') }}</p> }
          }
          <button type="button" class="btn btn-danger mt-5" [disabled]="work.on()" (click)="drop('whatsapp')">{{ t('Отключить', 'Disconnect') }}</button>
        } @else if (x.whatsapp.mode === 'qr' && !x.whatsapp.error) {
          @if (x.whatsapp.qr) { <p class="mt-3 text-sm">{{ t('На телефоне: WhatsApp → Настройки → Связанные устройства → Привязка устройства. Наведите камеру на код.', 'On the phone: WhatsApp → Settings → Linked devices → Link a device. Point the camera at the code.') }}</p><img [src]="x.whatsapp.qr" [alt]="t('QR-код WhatsApp', 'WhatsApp QR code')" class="mt-3 w-60 rounded-lg bg-white p-2" /> }
          @else { <p class="mt-4 flex items-center gap-2 text-sm text-soft"><ui-icon name="loader-circle" />{{ t('Получаю код…', 'Getting the code…') }}</p> }
          <button type="button" class="btn mt-4" [disabled]="work.on()" (click)="drop('whatsapp', false)">{{ t('Отмена', 'Cancel') }}</button>
        } @else {
          <div class="segment mt-3" role="group"><button type="button" [attr.aria-pressed]="way() === 'qr'" (click)="way.set('qr')">{{ t('По QR-коду', 'By QR code') }}</button><button type="button" [attr.aria-pressed]="way() === 'cloud'" (click)="way.set('cloud')">Business API</button></div>
          @if (way() === 'qr') {
            <p class="mt-3 text-sm text-soft">{{ t('Подключается за минуту, как WhatsApp Web, к вашему обычному номеру.', 'Takes a minute, like WhatsApp Web, with your regular number.') }}</p>
            <p class="notice notice-warn mt-3"><ui-icon name="triangle-alert" class="text-warn" />{{ t('Это неофициальный способ: WhatsApp может заблокировать номер, особенно за рассылки. Возьмите отдельный рабочий номер.', 'This is an unofficial way: WhatsApp may block the number, especially for bulk messages. Use a separate work number.') }}</p>
            <button type="button" class="btn btn-primary mt-4" [disabled]="work.on()" (click)="qr()"><ui-icon name="qr-code" />{{ t('Показать код', 'Show the code') }}</button>
          } @else {
            <p class="mt-3 text-sm text-soft">{{ t('Официальный способ без риска блокировки. Нужен аккаунт Meta for Developers и адрес ApartEl в интернете.', 'The official way with no risk of a block. Needs a Meta for Developers account and a public ApartEl address.') }} <a class="link" href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started" target="_blank" rel="noopener">{{ t('Инструкция Meta', 'Meta guide') }}</a></p>
            <form class="mt-3 grid gap-3" (ngSubmit)="connectCloud()">
              <label class="field"><span>Phone number ID</span><input class="input" name="phone" [(ngModel)]="cloud.phoneId" inputmode="numeric" required /></label>
              <label class="field"><span>Access token</span><input class="input" type="password" name="ctoken" [(ngModel)]="cloud.token" autocomplete="off" required /></label>
              <label class="field"><span>App secret</span><input class="input" type="password" name="secret" [(ngModel)]="cloud.secret" autocomplete="off" required /></label>
              <button class="btn btn-primary justify-self-start" [disabled]="work.on()">{{ t('Подключить', 'Connect') }}</button></form>
          }
        }
      </section>
    } @else { <ui-wait class="lg:col-span-2" [error]="data.error()" (retry)="data.reload()" /> }`,
})
export class SettingsChats {
  readonly t = inject(Prefs).t;
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly work = busy();
  readonly way = signal<'qr' | 'cloud'>('qr');
  readonly data = live(() => this.api.get<Integrations>('/integrations'), ['settings']);
  readonly bot = computed(() => this.data.data()?.telegram.bot);
  token = '';
  cloud = { phoneId: '', token: '', secret: '' };

  hook(x: Integrations) { return `${x.publicUrl ?? location.origin}/api/webhooks/whatsapp`; }
  async telegram() {
    if (!(await this.work.run(() => this.api.post('/integrations/telegram', { token: this.token.trim() }), this.t('Telegram подключён', 'Telegram connected')))) return;
    this.token = '';
    this.hub.touch('settings');
  }
  test() { void this.work.run(() => this.api.post('/integrations/telegram/test'), this.t('Сообщение отправлено в группу', 'A message was sent to the group')); }
  async qr() { if (await this.work.run(() => this.api.post('/integrations/whatsapp/qr'))) this.hub.touch('settings'); }
  async connectCloud() {
    if (!(await this.work.run(() => this.api.post('/integrations/whatsapp/cloud', { phoneId: this.cloud.phoneId.trim(), token: this.cloud.token.trim(), secret: this.cloud.secret.trim() }), this.t('WhatsApp подключён', 'WhatsApp connected')))) return;
    this.cloud = { phoneId: '', token: '', secret: '' };
    this.hub.touch('settings');
  }
  async drop(what: 'telegram' | 'whatsapp', ask = true) {
    if (ask && !(await this.notes.confirm({ title: `${this.t('Отключить', 'Disconnect')} ${what === 'telegram' ? 'Telegram' : 'WhatsApp'}?`, text: this.t('Переписка останется, новые сообщения приходить не будут.', 'Conversations stay, new messages will not arrive.'), action: this.t('Отключить', 'Disconnect'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete(`/integrations/${what}`))) this.hub.touch('settings');
  }
}
