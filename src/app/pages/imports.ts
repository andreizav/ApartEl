import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store, live } from '../core/store';
import { Entity, ImportJob } from '../core/types';
import { Files, Icon, Menu, Page, Wait } from '../ui/kit';
import { IconName } from '../ui/icons';

export const ENTITIES: Entity[] = ['bookings', 'units', 'transactions', 'plans', 'categories', 'rates', 'clients', 'inventory', 'staff'];
export const importError = (e: string | null, lang: string): string => {
  if (!e) return '';
  try { return (JSON.parse(e) as [string, string])[lang === 'en' ? 1 : 0]; } catch { return e; }
};

@Component({
  selector: 'app-imports',
  imports: [RouterLink, Page, Icon, Files, Menu, Wait],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Загрузка файлов', 'File import')" [note]="t('Таблицы, документы и фото, которые остались от ручного учёта. Журналы расходов, иерархии объектов и статей, курсы, P&L, сводные таблицы, шахматки. Система разложит их по разделам, а вы проверите перед сохранением.', 'Spreadsheets, documents and photos from your manual records: cash journals, lists of properties and items, rates, P&L, pivot tables, occupancy charts. The system sorts them, and you check before saving.')">
      <div class="mb-8 flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors" [class]="over() ? 'border-accent bg-accent/5' : 'border-line bg-surface'"
        (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="drop($event)">
        <ui-icon name="file-up" [size]="32" class="text-accent-ink" />
        <p class="font-medium">{{ t('Перетащите файлы сюда', 'Drop files here') }}</p>
        <ui-files look="btn-primary" multiple [accept]="accept" [disabled]="work.on()" (picked)="upload($event)">@if (work.on()) { <ui-icon name="loader-circle" /> }{{ t('Выбрать файлы', 'Choose files') }}</ui-files>
        <p class="text-[13px] text-soft">{{ t('Excel, Word, PDF, CSV, RTF, OpenDocument, текст, фото и сканы. До 20 файлов по 20 МБ.', 'Excel, Word, PDF, CSV, RTF, OpenDocument, text, photos and scans. Up to 20 files, 20 MB each.') }}</p>
        @if (!store.boot()?.ai?.configured) { <p class="text-[13px] text-warn">{{ t('Модель ИИ выключена: таблицы прочитаются, а документы со свободным текстом и фото нет.', 'The AI model is off: spreadsheets will be read, but free text and photos will not.') }}</p> }
      </div>
      @if (jobs.data(); as list) {
        @if (list.length) {
          <h2 class="h-section mb-2">{{ t('Загруженные файлы', 'Loaded files') }}</h2>
          <div class="card divide-y divide-line">
            @for (j of list; track j.id) {
              <div class="flex items-center gap-1 pr-2">
                <a class="row min-w-0 flex-1" [routerLink]="['/imports', j.id]">
                  <ui-icon [name]="icon(j)" [size]="22" class="text-soft" />
                  <span class="min-w-0 flex-1"><span class="block truncate font-medium">{{ j.fileName }}</span><span class="block truncate text-[13px]" [class]="j.status === 'failed' ? 'text-bad' : 'text-soft'">{{ line(j) }}</span>
                    @if (j.status === 'reading') { <span class="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunken"><span class="block h-full rounded-full bg-accent transition-[width]" [style.width.%]="j.progress"></span></span> }</span>
                  @if (j.status === 'review') { <span class="chip chip-accent">{{ t('Проверить', 'Review') }}</span> }
                  @if (j.status === 'done') { <span class="chip chip-good">{{ t('Сохранено', 'Saved') }}</span> }
                </a>
                @if (j.status !== 'done' && j.status !== 'saving') { <ui-menu small><button type="button" class="btn btn-quiet justify-start !text-bad" (click)="remove(j)"><ui-icon name="trash-2" />{{ t('Убрать из списка', 'Remove from the list') }}</button></ui-menu> }
              </div>
            }
          </div>
        }
      } @else { <ui-wait [error]="jobs.error()" (retry)="jobs.reload()" /> }
    </ui-page>`,
})
export class Imports {
  readonly prefs = inject(Prefs);
  readonly t = this.prefs.t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly hub = inject(Live);
  private readonly notes = inject(Notes);
  private readonly router = inject(Router);
  readonly work = busy();
  readonly over = signal(false);
  readonly accept = '.xlsx,.xls,.xlsm,.ods,.csv,.tsv,.docx,.doc,.odt,.rtf,.pdf,.txt,.md,.html,.json,image/*';
  readonly jobs = live(() => this.api.get<ImportJob[]>('/imports'), ['imports']);

  drop(e: DragEvent) {
    e.preventDefault();
    this.over.set(false);
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) void this.upload(files);
  }
  async upload(files: File[]) {
    if (files.length > 20) return this.notes.show(this.t('За один раз можно загрузить до 20 файлов', 'Up to 20 files at a time'), 'bad');
    const jobs = await this.work.run(() => this.api.upload<ImportJob[]>('/imports', files, {}, 'files'));
    if (!jobs) return;
    if (jobs.length === 1) void this.router.navigate(['/imports', jobs[0].id]);
    else this.hub.touch('imports');
  }
  icon(j: ImportJob): IconName {
    return j.status === 'queued' || j.status === 'reading' || j.status === 'saving' ? 'loader-circle' : /\.(xlsx?|xlsm|ods|csv|tsv)$/i.test(j.fileName) ? 'file-spreadsheet' : /\.(jpe?g|png|webp|heic)$/i.test(j.fileName) ? 'image' : 'file-text';
  }
  line(j: ImportJob) {
    const when = this.f.when(j.createdAt);
    if (j.status === 'failed') return importError(j.error, this.prefs.lang());
    if (j.status === 'queued') return this.t('Ждёт очереди', 'Waiting');
    if (j.status === 'reading') return this.t('Читаю', 'Reading');
    if (j.status === 'undone') return `${when} · ${this.t('загрузка отменена', 'import undone')}`;
    const found = ENTITIES.filter((e) => j.counts[e]).map((e) => `${this.f.entity(e).toLowerCase()}: ${j.status === 'done' ? (j.summary?.created[e] ?? 0) : j.counts[e]!.total}`);
    return [when, ...found].join(' · ');
  }
  async remove(j: ImportJob) {
    if (await this.work.run(() => this.api.delete(`/imports/${j.id}`))) this.hub.touch('imports');
  }
}
