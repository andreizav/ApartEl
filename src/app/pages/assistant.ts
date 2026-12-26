import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store } from '../core/store';
import { AssistantAction, AssistantLine } from '../core/types';
import { Icon, Wait } from '../ui/kit';

@Component({
  selector: 'app-assistant',
  imports: [FormsModule, RouterLink, Icon, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex h-[calc(100dvh-3.5rem-3.75rem-env(safe-area-inset-bottom))] flex-col lg:h-dvh">
      <header class="flex min-h-14 items-center gap-3 border-b border-line bg-surface px-4"><h1 class="text-lg font-semibold">{{ t('Ассистент', 'Assistant') }}</h1>
        @if (store.boot()?.ai?.name; as n) { <span class="truncate text-[13px] text-faint">{{ n }}</span> }
        @if (lines()?.length) { <button type="button" class="btn btn-quiet btn-sm ml-auto" (click)="clear()">{{ t('Очистить', 'Clear') }}</button> }</header>
      <div #scroll class="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        <div class="mx-auto flex max-w-3xl flex-col gap-5">
          @if (lines(); as list) {
            @if (!list.length && !asking()) {
              <div class="py-6"><p class="text-lg font-semibold">{{ t('Спросите о своих квартирах, гостях и деньгах', 'Ask about your apartments, guests and money') }}</p>
                <p class="mt-1 max-w-[60ch] text-sm text-soft">{{ t('Ассистент смотрит в ваши данные и может подготовить бронь, задачу, расход или сообщение. Изменения сохраняются только после вашего подтверждения.', 'The assistant looks into your data and can prepare a booking, a task, an expense or a message. Changes are saved only after you confirm them.') }}</p>
                <div class="mt-4 flex flex-col items-start gap-2">@for (x of ideas(); track x) { <button type="button" class="btn h-auto whitespace-normal py-2 text-left" [disabled]="!configured()" (click)="ask(x)">{{ x }}</button> }</div></div>
            }
            @for (m of list; track m.id) {
              @if (m.role === 'user') { <p class="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-[15px]">{{ m.text }}</p> }
              @else {
                <div class="flex min-w-0 flex-col gap-3">
                  @if (m.text) { <div class="flex flex-col gap-2 text-[15px] leading-relaxed">@for (b of blocks(m.text); track $index) {
                      @if (b.table) { <div class="overflow-x-auto"><table class="text-sm"><tbody class="divide-y divide-line">@for (r of b.table; track $index; let first = $first) { <tr [class.font-semibold]="first">@for (x of r; track $index) { <td class="py-1.5 pr-5 align-top">{{ x }}</td> }</tr> }</tbody></table></div> }
                      @else if (b.list) { <ul class="list-disc pl-5">@for (x of b.list; track $index) { <li>@for (s of parts(x); track $index) { @if (s.bold) { <b class="font-semibold">{{ s.text }}</b> } @else { <span>{{ s.text }}</span> } }</li> }</ul> }
                      @else { <p class="whitespace-pre-wrap">@for (s of parts(b.text ?? ''); track $index) { @if (s.bold) { <b class="font-semibold">{{ s.text }}</b> } @else { <span>{{ s.text }}</span> } }</p> } }</div> }
                  @for (a of m.actions; track a.id) {
                    <div class="card max-w-xl p-4"><p class="font-semibold">{{ a.title }}</p>
                      <ul class="mt-1 text-sm text-soft">@for (l of a.lines; track $index) { <li class="whitespace-pre-wrap">{{ l }}</li> }</ul>
                      @if (a.status === 'pending') { <div class="mt-3 flex gap-2"><button type="button" class="btn btn-primary" [disabled]="work.on()" (click)="decide(m, a, true)"><ui-icon name="check" />{{ t('Подтвердить', 'Confirm') }}</button><button type="button" class="btn" [disabled]="work.on()" (click)="decide(m, a, false)">{{ t('Не надо', 'Dismiss') }}</button></div> }
                      @else { <p class="mt-3 flex items-center gap-1.5 text-sm font-medium" [class]="a.status === 'done' ? 'text-good' : a.status === 'failed' ? 'text-bad' : 'text-faint'"><ui-icon [name]="a.status === 'done' ? 'circle-check' : a.status === 'failed' ? 'circle-alert' : 'x'" [size]="16" />{{ a.status === 'done' ? t('Выполнено', 'Done') : a.status === 'failed' ? (a.error || t('Не получилось', 'Failed')) : t('Отклонено', 'Dismissed') }}</p> }</div>
                  }
                  @if (m.sources.length) { <p class="text-[13px] text-faint">{{ t('По данным', 'Based on') }}: @for (s of from(m.sources); track s.link) { <a class="link ml-1" [routerLink]="s.link">{{ s.text }}</a> }</p> }
                </div>
              }
            }
            @if (asking(); as q) { <p class="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-[15px]">{{ q }}</p><p class="flex items-center gap-2 text-sm text-soft" role="status"><ui-icon name="loader-circle" />{{ t('Смотрю в данные', 'Looking at the data') }}</p> }
          } @else { <ui-wait [error]="error()" (retry)="load()" /> }
        </div>
      </div>
      <footer class="border-t border-line bg-surface px-4 py-3">
        @if (configured()) {
          <form class="mx-auto flex max-w-3xl items-end gap-2" (ngSubmit)="ask(text)"><textarea class="input !max-h-40 !min-h-[2.75rem] resize-none" name="q" rows="1" [(ngModel)]="text" maxlength="4000" (keydown)="key($event)" [placeholder]="t('Например: кто заезжает завтра?', 'For example: who arrives tomorrow?')" [attr.aria-label]="t('Вопрос', 'Question')"></textarea>
            <button class="btn btn-primary btn-icon" [disabled]="work.on()" [attr.aria-label]="t('Спросить', 'Ask')"><ui-icon name="send" /></button></form>
        } @else { <p class="mx-auto max-w-3xl text-sm text-soft">{{ t('Все модели выключены.', 'All models are off.') }} @if (store.owner()) { <a class="link" routerLink="/settings" [queryParams]="{ tab: 'ai' }">{{ t('Включить модель', 'Turn a model on') }}</a> }</p> }
      </footer>
    </div>`,
})
export class Assistant {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  readonly work = busy();
  readonly lines = signal<AssistantLine[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly asking = signal<string | null>(null);
  readonly configured = computed(() => Boolean(this.store.boot()?.ai.configured));
  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');
  text = '';
  readonly ideas = computed(() => [
    this.t('Кто заезжает и выезжает на этой неделе?', 'Who arrives and leaves this week?'), this.t('Какая квартира принесла больше всего прибыли в этом году?', 'Which apartment made the most profit this year?'),
    this.t('Какие ночи свободны в ближайшие две недели?', 'Which nights are free in the next two weeks?'), this.t('Поставь уборку на завтра в 12:00', 'Schedule a cleaning for tomorrow at 12:00'),
  ]);

  constructor() {
    void this.load();
    effect(() => {
      this.lines();
      this.asking();
      setTimeout(() => this.scroll().nativeElement.scrollTo({ top: this.scroll().nativeElement.scrollHeight }));
    });
  }
  async load() {
    this.error.set(null);
    try { this.lines.set(await this.api.get<AssistantLine[]>('/ai/assistant')); } catch (e) { this.error.set((e as Error).message); }
  }
  key(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    void this.ask(this.text);
  }
  async ask(text: string) {
    if (!text.trim() || this.work.on()) return;
    this.text = '';
    this.asking.set(text);
    const r = await this.work.run(() => this.api.post<{ question: AssistantLine; answer: AssistantLine }>('/ai/assistant', { text }));
    this.asking.set(null);
    if (r) this.lines.update((l) => [...(l ?? []), r.question, r.answer]);
    else this.text = text;
  }
  async decide(m: AssistantLine, a: AssistantAction, accept: boolean) {
    await this.work.run(() => this.api.post(`/ai/assistant/${m.id}/${a.id}`, { accept }));
    await this.load();
    if (accept) this.hub.touch('bookings', 'tasks', 'finance', 'inventory', 'inbox');
  }
  async clear() {
    if (!(await this.notes.confirm({ title: this.t('Очистить разговор?', 'Clear the conversation?'), action: this.t('Очистить', 'Clear'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete('/ai/assistant'))) this.lines.set([]);
  }

  /** Where the person can check the answer. */
  from(names: string[]): { link: string; text: string }[] {
    const places: Record<string, [string, string, string]> = {
      properties: ['/properties', 'Объекты', 'Properties'], bookings: ['/calendar', 'Календарь', 'Calendar'], availability: ['/calendar', 'Календарь', 'Calendar'],
      finance: ['/finance', 'Финансы', 'Finance'], tasks: ['/tasks', 'Задачи', 'Tasks'], stock: ['/inventory', 'Инвентарь', 'Inventory'], people: ['/guests', 'Гости', 'Guests'],
    };
    const known = names.flatMap((n) => (places[n] ? [places[n]] : []));
    return known.filter((x, i) => known.findIndex((y) => y[0] === x[0]) === i).map(([link, ru, en]) => ({ link, text: this.t(ru, en) }));
  }

  /** Models answer in light Markdown: paragraphs, lists, tables and bold. */
  blocks(text: string): { text?: string; list?: string[]; table?: string[][] }[] {
    const out: { text?: string; list?: string[]; table?: string[][] }[] = [];
    for (const raw of text.split('\n')) {
      const line = raw.replace(/^#+\s*/, '');
      const last = out.at(-1);
      const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
      if (/^\s*\|.*\|\s*$/.test(line)) {
        const cells = line.trim().slice(1, -1).split('|').map((x) => x.replace(/\*\*/g, '').trim());
        if (cells.every((x) => /^:?-+:?$/.test(x))) continue;
        if (last?.table) last.table.push(cells); else out.push({ table: [cells] });
      } else if (item) {
        if (last?.list) last.list.push(item[1]); else out.push({ list: [item[1]] });
      } else if (!line.trim()) out.push({ text: '' });
      else if (last?.text) last.text += `\n${line}`;
      else out.push({ text: line });
    }
    return out.filter((b) => b.list || b.table || b.text);
  }
  parts(text: string) {
    return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((x) => (x.startsWith('**') ? { bold: true, text: x.slice(2, -2) } : { bold: false, text: x }));
  }
}
