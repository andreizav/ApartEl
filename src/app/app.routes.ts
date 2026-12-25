import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './shared/auth.guard';

export const routes: Routes = [
  {
    path: '',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./dashboard/dashboard.component').then((m) => m.DashboardComponent),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./dashboard/home.component').then((m) => m.DashboardHomeComponent),
      },
      {
        path: 'calendar',
        loadComponent: () =>
          import('./multi-calendar/multi-calendar.component').then(
            (m) => m.MultiCalendarComponent,
          ),
      },
      {
        path: 'properties',
        loadComponent: () =>
          import('./properties/properties.component').then(
            (m) => m.PropertiesComponent,
          ),
      },
      {
        path: 'requests',
        loadComponent: () =>
          import('./requests/requests-guests.component').then(
            (m) => m.RequestsGuestsComponent,
          ),
      },
      {
        path: 'staff',
        loadComponent: () =>
          import('./staff/staff.component').then((m) => m.StaffComponent),
      },
      {
        path: 'pnl',
        loadComponent: () =>
          import('./pnl/pnl.component').then((m) => m.PnLComponent),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./settings/settings.component').then(
            (m) => m.SettingsComponent,
          ),
      },
      // Legacy deep-link redirects
      { path: 'clients', redirectTo: 'requests', pathMatch: 'full' },
      { path: 'channel-manager', redirectTo: 'properties', pathMatch: 'full' },
      { path: 'inventory', redirectTo: 'properties', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '' },
];
