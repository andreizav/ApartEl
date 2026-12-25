import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { Booking, BookingSource, BookingStatus, PortfolioService } from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';
import { currencySymbol, toDateInput } from '../shared/initials.util';

interface RenderBooking {
  booking: Booking;
  leftPx: number;
  widthPx: number;
  colorClass: string;
}

@Component({
  selector: 'app-multi-calendar',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './multi-calendar.component.html',
})
export class MultiCalendarComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  readonly cellWidth = 42;
  readonly viewDate = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  readonly isModalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly createCleaningTask = signal(true);

  readonly form = signal<{
    unitId: string;
    guestName: string;
    guestPhone: string;
    startDate: string;
    endDate: string;
    source: BookingSource;
    status: BookingStatus;
    price: number;
    assignedCleanerId: string;
    description: string;
  }>({
    unitId: '',
    guestName: '',
    guestPhone: '',
    startDate: '',
    endDate: '',
    source: 'direct',
    status: 'confirmed',
    price: 0,
    assignedCleanerId: '',
    description: '',
  });

  readonly symbol = computed(() => currencySymbol(this.portfolio.tenant().defaultCurrency));

  readonly groups = computed(() =>
    this.portfolio.portfolio().filter((g) => g.units.length > 0),
  );

  readonly monthLabel = computed(() =>
    this.viewDate().toLocaleDateString(this.i18n.lang() === 'ru' ? 'ru-RU' : 'en-US', {
      month: 'long',
      year: 'numeric',
    }),
  );

  readonly days = computed(() => {
    const view = this.viewDate();
    const y = view.getFullYear();
    const m = view.getMonth();
    const count = new Date(y, m + 1, 0).getDate();
    const todayStr = toDateInput(new Date());
    const locale = this.i18n.lang() === 'ru' ? 'ru-RU' : 'en-US';
    return Array.from({ length: count }, (_, idx) => {
      const date = new Date(y, m, idx + 1);
      return {
        date,
        day: idx + 1,
        label: date.toLocaleDateString(locale, { weekday: 'narrow' }),
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
        isToday: toDateInput(date) === todayStr,
      };
    });
  });

  readonly gridWidthPx = computed(() => this.days().length * this.cellWidth);

  readonly bookingsByUnit = computed(() => {
    const view = this.viewDate();
    const startOfMonth = new Date(view.getFullYear(), view.getMonth(), 1);
    const endOfMonth = new Date(view.getFullYear(), view.getMonth() + 1, 1);
    const map = new Map<string, RenderBooking[]>();

    for (const b of this.portfolio.bookings()) {
      if (b.status === 'cancelled') continue;
      const bStart = new Date(b.startDate);
      const bEnd = new Date(b.endDate);
      if (bEnd <= startOfMonth || bStart >= endOfMonth) continue;

      const effStart = bStart < startOfMonth ? startOfMonth : bStart;
      const effEnd = bEnd > endOfMonth ? endOfMonth : bEnd;
      const startOffset = (effStart.getTime() - startOfMonth.getTime()) / (1000 * 60 * 60 * 24);
      const span = Math.max(0.5, (effEnd.getTime() - effStart.getTime()) / (1000 * 60 * 60 * 24));

      let colorClass = 'bg-emerald-600 text-white';
      if (b.source === 'airbnb') colorClass = 'bg-rose-500 text-white';
      else if (b.source === 'booking') colorClass = 'bg-blue-700 text-white';
      else if (b.source === 'expedia') colorClass = 'bg-amber-400 text-slate-900';
      else if (b.source === 'blocked') colorClass = 'bg-slate-400 text-white';

      const list = map.get(b.unitId) ?? [];
      list.push({
        booking: b,
        leftPx: startOffset * this.cellWidth + 2,
        widthPx: Math.max(24, span * this.cellWidth - 4),
        colorClass,
      });
      map.set(b.unitId, list);
    }
    return map;
  });

  shiftMonth(delta: number): void {
    const cur = this.viewDate();
    this.viewDate.set(new Date(cur.getFullYear(), cur.getMonth() + delta, 1));
  }

  goToday(): void {
    const now = new Date();
    this.viewDate.set(new Date(now.getFullYear(), now.getMonth(), 1));
  }

  openNew(unitId?: string, startDate?: Date): void {
    const start = startDate ?? new Date();
    const end = new Date(start);
    end.setDate(end.getDate() + 2);
    const firstUnit = unitId || this.groups()[0]?.units[0]?.id || '';
    this.editingId.set(null);
    this.createCleaningTask.set(true);
    this.form.set({
      unitId: firstUnit,
      guestName: '',
      guestPhone: '',
      startDate: toDateInput(start),
      endDate: toDateInput(end),
      source: 'direct',
      status: 'confirmed',
      price: 0,
      assignedCleanerId: '',
      description: '',
    });
    this.isModalOpen.set(true);
  }

  openEdit(booking: Booking): void {
    this.editingId.set(booking.id);
    this.createCleaningTask.set(false);
    this.form.set({
      unitId: booking.unitId,
      guestName: booking.guestName,
      guestPhone: booking.guestPhone || '',
      startDate: toDateInput(booking.startDate),
      endDate: toDateInput(booking.endDate),
      source: booking.source,
      status: booking.status,
      price: booking.price ?? 0,
      assignedCleanerId: booking.assignedCleanerId || '',
      description: booking.description || '',
    });
    this.isModalOpen.set(true);
  }

  selectClient(clientId: string): void {
    const client = this.portfolio.clients().find((c) => c.id === clientId);
    if (!client) return;
    this.form.update((f) => ({
      ...f,
      guestName: client.name,
      guestPhone: client.phoneNumber,
    }));
  }

  patchForm<K extends keyof ReturnType<typeof this.form>>(
    key: K,
    value: ReturnType<typeof this.form>[K],
  ): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  save(): void {
    const f = this.form();
    if (!f.unitId || !f.startDate || !f.endDate) {
      this.toast.error(this.i18n.lang() === 'ru' ? 'Выберите объект и даты' : 'Select unit and dates');
      return;
    }

    const payload = {
      unitId: f.unitId,
      guestName: f.guestName.trim(),
      guestPhone: f.guestPhone.trim() || null,
      startDate: new Date(`${f.startDate}T14:00:00.000Z`).toISOString(),
      endDate: new Date(`${f.endDate}T11:00:00.000Z`).toISOString(),
      source: f.source,
      status: f.status,
      price: Number(f.price) || 0,
      assignedCleanerId: f.assignedCleanerId || null,
      description: f.description.trim() || null,
    };

    this.isSaving.set(true);
    const id = this.editingId();
    const obs = id
      ? this.api.updateBooking(id, payload)
      : this.api.createBooking(payload);

    obs.subscribe((res) => {
      this.isSaving.set(false);
      if (!res.success) {
        this.toast.error(res.error || 'Error');
        return;
      }
      if (!id && this.createCleaningTask() && res.data && f.source !== 'blocked') {
        const unitName = this.portfolio.getUnitName(f.unitId) || 'Unit';
        this.api
          .createRequest({
            title: `${this.i18n.t('cleaning')}: ${unitName}`,
            type: 'cleaning',
            priority: 'normal',
            source: 'booking',
            unitId: f.unitId,
            bookingId: res.data.id,
            assigneeId: f.assignedCleanerId || null,
            dueDate: payload.endDate,
          })
          .subscribe();
      }
      this.isModalOpen.set(false);
      this.toast.success(this.i18n.t('saved'));
    });
  }

  deleteCurrent(): void {
    const id = this.editingId();
    if (!id) return;
    if (!confirm(this.i18n.lang() === 'ru' ? 'Удалить эту бронь?' : 'Delete this booking?')) {
      return;
    }
    this.api.deleteBooking(id).subscribe((res) => {
      if (res.success) {
        this.isModalOpen.set(false);
        this.toast.success(this.i18n.t('delete'));
      } else {
        this.toast.error(res.error || 'Failed to delete');
      }
    });
  }
}
