import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { I18nService } from '../shared/i18n.service';
import { PortfolioService } from '../shared/portfolio.service';
import { currencySymbol, getInitials } from '../shared/initials.util';

@Component({
  selector: 'app-dashboard-home',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
})
export class DashboardHomeComponent {
  readonly portfolio = inject(PortfolioService);
  readonly i18n = inject(I18nService);

  readonly filterMode = signal<'month' | 'year' | 'all'>('month');
  readonly currency = computed(() => this.portfolio.tenant().defaultCurrency || 'USD');
  readonly symbol = computed(() => currencySymbol(this.currency()));

  readonly totalUnits = computed(() =>
    this.portfolio.portfolio().reduce((acc, g) => acc + g.units.length, 0),
  );

  readonly kpis = computed(() => {
    const mode = this.filterMode();
    const now = new Date();
    const targetCurrency = this.currency();

    const txs = this.portfolio.transactions().filter((t) => {
      if (mode === 'all') return true;
      const d = new Date(t.date);
      if (mode === 'year') return d.getFullYear() === now.getFullYear();
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    });

    const revenue = txs
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + this.portfolio.convertAmount(t.amount, t.currency, targetCurrency), 0);

    const expenses = txs
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + this.portfolio.convertAmount(t.amount, t.currency, targetCurrency), 0);

    const units = this.totalUnits();
    let occupancy = 0;
    if (units > 0) {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      const daysInMonth = end.getDate();
      const occupiedNights = this.portfolio
        .bookings()
        .filter((b) => b.status !== 'cancelled')
        .reduce((sum, b) => {
          const bStart = new Date(b.startDate);
          const bEnd = new Date(b.endDate);
          const effStart = bStart > start ? bStart : start;
          const effEnd = bEnd < end ? bEnd : end;
          const diff = Math.floor((effEnd.getTime() - effStart.getTime()) / (1000 * 60 * 60 * 24));
          return sum + Math.max(0, diff);
        }, 0);
      occupancy = Math.min(100, Math.round((occupiedNights / (units * daysInMonth)) * 100));
    }

    const openRequests = this.portfolio
      .requests()
      .filter((r) => r.status === 'open' || r.status === 'in_progress').length;

    return {
      revenue,
      expenses,
      net: revenue - expenses,
      occupancy,
      openRequests,
    };
  });

  readonly todaysArrivals = computed(() => {
    const today = new Date().toISOString().slice(0, 10);
    return this.portfolio
      .bookings()
      .filter((b) => b.status !== 'cancelled' && new Date(b.startDate).toISOString().slice(0, 10) === today)
      .map((b) => ({
        id: b.id,
        guest: b.guestName || 'Guest',
        initials: getInitials(b.guestName || 'G'),
        unit: this.portfolio.getUnitName(b.unitId) || '—',
        status: b.status,
      }));
  });

  readonly todaysDepartures = computed(() => {
    const today = new Date().toISOString().slice(0, 10);
    return this.portfolio
      .bookings()
      .filter((b) => b.status !== 'cancelled' && new Date(b.endDate).toISOString().slice(0, 10) === today)
      .map((b) => ({
        id: b.id,
        guest: b.guestName || 'Guest',
        initials: getInitials(b.guestName || 'G'),
        unit: this.portfolio.getUnitName(b.unitId) || '—',
        status: b.status,
      }));
  });

  readonly urgentRequests = computed(() =>
    this.portfolio
      .requests()
      .filter((r) => r.status === 'open' || r.status === 'in_progress')
      .slice(0, 6)
      .map((r) => ({
        ...r,
        unitName: this.portfolio.getUnitName(r.unitId),
      })),
  );
}
