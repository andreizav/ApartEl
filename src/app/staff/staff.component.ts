import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
  Staff,
} from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';
import { getInitials, toDateInput } from '../shared/initials.util';

@Component({
  selector: 'app-staff',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff.component.html',
})
export class StaffComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  readonly roles = ['Manager', 'Cleaner', 'Maintenance', 'Reception', 'Admin'];
  readonly searchQuery = signal('');
  readonly selectedId = signal<string | null>(null);

  readonly isMemberModalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly memberForm = signal<{
    name: string;
    role: string;
    email: string;
    phone: string;
    status: 'Active' | 'Inactive';
  }>({ name: '', role: 'Cleaner', email: '', phone: '', status: 'Active' });

  readonly isTaskModalOpen = signal(false);
  readonly taskForm = signal<{
    title: string;
    type: RequestType;
    priority: RequestPriority;
    unitId: string;
    bookingId: string;
    dueDate: string;
    description: string;
  }>({
    title: '',
    type: 'cleaning',
    priority: 'normal',
    unitId: '',
    bookingId: '',
    dueDate: '',
    description: '',
  });

  readonly filteredStaff = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.portfolio.staff().filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q)
      );
    });
  });

  readonly selectedStaff = computed(
    () => this.portfolio.staff().find((s) => s.id === this.selectedId()) ?? null,
  );

  readonly assignedTasks = computed(() => {
    const id = this.selectedId();
    if (!id) return [];
    return this.portfolio.requests().filter((r) => r.assigneeId === id);
  });

  openTaskCount(staffId: string): number {
    return this.portfolio
      .requests()
      .filter((r) => r.assigneeId === staffId && r.status !== 'resolved' && r.status !== 'archived').length;
  }

  initials(name: string): string {
    return getInitials(name);
  }

  openAddMember(): void {
    this.editingId.set(null);
    this.memberForm.set({ name: '', role: 'Cleaner', email: '', phone: '', status: 'Active' });
    this.isMemberModalOpen.set(true);
  }

  openEditMember(member: Staff): void {
    this.editingId.set(member.id);
    this.memberForm.set({
      name: member.name,
      role: member.role,
      email: member.email,
      phone: member.phone || '',
      status: member.status || 'Active',
    });
    this.isMemberModalOpen.set(true);
  }

  patchMember<K extends keyof ReturnType<typeof this.memberForm>>(
    key: K,
    value: ReturnType<typeof this.memberForm>[K],
  ): void {
    this.memberForm.update((f) => ({ ...f, [key]: value }));
  }

  saveMember(): void {
    const f = this.memberForm();
    if (!f.name.trim() || !f.email.trim()) {
      this.toast.error(this.i18n.lang() === 'ru' ? 'Введите имя и email' : 'Name and email required');
      return;
    }
    const id = this.editingId();
    const obs = id ? this.api.updateStaff(id, f) : this.api.addStaff(f);
    obs.subscribe((res) => {
      if (res.success && res.data) {
        this.selectedId.set(res.data.id);
        this.isMemberModalOpen.set(false);
        this.toast.success(this.i18n.t('saved'));
      } else {
        this.toast.error(res.error || 'Failed to save member');
      }
    });
  }

  deleteMember(member: Staff): void {
    if (!confirm(this.i18n.lang() === 'ru' ? `Удалить ${member.name}?` : `Delete ${member.name}?`)) {
      return;
    }
    this.api.deleteStaff(member.id).subscribe((res) => {
      if (res.success) {
        this.selectedId.set(null);
        this.toast.success(this.i18n.t('delete'));
      } else {
        this.toast.error(res.error || 'Failed to delete member');
      }
    });
  }

  openAssignTask(): void {
    this.taskForm.set({
      title: '',
      type: 'cleaning',
      priority: 'normal',
      unitId: '',
      bookingId: '',
      dueDate: toDateInput(new Date()),
      description: '',
    });
    this.isTaskModalOpen.set(true);
  }

  patchTask<K extends keyof ReturnType<typeof this.taskForm>>(
    key: K,
    value: ReturnType<typeof this.taskForm>[K],
  ): void {
    this.taskForm.update((f) => ({ ...f, [key]: value }));
  }

  saveTask(): void {
    const assigneeId = this.selectedId();
    const f = this.taskForm();
    if (!assigneeId || !f.title.trim()) return;

    this.api
      .createRequest({
        title: f.title.trim(),
        type: f.type,
        priority: f.priority,
        unitId: f.unitId || null,
        bookingId: f.bookingId || null,
        assigneeId,
        dueDate: f.dueDate ? new Date(`${f.dueDate}T12:00:00.000Z`).toISOString() : null,
        description: f.description.trim() || undefined,
      })
      .subscribe((res) => {
        if (res.success) {
          this.isTaskModalOpen.set(false);
          this.toast.success(this.i18n.t('saved'));
        } else {
          this.toast.error(res.error || 'Failed to assign task');
        }
      });
  }

  toggleTaskStatus(task: ServiceRequest): void {
    const next: RequestStatus =
      task.status === 'resolved' ? 'open' : 'resolved';
    this.api.updateRequest(task.id, { status: next }).subscribe((res) => {
      if (!res.success) this.toast.error(res.error || 'Failed to update task');
    });
  }
}
