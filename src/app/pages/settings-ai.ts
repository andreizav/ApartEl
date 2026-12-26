import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Preset, Provider, ProviderTest, Workspace } from '../core/types';
import { Dialog, Icon, Wait } from '../ui/kit';

@Component({
  selector: 'app-settings-ai',
  imports: [FormsModule, Icon, Dialog, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex max-w-3xl flex-col gap-8' },
  template: `
    <section>
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 class="h-section">{{ t('Модели', 'Models') }}</h2><button type="button" class="btn btn-primary" (click)="add()"><ui-icon name="plus" />{{ t('Добавить', 'Add') }}</button></div>
      <p class="mb-3 text-sm text-soft">{{ t('Работает первая доступная сверху. Если она не отвечает, запрос уходит следующей.', 'The first one available from the top is used. If it does not answer, the next one takes over.') }}</p>
      @if (data.data(); as x) {
        <ul class="card divide-y divide-line">
          @for (p of x.providers; track p.id; let i = $index; let last = $last) {
            <li class="flex items-center gap-2 pr-3">
              @if (x.providers.length > 1) { <span class="flex flex-col pl-1"><button type="button" class="btn btn-quiet btn-icon !min-h-7" [disabled]="i === 0 || work.on()" (click)="shift(i, -1)" [attr.aria-label]="t('Выше', 'Up') + ': ' + p.name"><ui-icon name="chevron-up" [size]="16" /></button><button type="button" class="btn btn-quiet btn-icon !min-h-7" [disabled]="last || work.on()" (click)="shift(i, 1)" [attr.aria-label]="t('Ниже', 'Down') + ': ' + p.name"><ui-icon name="chevron-down" [size]="16" /></button></span> }
              <button type="button" class="row min-w-0 flex-1" [class.!pl-1]="x.providers.length > 1" [class.opacity-60]="!p.enabled" (click)="open(p)">
                <ui-icon [name]="p.kind === 'local' ? 'cpu' : 'cloud'" [size]="20" class="text-soft" />
                <span class="min-w-0 flex-1"><span class="block truncate font-medium">{{ p.kind === 'local' && p.name === 'Локальная модель' ? t('Локальная модель', 'Local model') : p.name }}</span>
                  <span class="block truncate text-[13px] text-soft">{{ p.model ? short(p.model) : t('Модель выбирается сама', 'Model chosen automatically') }}@if (p.usage?.calls) { · {{ prefs.plural(p.usage!.calls, ['запрос', 'запроса', 'запросов'], ['request', 'requests']) }} {{ t('за месяц', 'this month') }}, ~{{ seconds(p.usage!.averageMs) }} {{ t('с', 's') }} }</span></span>
                @if (!p.enabled) { <span class="chip">{{ t('Выключена', 'Off') }}</span> } @else if (p.lastError) { <span class="chip chip-bad">{{ t('Не отвечает', 'Not answering') }}</span> } @else if (p.lastOkAt) { <span class="chip chip-good">{{ t('Работает', 'Works') }}</span> } @else { <span class="chip">{{ t('Не проверена', 'Not checked') }}</span> }
              </button>
              <button type="button" class="btn btn-sm" [disabled]="testing() !== null" (click)="test(p)">@if (testing() === p.id) { <ui-icon name="loader-circle" [size]="16" /> }{{ t('Проверить', 'Check') }}</button>
            </li>
          }
        </ul>
      } @else { <ui-wait [error]="data.error()" (retry)="data.reload()" /> }
      <label class="mt-3 flex min-h-11 cursor-pointer items-start gap-3 text-sm"><input type="checkbox" class="mt-0.5" [checked]="store.ws().aiLocalOnly" (change)="patch({ aiLocalOnly: !store.ws().aiLocalOnly })" /><span>{{ t('Только локальная модель', 'Local model only') }}<span class="block text-soft">{{ t('Данные гостей и документы не уходят в облачные сервисы', 'Guest data and documents are not sent to cloud services') }}</span></span></label>
    </section>

    <section>
      <h2 class="h-section">{{ t('Ответы гостям', 'Guest replies') }}</h2>
      <fieldset class="mt-2 flex flex-col"><legend class="sr-only">{{ t('Ответы гостям', 'Guest replies') }}</legend>
        @for (m of modes; track m.id) { <label class="flex min-h-12 cursor-pointer items-start gap-3 py-2 text-sm"><input type="radio" name="mode" class="mt-0.5" [value]="m.id" [checked]="store.ws().replyMode === m.id" (change)="patch({ replyMode: m.id })" /><span><b class="font-medium">{{ t(m.ru, m.en) }}</b><span class="block text-soft">{{ t(m.ruText, m.enText) }}</span></span></label> }</fieldset>
      <form class="mt-3 flex flex-col gap-3" (ngSubmit)="patch({ aiSystemPrompt: tone })"><label class="field"><span>{{ t('Как отвечать', 'How to reply') }}</span><textarea class="input" name="tone" [(ngModel)]="tone" maxlength="2000" [placeholder]="t('Например: на «вы», коротко, предлагать трансфер', 'For example: formal, short, offer a transfer')"></textarea></label>@if (tone !== store.ws().aiSystemPrompt) { <button class="btn btn-primary self-start" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button> }</form>
    </section>
    <section><h2 class="h-section">{{ t('Где работает ИИ', 'Where AI works') }}</h2>
      <ul class="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm text-soft">@for (x of uses(); track x) { <li>{{ x }}</li> }</ul></section>

    @if (editing(); as e) {
      <ui-dialog [title]="e.id ? e.name : t('Новая модель', 'New model')" (closed)="editing.set(null)">
        <form id="model" class="grid gap-4" (ngSubmit)="save()">
          @if (!e.id) {
            <label class="field"><span>{{ t('Сервис', 'Service') }}</span><select class="input" name="kind" [ngModel]="d.kind" (ngModelChange)="kind($event)">@for (p of data.data()?.presets ?? []; track p.kind) { <option [value]="p.kind">{{ presetName(p) }}</option> }</select></label>
          }
          @if (own()) { <label class="field"><span>{{ t('Адрес сервера', 'Server address') }}</span><input class="input" name="url" [(ngModel)]="d.baseUrl" maxlength="300" placeholder="http://192.168.1.10:11434/v1" required /><span class="hint">{{ t('Любой сервер с API как у OpenAI: Ollama, LM Studio, vLLM', 'Any server with an OpenAI-style API: Ollama, LM Studio, vLLM') }}</span></label> }
          <label class="field"><span>{{ t('Ключ API', 'API key') }} @if (own()) { ({{ t('если нужен', 'if needed') }}) }</span><input class="input" type="password" name="key" [(ngModel)]="d.apiKey" maxlength="400" autocomplete="off" [placeholder]="e.hasKey ? t('Ключ сохранён, вставьте новый для замены', 'Key saved, paste a new one to replace it') : ''" />
            <span class="hint">@if (preset()?.keyUrl; as url) { <a class="link" [href]="url" target="_blank" rel="noopener">{{ t('Получить ключ', 'Get a key') }}</a>. }{{ t('Ключ хранится в зашифрованном виде и больше не показывается.', 'The key is stored encrypted and is not shown again.') }}</span></label>
          @if (e.id) {
            <label class="field"><span>{{ t('Модель', 'Model') }}</span>
              @if (models().length) { <select class="input" name="model" [(ngModel)]="d.model"><option value="">{{ t('Выбирать самой', 'Automatic') }}@if (auto()) { ({{ short(auto()!) }}) }</option>@for (m of models(); track m.id) { <option [value]="m.id">{{ short(m.name || m.id) }}{{ m.vision ? t(' · видит фото', ' · sees photos') : '' }}</option> }</select> }
              @else { <input class="input" name="model" [(ngModel)]="d.model" [placeholder]="t('Выбирать самой', 'Automatic')" maxlength="300" /> }</label>
            <label class="flex min-h-10 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" name="on" [(ngModel)]="d.enabled" />{{ t('Включена', 'On') }}</label>
            @if (e.lastError) { <p class="notice notice-bad"><ui-icon name="circle-alert" class="text-bad" /><span class="min-w-0 break-words">{{ explain(e.lastError) }}</span></p> }
          }
        </form>
        <ng-container foot>
          @if (e.id) { <button type="button" class="btn btn-danger mr-auto" [disabled]="work.on()" (click)="remove(e)">{{ t('Удалить', 'Delete') }}</button> }
          <button type="submit" form="model" class="btn btn-primary" [disabled]="work.on()">@if (work.on()) { <ui-icon name="loader-circle" /> }{{ e.id ? t('Сохранить', 'Save') : t('Подключить', 'Connect') }}</button>
        </ng-container>
      </ui-dialog>
    }`,
})
export class SettingsAi {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly work = busy();
  readonly data = live(() => this.api.get<{ providers: Provider[]; presets: Preset[] }>('/ai/providers'), ['ai']);
  readonly testing = signal<string | null>(null);
  readonly editing = signal<(Partial<Provider> & { id: string; name: string }) | null>(null);
  readonly models = signal<ProviderTest['models']>([]);
  readonly auto = signal<string | null>(null);
  tone = this.store.ws().aiSystemPrompt;
  d = { kind: 'gemini', baseUrl: '', apiKey: '', model: '', enabled: true };
  readonly modes = [
    { id: 'off' as const, ru: 'Отвечаю сам', en: 'I reply myself', ruText: 'ИИ помогает по кнопке в переписке', enText: 'AI helps when you press the button in a chat' },
    { id: 'draft' as const, ru: 'Готовить черновик', en: 'Prepare a draft', ruText: 'На каждое сообщение гостя появляется готовый ответ, отправляете вы', enText: 'Every guest message gets a ready reply, you send it' },
    { id: 'auto' as const, ru: 'Отвечать автоматически', en: 'Reply automatically', ruText: 'ИИ отвечает сам. Деньги, жалобы и всё неясное остаётся вам черновиком', enText: 'AI replies itself. Money, complaints and anything unclear stay with you as a draft' },
  ];
  readonly uses = computed(() => [
    this.t('Ответы гостям на их языке и перевод переписки', 'Replies to guests in their language and chat translation'), this.t('Чтение документов, сканов и фото при загрузке файлов', 'Reading documents, scans and photos during file import'),
    this.t('Расход по фото чека', 'An expense from a receipt photo'), this.t('Описание объекта для объявления', 'Property descriptions for listings'), this.t('Ассистент: вопросы по данным, подготовка броней и задач', 'The assistant: questions about your data, preparing bookings and tasks'),
  ]);

  constructor() {
    // A model nobody has tried yet is checked when its owner opens this page.
    let tried = false;
    effect(() => {
      const fresh = this.data.data()?.providers.find((p) => p.enabled && !p.lastOkAt && !p.lastError);
      if (!fresh || tried) return;
      tried = true;
      untracked(() => void this.api.post(`/ai/providers/${fresh.id}/test`).then(() => this.hub.touch('ai'), () => undefined));
    });
  }

  own() { return ['local', 'custom'].includes(this.d.kind); }
  preset() { return this.data.data()?.presets.find((p) => p.kind === this.d.kind); }
  presetName(p: Preset) { return p.kind === 'local' ? this.t('Локальная модель', 'Local model') : p.kind === 'custom' ? this.t('Другой сервер', 'Another server') : p.name; }
  short(m: string) { return m.replace(/^models\//, '').split('/').at(-1)!; }
  seconds(ms: number) { return this.f.number(Math.round(ms / 100) / 10); }
  explain(e: string) {
    if (/^(401|403)/.test(e)) return this.t('Сервер просит ключ или не принимает его.', 'The server asks for a key or rejects it.') + ` (${e.slice(0, 120)})`;
    if (/fetch failed|ECONNREFUSED|ENOTFOUND|timeout|aborted/i.test(e)) return this.t('Сервер не отвечает. Проверьте, что он запущен и доступен с этого компьютера.', 'The server does not answer. Check that it is running and reachable.');
    return e;
  }

  add() {
    this.d = { kind: 'gemini', baseUrl: '', apiKey: '', model: '', enabled: true };
    this.editing.set({ id: '', name: '' });
  }
  kind(kind: string) { this.d = { ...this.d, kind, baseUrl: this.data.data()?.presets.find((p) => p.kind === kind)?.baseUrl ?? '' }; }
  open(p: Provider) {
    this.d = { kind: p.kind, baseUrl: p.baseUrl, apiKey: '', model: p.model, enabled: p.enabled };
    this.models.set([]);
    this.auto.set(null);
    this.editing.set(p);
    void this.api.post<ProviderTest>(`/ai/providers/${p.id}/test`).then((r) => { this.models.set(r.models); this.auto.set(r.auto); if (this.editing()?.id === p.id) this.editing.set(r.provider); }, () => undefined);
  }
  async save() {
    const e = this.editing()!;
    const r = await this.work.run(async () => {
      if (!e.id) return this.api.post<ProviderTest>('/ai/providers', { kind: this.d.kind, ...(this.own() ? { baseUrl: this.d.baseUrl } : {}), ...(this.d.apiKey ? { apiKey: this.d.apiKey.trim() } : {}) });
      await this.api.patch(`/ai/providers/${e.id}`, { model: this.d.model, enabled: this.d.enabled, ...(this.own() ? { baseUrl: this.d.baseUrl } : {}), ...(this.d.apiKey ? { apiKey: this.d.apiKey.trim() } : {}) });
      return this.d.enabled ? this.api.post<ProviderTest>(`/ai/providers/${e.id}/test`) : null;
    });
    if (r === undefined) return;
    this.editing.set(null);
    if (r) this.tell(r); else this.notes.show(this.t('Сохранено', 'Saved'));
    this.hub.touch('ai');
  }
  private tell(r: ProviderTest) {
    if (r.ok) this.notes.show(`${r.provider.name}: ${this.t('отвечает', 'works')}${r.provider.model || r.auto ? `, ${this.short(r.provider.model || r.auto!)}` : ''}`);
    else this.notes.show(`${r.provider.name}: ${this.explain(r.error ?? '')}`, 'bad');
  }
  async test(p: Provider) {
    this.testing.set(p.id);
    const r = await this.work.run(() => this.api.post<ProviderTest>(`/ai/providers/${p.id}/test`));
    this.testing.set(null);
    if (r) this.tell(r);
    this.hub.touch('ai');
  }
  async shift(i: number, by: number) {
    const ids = this.data.data()!.providers.map((p) => p.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    if (await this.work.run(() => this.api.post('/ai/providers/order', { ids }))) this.hub.touch('ai');
  }
  async remove(p: { id: string; name: string }) {
    if (!(await this.notes.confirm({ title: `${this.t('Удалить', 'Delete')}: ${p.name}?`, action: this.t('Удалить', 'Delete'), danger: true }))) return;
    if (!(await this.work.run(() => this.api.delete(`/ai/providers/${p.id}`)))) return;
    this.editing.set(null);
    this.hub.touch('ai');
  }
  async patch(p: Partial<Workspace>) { if (await this.work.run(() => this.api.patch('/workspace', p), this.t('Сохранено', 'Saved'))) await this.store.load(); }
}
