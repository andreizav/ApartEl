import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { fromLocalInput, toLocalInput } from '../core/dates';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Live, Store } from '../core/store';
import { Photo, Task, TaskStatus, TaskType } from '../core/types';
import { Dialog, Icon } from '../ui/kit';
import { Photos } from './photos';

@Component({
  selector: 'app-task-dialog',
  imports: [FormsModule, Dialog, Icon, Photos],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog [title]="store.manager() ? (task() ? t('Задача', 'Task') : t('Новая задача', 'New task')) : d().title" (closed)="closed.emit()">
      @if (store.manager()) {
        <form id="task" class="grid grid-cols-2 gap-4" (ngSubmit)="save()">
          <label class="field col-span-2"><span>{{ t('Что сделать', 'What to do') }}</span><input class="input" name="title" [ngModel]="d().title" (ngModelChange)="set({ title: $event })" required maxlength="160" [placeholder]="t('Например: починить кран', 'For example: fix the tap')" /></label>
          <label class="field"><span>{{ t('Вид', 'Type') }}</span><select class="input" name="type" [ngModel]="d().type" (ngModelChange)="set({ type: $event })">@for (x of types; track x) { <option [value]="x">{{ f.taskType(x) }}</option> }</select></label>
          <label class="field"><span>{{ t('Важность', 'Priority') }}</span><select class="input" name="priority" [ngModel]="d().priority" (ngModelChange)="set({ priority: $event })">@for (x of priorities; track x) { <option [value]="x">{{ f.priority(x) }}</option> }</select></label>
          <label class="field"><span>{{ t('Объект', 'Property') }}</span><select class="input" name="unit" [ngModel]="d().unitId ?? ''" (ngModelChange)="set({ unitId: $event || null })"><option value="">{{ t('Не указан', 'None') }}</option>
            @for (g of store.groups(); track g.id) { <optgroup [label]="g.name">@for (u of g.units; track u.id) { <option [value]="u.id">{{ u.name }}</option> }</optgroup> }</select></label>
          <label class="field"><span>{{ t('Исполнитель', 'Assignee') }}</span><select class="input" name="who" [ngModel]="d().assigneeId ?? ''" (ngModelChange)="set({ assigneeId: $event || null })"><option value="">{{ t('Не назначен', 'Nobody') }}</option>
            @for (m of store.team(); track m.id) { @if (m.status === 'Active' || m.id === d().assigneeId) { <option [value]="m.id">{{ m.name }}</option> } }</select></label>
          <label class="field"><span>{{ t('Срок', 'Due') }}</span><input class="input" type="datetime-local" name="due" [ngModel]="due()" (ngModelChange)="setDue($event)" /></label>
          <label class="field"><span>{{ t('Оплата за работу', 'Pay for the work') }}, {{ store.ws().defaultCurrency }}</span><input class="input" type="number" name="cost" min="0" step="0.01" inputmode="decimal" [ngModel]="d().cost" (ngModelChange)="set({ cost: $event === null ? null : +$event })" /><span class="hint">{{ t('Станет расходом, когда задача готова', 'Becomes an expense when the task is done') }}</span></label>
          <label class="field col-span-2"><span>{{ t('Подробности', 'Details') }}</span><textarea class="input" name="text" [ngModel]="d().description" (ngModelChange)="set({ description: $event })" maxlength="4000"></textarea></label>
        </form>
      } @else {
        <div class="flex flex-col gap-3 text-sm">
          <div class="flex flex-wrap gap-2"><span class="chip">{{ f.taskType(d().type) }}</span>@if (d().dueDate; as x) { <span class="chip"><ui-icon name="clock" [size]="13" />{{ f.moment(x) }}</span> } @if (d().priority === 'urgent' || d().priority === 'high') { <span class="chip chip-bad">{{ f.priority(d().priority) }}</span> }</div>
          @if (store.unit(d().unitId); as u) {
            <div class="rounded-xl bg-sunken p-4"><p class="font-semibold">{{ u.name }}</p>
              @if (u.officialAddress) { <a class="link mt-1 flex items-center gap-1.5" target="_blank" rel="noopener" [href]="'https://www.openstreetmap.org/search?query=' + enc(u.officialAddress)"><ui-icon name="map-pin" [size]="16" />{{ u.officialAddress }}</a> }
              @if (u.accessCodes) { <p class="mt-1 flex items-center gap-1.5"><ui-icon name="key-round" [size]="16" class="text-soft" />{{ u.accessCodes }}</p> }
              @if (u.wifiSsid) { <p class="mt-1 flex items-center gap-1.5"><ui-icon name="wifi" [size]="16" class="text-soft" />{{ u.wifiSsid }} @if (u.wifiPassword) { / {{ u.wifiPassword }} }</p> }
              @if (u.notes) { <p class="mt-2 whitespace-pre-line text-soft">{{ u.notes }}</p> }</div>
          }
          @if (d().description) { <p class="whitespace-pre-line">{{ d().description }}</p> }
        </div>
      }

      <section class="mt-5">
        <h3 class="h-section">{{ t('Список дел', 'Checklist') }} @if (d().checklist.length) { <span class="text-sm font-medium text-faint">{{ ready() }}/{{ d().checklist.length }}</span> }</h3>
        <ul class="mt-1">
          @for (c of d().checklist; track $index; let i = $index) {
            <li class="flex items-center gap-1"><label class="flex min-h-11 flex-1 cursor-pointer items-center gap-3"><input type="checkbox" [checked]="c.done" (change)="check(i)" /><span [class.text-faint]="c.done" [class.line-through]="c.done">{{ c.text }}</span></label>
              @if (store.manager()) { <button type="button" class="btn btn-quiet btn-sm btn-icon" (click)="set({ checklist: drop(i) })" [attr.aria-label]="t('Убрать', 'Remove') + ': ' + c.text"><ui-icon name="x" [size]="16" /></button> }</li>
          }
        </ul>
        @if (store.manager()) {
          <div class="mt-1 flex gap-2"><input class="input" [(ngModel)]="line" maxlength="200" [placeholder]="t('Добавить пункт', 'Add an item')" [attr.aria-label]="t('Новый пункт', 'New item')" (keydown.enter)="$event.preventDefault(); addLine()" />
            <button type="button" class="btn btn-icon" (click)="addLine()" [attr.aria-label]="t('Добавить', 'Add')"><ui-icon name="plus" /></button></div>
        } @else if (!d().checklist.length) { <p class="text-sm text-soft">{{ t('Пунктов нет', 'No items') }}</p> }
      </section>
      @if (task()) {
        <section class="mt-5"><h3 class="h-section mb-2">{{ t('Фото работы', 'Photos of the work') }}</h3><app-photos [photos]="d().photos" (changed)="photos($event)" /></section>
        <label class="field mt-5"><span>{{ t('Итог работы', 'Result') }}</span><textarea class="input" [ngModel]="d().result" (ngModelChange)="set({ result: $event })" maxlength="2000" [placeholder]="t('Что сделано, что сломано, чего не хватает', 'What was done, what is broken or missing')"></textarea></label>
      }
      <ng-container foot>
        @if (store.manager()) {
          @if (task()) { <button type="button" class="btn btn-danger mr-auto" (click)="remove()" [disabled]="work.on()">{{ t('Удалить', 'Delete') }}</button>
            @if (closedNow()) { <button type="button" class="btn" (click)="save('open')" [disabled]="work.on()">{{ t('Вернуть в работу', 'Reopen') }}</button> } @else { <button type="button" class="btn" (click)="save('resolved')" [disabled]="work.on()"><ui-icon name="check" />{{ t('Готово', 'Done') }}</button> } }
          <button type="submit" form="task" class="btn btn-primary" [disabled]="work.on()">{{ t('Сохранить', 'Save') }}</button>
        } @else {
          @if (d().status === 'open') { <button type="button" class="btn" (click)="save('in_progress')" [disabled]="work.on()"><ui-icon name="play" />{{ t('Начать', 'Start') }}</button> }
          @if (closedNow()) { <button type="button" class="btn" (click)="save('in_progress')" [disabled]="work.on()">{{ t('Вернуть в работу', 'Reopen') }}</button> } @else { <button type="button" class="btn btn-primary" (click)="save('resolved')" [disabled]="work.on()"><ui-icon name="check" />{{ t('Готово', 'Done') }}</button> }
        }
      </ng-container>
    </ui-dialog>`,
})
export class TaskDialog {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly notes = inject(Notes);
  private readonly hub = inject(Live);
  readonly work = busy();
  readonly task = input<Task | null>(null);
  readonly preset = input<Partial<Task>>({});
  readonly closed = output<void>();
  readonly types: TaskType[] = ['cleaning', 'maintenance', 'checkin', 'inquiry', 'other'];
  readonly priorities = ['low', 'normal', 'high', 'urgent'] as const;
  private readonly edits = signal<Partial<Task>>({});
  readonly d = computed<Task>(() => ({
    ...(this.task() ?? { id: '', type: 'other', status: 'open', priority: 'normal', source: 'manual', title: '', description: '', unitId: null, bookingId: null, clientId: null, assigneeId: null, dueDate: null, resolvedAt: null, createdAt: '', cost: null, result: '', auto: false, checklist: [], photos: [], ...this.preset() }),
    ...this.edits(),
  }));
  readonly due = computed(() => toLocalInput(this.d().dueDate, this.store.ws().timezone));
  readonly ready = computed(() => this.d().checklist.filter((c) => c.done).length);
  readonly closedNow = computed(() => ['resolved', 'archived'].includes(this.d().status));
  readonly enc = encodeURIComponent;
  line = '';

  set(p: Partial<Task>) { this.edits.update((e) => ({ ...e, ...p })); }
  setDue(v: string) { this.set({ dueDate: fromLocalInput(v, this.store.ws().timezone) }); }
  drop(i: number) { return this.d().checklist.filter((_, k) => k !== i); }
  addLine() {
    const text = this.line.trim();
    if (text) this.set({ checklist: [...this.d().checklist, { text, done: false }] });
    this.line = '';
  }
  /** Ticks and photos are kept at once: a phone in a cleaner's hand may be closed at any moment. */
  check(i: number) {
    this.set({ checklist: this.d().checklist.map((c, k) => (k === i ? { ...c, done: !c.done } : c)) });
    this.keep({ checklist: this.d().checklist });
  }
  photos(photos: Photo[]) {
    this.set({ photos });
    this.keep({ photos: photos.map((p) => p.ref) });
  }
  private keep(patch: object) {
    if (this.task()) this.api.patch(`/tasks/${this.d().id}`, patch).then(() => this.hub.touch('tasks'), (e: Error) => this.notes.show(e.message, 'bad'));
  }

  async save(status?: TaskStatus) {
    this.addLine();
    const d = this.d();
    if (!d.title.trim()) return this.notes.show(this.t('Напишите, что сделать', 'Write what to do'), 'bad');
    const report = { status: status ?? d.status, checklist: d.checklist, photos: d.photos.map((p) => p.ref), result: d.result };
    const plan = { title: d.title, description: d.description, type: d.type, priority: d.priority, unitId: d.unitId, assigneeId: d.assigneeId, dueDate: d.dueDate, cost: d.cost, bookingId: d.bookingId, clientId: d.clientId };
    const body = this.store.manager() ? { ...report, ...plan } : report;
    if (await this.work.run(() => (this.task() ? this.api.patch(`/tasks/${d.id}`, body) : this.api.post('/tasks', body)), status === 'resolved' ? this.t('Задача выполнена', 'Task done') : this.t('Сохранено', 'Saved'))) this.finish();
  }
  async remove() {
    if (!(await this.notes.confirm({ title: this.t('Удалить задачу?', 'Delete the task?'), text: this.d().title, action: this.t('Удалить', 'Delete'), danger: true }))) return;
    if (await this.work.run(() => this.api.delete(`/tasks/${this.d().id}`), this.t('Удалено', 'Deleted'))) this.finish();
  }
  private finish() {
    this.hub.touch('tasks', 'finance');
    this.closed.emit();
  }
}
