import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { PortfolioService } from '../shared/portfolio.service';
import { ThemeService } from '../shared/theme.service';
import { getInitials } from '../shared/initials.util';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
  private readonly apiService = inject(ApiService);
  private readonly portfolio = inject(PortfolioService);
  private readonly router = inject(Router);
  readonly i18n = inject(I18nService);
  readonly theme = inject(ThemeService);

  readonly sidebarOpen = signal(false);
  readonly tenant = this.portfolio.tenant;
  readonly currentUser = this.portfolio.currentUser;

  readonly openRequestCount = computed(
    () =>
      this.portfolio
        .requests()
        .filter((r) => r.status === 'open' || r.status === 'in_progress').length,
  );

  readonly userInitials = computed(() =>
    getInitials(this.currentUser()?.name || this.currentUser()?.email || 'A'),
  );

  toggleSidebar(): void {
    this.sidebarOpen.update((v) => !v);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  logout(): void {
    this.apiService.logout();
    this.router.navigate(['/']);
  }
}
