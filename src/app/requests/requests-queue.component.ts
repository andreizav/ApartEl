import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import {
  PortfolioService,
  RequestPriority,
  RequestStatus,
  RequestType,
  ServiceRequest,
} from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';
import { toDateInput } from '../shared/initials.util';

@Component({
  selector: 'app-requests-queue',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <!-- Filter Bar -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            @for (st of statusFilters; track st.id) {
              <button
                type="button"
                (click)="statusFilter.set(st.id)"
                class="px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors"
                [class.bg-slate-900]="statusFilter() === st.id"
                [class.dark:bg-white]="statusFilter() === st.id"
                [class.text-white]="statusFilter() === st.id"
                [class.dark:text-slate-900]="statusFilter() === st.id"
                [class.text-slate-500]="statusFilter() !== st.id"
              >
                {{ i18n.t(st.labelKey) }}
              </button>
            }
          </div>

          <select
            [ngModel]="typeFilter()"
            (ngModelChange)="typeFilter.set($event)"
            class="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="all">{{ i18n.t('all') }}</option>
            <option value="inquiry">{{ i18n.t('inquiry') }}</option>
            <option value="cleaning">{{ i18n.t('cleaning') }}</option>
            <option value="maintenance">{{ i18n.t('maintenance') }}</option>
            <option value="checkin">{{ i18n.t('checkin') }}</option>
            <option value="other">{{ i18n.t('other') }}</option>
          </select>

          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            [placeholder]="i18n.t('search')"
            class="h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white w-44"
          />
        </div>

        <button
          type="button"
          (click)="openCreate()"
          class="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 flex items-center gap-1.5"
        >
          <span class="material-symbols-outlined text-[16px]">add</span>
          {{ i18n.t('newRequest') }}
        </button>
      </div>

      <!-- Queue List -->
      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        @for (req of filteredRequests(); track req.id) {
          <div class="p-4 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
            <div class="flex items-start gap-3 flex-1 min-w-0">
              <button
                type="button"
                (click)="cycleStatus(req)"
                class="mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors"
                [class.border-slate-300]="req.status === 'open'"
                [class.dark:border-slate-600]="req.status === 'open'"
                [class.border-blue-500]="req.status === 'in_progress'"
                [class.bg-blue-500/15]="req.status === 'in_progress'"
                [class.border-emerald-500]="req.status === 'resolved'"
                [class.bg-emerald-500]="req.status === 'resolved'"
                [class.text-white]="req.status === 'resolved'"
                [title]="req.status"
              >
                @if (req.status === 'resolved') {
                  <span class="material-symbols-outlined text-[13px]">check</span>
                } @else if (req.status === 'in_progress') {
                  <span class="w-2 h-2 rounded-full bg-blue-500"></span>
                }
              </button>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    class="text-sm font-semibold text-slate-900 dark:text-white"
                    [class.line-through]="req.status === 'resolved'"
                    [class.opacity-60]="req.status === 'resolved'"
                  >
                    {{ req.title }}
                  </span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {{ i18n.t(req.type) }}
                  </span>
                  <span
                    class="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                    [class.bg-rose-50]="req.priority === 'urgent'"
                    [class.dark:bg-rose-950]="req.priority === 'urgent'"
                    [class.text-rose-700]="req.priority === 'urgent'"
                    [class.dark:text-rose-300]="req.priority === 'urgent'"
                    [class.bg-amber-50]="req.priority === 'high'"
                    [class.dark:bg-amber-950]="req.priority === 'high'"
                    [class.text-amber-700]="req.priority === 'high'"
                    [class.dark:text-amber-300]="req.priority === 'high'"
                    [class.bg-slate-100]="req.priority === 'normal' || req.priority === 'low'"
                    [class.dark:bg-slate-800]="req.priority === 'normal' || req.priority === 'low'"
                    [class.text-slate-500]="req.priority === 'normal' || req.priority === 'low'"
                  >
                    {{ i18n.t(req.priority) }}
                  </span>
                </div>

                @if (req.description) {
                  <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{{ req.description }}</p>
                }

                <div class="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-slate-400">
                  @if (portfolio.getUnitName(req.unitId)) {
                    <span class="flex items-center gap-1">
                      <span class="material-symbols-outlined text-[13px]">domain</span>
                      {{ portfolio.getUnitName(req.unitId) }}
                    </span>
                  }
                  @if (req.clientId && portfolio.getClientName(req.clientId)) {
                    <button
                      type="button"
                      (click)="openClient.emit(req.clientId!)"
                      class="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <span class="material-symbols-outlined text-[13px]">person</span>
                      {{ portfolio.getClientName(req.clientId) }}
                    </button>
                  }
                  @if (req.dueDate) {
                    <span class="flex items-center gap-1">
                      <span class="material-symbols-outlined text-[13px]">event</span>
                      {{ req.dueDate | date:'MMM d' }}
                    </span>
                  }
                  <span class="uppercase text-[10px]">{{ req.source }}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0 pl-8 sm:pl-0">
              <select
                [ngModel]="req.assigneeId || ''"
                (ngModelChange)="assign(req.id, $event)"
                class="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-200 max-w-[130px]"
              >
                <option value="">—</option>
                @for (s of portfolio.staff(); track s.id) {
                  <option [value]="s.id">{{ s.name }}</option>
                }
              </select>

              <button
                type="button"
                (click)="remove(req.id)"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                [attr.aria-label]="i18n.t('delete')"
              >
                <span class="material-symbols-outlined text-[17px] block">delete</span>
              </button>
            </div>
          </div>
        } @empty {
          <div class="p-12 text-center text-slate-400">
            <span class="material-symbols-outlined text-4xl mb-2 block opacity-40">inbox</span>
            <p class="text-sm font-medium text-slate-500 dark:text-slate-400">
              {{ i18n.lang() === 'ru' ? 'Нет запросов по выбранным фильтрам' : 'No requests match your filters' }}
            </p>
          </div>
        }
      </div>
    </div>

    <!-- Create Request Modal -->
    @if (isModalOpen()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">{{ i18n.t('newRequest') }}</h3>
            <button type="button" (click)="isModalOpen.set(false)" class="text-slate-400 hover:text-slate-600">
              <span class="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          <div class="p-5 space-y-3.5">
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Заголовок' : 'Title' }}</label>
              <input
                type="text"
                [ngModel]="form().title"
                (ngModelChange)="patch('title', $event)"
                class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Тип' : 'Type' }}</label>
                <select [ngModel]="form().type" (ngModelChange)="patch('type', $event)" class="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs">
                  <option value="inquiry">{{ i18n.t('inquiry') }}</option>
                  <option value="cleaning">{{ i18n.t('cleaning') }}</option>
                  <option value="maintenance">{{ i18n.t('maintenance') }}</option>
                  <option value="checkin">{{ i18n.t('checkin') }}</option>
                  <option value="other">{{ i18n.t('other') }}</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Приоритет' : 'Priority' }}</label>
                <select [ngModel]="form().priority" (ngModelChange)="patch('priority', $event)" class="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs">
                  <option value="low">{{ i18n.t('low') }}</option>
                  <option value="normal">{{ i18n.t('normal') }}</option>
                  <option value="high">{{ i18n.t('high') }}</option>
                  <option value="urgent">{{ i18n.t('urgent') }}</option>
                </select>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.t('units') }}</label>
                <select [ngModel]="form().unitId" (ngModelChange)="patch('unitId', $event)" class="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs">
                  <option value="">—</option>
                  @for (g of portfolio.portfolio(); track g.id) {
                    @for (u of g.units; track u.id) {
                      <option [value]="u.id">{{ u.name }}</option>
                    }
                  }
                </select>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.t('team') }}</label>
                <select [ngModel]="form().assigneeId" (ngModelChange)="patch('assigneeId', $event)" class="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs">
                  <option value="">—</option>
                  @for (s of portfolio.staff(); track s.id) {
                    <option [value]="s.id">{{ s.name }}</option>
                  }
                </select>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Гость' : 'Guest' }}</label>
                <select [ngModel]="form().clientId" (ngModelChange)="patch('clientId', $event)" class="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs">
                  <option value="">—</option>
                  @for (c of portfolio.clients(); track c.id) {
                    <option [value]="c.id">{{ c.name }}</option>
                  }
                </select>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Срок' : 'Due Date' }}</label>
                <input type="date" [ngModel]="form().dueDate" (ngModelChange)="patch('dueDate', $event)" class="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
              </div>
            </div>

            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Описание' : 'Description' }}</label>
              <textarea rows="3" [ngModel]="form().description" (ngModelChange)="patch('description', $event)" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm resize-none"></textarea>
            </div>
          </div>

          <div class="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <button type="button" (click)="isModalOpen.set(false)" class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800">
              {{ i18n.t('cancel') }}
            </button>
            <button type="button" (click)="save()" [disabled]="isSaving() || !form().title.trim()" class="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50">
              {{ i18n.t('save') }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class RequestsQueueComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  readonly openClient = output<string>();

  readonly statusFilters = [
    { id: 'active' as const, labelKey: 'open' as const },
    { id: 'in_progress' as const, labelKey: 'inProgress' as const },
    { id: 'resolved' as const, labelKey: 'resolved' as const },
    { id: 'all' as const, labelKey: 'all' as const },
  ];

  readonly statusFilter = signal<'active' | 'in_progress' | 'resolved' | 'all'>('active');
  readonly typeFilter = signal<'all' | RequestType>('all');
  readonly searchQuery = signal('');
  readonly isModalOpen = signal(false);
  readonly isSaving = signal(false);

  readonly form = signal<{
    title: string;
    description: string;
    type: RequestType;
    priority: RequestPriority;
    unitId: string;
    clientId: string;
    assigneeId: string;
    dueDate: string;
  }>({
    title: '',
    description: '',
    type: 'inquiry',
    priority: 'normal',
    unitId: '',
    clientId: '',
    assigneeId: '',
    dueDate: '',
  });

  readonly filteredRequests = computed(() => {
    const status = this.statusFilter();
    const type = this.typeFilter();
    const q = this.searchQuery().trim().toLowerCase();

    return this.portfolio.requests().filter((r) => {
      if (status === 'active' && r.status !== 'open' && r.status !== 'in_progress') return false;
      if (status === 'in_progress' && r.status !== 'in_progress') return false;
      if (status === 'resolved' && r.status !== 'resolved') return false;
      if (type !== 'all' && r.type !== type) return false;
      if (q) {
        const hay = `${r.title} ${r.description ?? ''} ${this.portfolio.getUnitName(r.unitId)} ${this.portfolio.getClientName(r.clientId)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  openCreate(): void {
    this.form.set({
      title: '',
      description: '',
      type: 'inquiry',
      priority: 'normal',
      unitId: '',
      clientId: '',
      assigneeId: '',
      dueDate: toDateInput(new Date()),
    });
    this.isModalOpen.set(true);
  }

  patch<K extends keyof ReturnType<typeof this.form>>(
    key: K,
    value: ReturnType<typeof this.form>[K],
  ): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  save(): void {
    const f = this.form();
    if (!f.title.trim()) return;
    this.isSaving.set(true);
    this.api
      .createRequest({
        title: f.title.trim(),
        description: f.description.trim() || undefined,
        type: f.type,
        priority: f.priority,
        unitId: f.unitId || null,
        clientId: f.clientId || null,
        assigneeId: f.assigneeId || null,
        dueDate: f.dueDate ? new Date(`${f.dueDate}T12:00:00.000Z`).toISOString() : null,
      })
      .subscribe((res) => {
        this.isSaving.set(false);
        if (res.success) {
          this.isModalOpen.set(false);
          this.toast.success(this.i18n.t('saved'));
        } else {
          this.toast.error(res.error || 'Failed to create request');
        }
      });
  }

  cycleStatus(req: ServiceRequest): void {
    const next: RequestStatus =
      req.status === 'open'
        ? 'in_progress'
        : req.status === 'in_progress'
          ? 'resolved'
          : 'open';
    this.api.updateRequest(req.id, { status: next }).subscribe((res) => {
      if (!res.success) this.toast.error(res.error || 'Failed to update status');
    });
  }

  assign(reqId: string, assigneeId: string): void {
    this.api
      .updateRequest(reqId, { assigneeId: assigneeId || null })
      .subscribe((res) => {
        if (!res.success) this.toast.error(res.error || 'Failed to assign');
      });
  }

  remove(reqId: string): void {
    if (!confirm(this.i18n.lang() === 'ru' ? 'Удалить запрос?' : 'Delete request?')) return;
    this.api.deleteRequest(reqId).subscribe((res) => {
      if (res.success) this.toast.success(this.i18n.t('delete'));
      else this.toast.error(res.error || 'Failed to delete');
    });
  }
}
