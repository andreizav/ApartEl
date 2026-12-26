import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api } from '../core/api';
import { Format } from '../core/format';
import { Prefs } from '../core/prefs';
import { Store, live } from '../core/store';
import { Task, TaskType } from '../core/types';
import { Empty, Icon, Page, Wait } from '../ui/kit';
import { IconName } from '../ui/icons';
import { TaskDialog } from './task-dialog';

export const TASK_ICONS: Record<TaskType, IconName> = { cleaning: 'brush-cleaning', maintenance: 'wrench', checkin: 'door-open', inquiry: 'message-circle', other: 'list-checks' };

@Component({
  selector: 'app-tasks',
  imports: [FormsModule, Page, Icon, Empty, Wait, TaskDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page [title]="t('Задачи', 'Tasks')">
      <ng-container tools>
        <div class="segment" role="group">
          <button type="button" [attr.aria-pressed]="scope() === 'active'" (click)="scope.set('active')">{{ t('Текущие', 'Current') }}</button>
          <button type="button" [attr.aria-pressed]="scope() === 'done'" (click)="scope.set('done')">{{ t('Готовые', 'Done') }}</button>
        </div>
        @if (store.manager()) { <button type="button" class="btn btn-primary" (click)="editing.set('new')"><ui-icon name="plus" />{{ t('Задача', 'Task') }}</button> }
      </ng-container>
      @if (tasks.data(); as all) {
        @if (store.manager() && all.length) {
          <div class="mb-4 flex flex-wrap gap-2">
            <select class="input w-auto" [ngModel]="type()" (ngModelChange)="type.set($event)" [attr.aria-label]="t('Вид', 'Type')"><option value="">{{ t('Все виды', 'All types') }}</option>@for (x of types; track x) { <option [value]="x">{{ f.taskType(x) }}</option> }</select>
            <select class="input w-auto" [ngModel]="who()" (ngModelChange)="who.set($event)" [attr.aria-label]="t('Исполнитель', 'Assignee')"><option value="">{{ t('Вся команда', 'Whole team') }}</option><option value="none">{{ t('Не назначены', 'Unassigned') }}</option>@for (m of store.team(); track m.id) { <option [value]="m.id">{{ m.name }}</option> }</select>
          </div>
        }
        <div class="flex flex-col gap-5">
          @for (g of groups(); track g.name) {
            <section>
              <h2 class="mb-2 text-sm font-semibold" [class]="g.late ? 'text-bad' : 'text-soft'">{{ g.name }}</h2>
              <div class="card divide-y divide-line overflow-hidden">
                @for (x of g.list; track x.id) {
                  <button type="button" class="row" (click)="editing.set(x)">
                    <ui-icon [name]="icons[x.type]" class="text-soft" [size]="20" />
                    <span class="min-w-0 flex-1"><span class="block truncate font-medium">{{ x.title }}</span>
                      <span class="block truncate text-sm text-soft">{{ line(x) }}</span></span>
                    <span class="flex shrink-0 flex-col items-end gap-1">
                      @if (x.status === 'in_progress') { <span class="chip chip-accent">{{ f.taskStatus(x.status) }}</span> }
                      @if (scope() === 'active' && (x.priority === 'urgent' || x.priority === 'high')) { <span class="chip chip-bad">{{ f.priority(x.priority) }}</span> }
                      @if (scope() === 'active' && store.manager() && !x.assigneeId) { <span class="chip chip-warn">{{ t('Не назначена', 'Unassigned') }}</span> }
                      @if (x.checklist.length) { <span class="text-xs text-faint">{{ done(x) }}/{{ x.checklist.length }}</span> }
                    </span>
                  </button>
                }
              </div>
            </section>
          } @empty {
            <ui-empty icon="list-checks" [title]="scope() === 'done' ? t('Готовых задач пока нет', 'No finished tasks yet') : t('Задач нет', 'No tasks')"
              [text]="store.manager() ? t('Уборка создаётся сама после каждой брони. Остальное добавьте вручную.', 'Cleaning is created after every booking. Add the rest by hand.') : t('Когда вам назначат работу, она появится здесь.', 'Work assigned to you will appear here.')" />
          }
        </div>
      } @else { <ui-wait [error]="tasks.error()" (retry)="tasks.reload()" /> }
    </ui-page>
    @if (editing(); as x) { <app-task-dialog [task]="x === 'new' ? null : x" (closed)="close()" /> }`,
})
export class Tasks {
  readonly t = inject(Prefs).t;
  readonly f = inject(Format);
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly icons = TASK_ICONS;
  readonly types = Object.keys(TASK_ICONS) as TaskType[];
  readonly taskId = input<string>(undefined, { alias: 'task' });
  readonly scope = signal<'active' | 'done'>('active');
  readonly type = signal('');
  readonly who = signal('');
  readonly editing = signal<Task | 'new' | null>(null);
  readonly tasks = live(() => this.api.get<Task[]>('/tasks', { scope: this.scope() }), ['tasks']);

  readonly groups = computed(() => {
    const list = (this.tasks.data() ?? []).filter((x) => (!this.type() || x.type === this.type()) && (!this.who() || (this.who() === 'none' ? !x.assigneeId : x.assigneeId === this.who())));
    const today = this.store.today();
    const done = this.scope() === 'done';
    const map = new Map<string, { name: string; late: boolean; list: Task[] }>();
    for (const x of list) {
      const iso = done ? x.resolvedAt : x.dueDate;
      const day = iso ? this.f.dayOf(iso) : '';
      const late = !done && Boolean(day) && day < today;
      const key = late ? 'late' : day;
      const name = late ? this.t('Просрочены', 'Overdue') : day ? this.f.relative(day) : this.t('Без срока', 'No date');
      if (!map.has(key)) map.set(key, { name, late, list: [] });
      map.get(key)!.list.push(x);
    }
    return [...map.values()];
  });

  constructor() {
    effect(() => {
      const id = this.taskId();
      const found = id ? this.tasks.data()?.find((x) => x.id === id) : undefined;
      if (found) untracked(() => this.editing.set(found));
    });
  }
  line(x: Task) {
    return [this.store.unit(x.unitId)?.name, this.store.manager() ? this.store.member(x.assigneeId)?.name : null, x.dueDate ? (this.f.dayOf(x.dueDate) < this.store.today() ? this.f.moment(x.dueDate) : this.f.time(x.dueDate)) : null].filter(Boolean).join(' · ') || this.f.taskType(x.type);
  }
  done(x: Task) { return x.checklist.filter((c) => c.done).length; }
  close() {
    this.editing.set(null);
    if (this.taskId()) void this.router.navigate(['/tasks'], { replaceUrl: true });
  }
}
