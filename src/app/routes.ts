import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Api } from './core/api';
import { Store } from './core/store';

const signedIn: CanActivateFn = () => inject(Api).signedIn() || inject(Router).parseUrl('/login');
const guest: CanActivateFn = () => !inject(Api).signedIn() || inject(Router).parseUrl('/');
const ready: CanActivateFn = async () => {
  const store = inject(Store);
  if (!store.boot()) await store.load();
  return true;
};
const manager: CanActivateFn = () => {
  const store = inject(Store);
  const router = inject(Router);
  // Without data the shell shows the error itself.
  return !store.boot() || store.manager() || router.parseUrl('/tasks');
};

export const routes: Routes = [
  { path: 'login', canActivate: [guest], loadComponent: () => import('./pages/login').then((m) => m.Login) },
  { path: 'invite/:token', loadComponent: () => import('./pages/invite').then((m) => m.Invite) },
  {
    path: '', canActivate: [signedIn, ready], loadComponent: () => import('./pages/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'today' },
      { path: 'tasks', loadComponent: () => import('./pages/tasks').then((m) => m.Tasks) },
      { path: 'inbox', loadComponent: () => import('./pages/inbox').then((m) => m.Inbox) },
      { path: 'inventory', loadComponent: () => import('./pages/inventory').then((m) => m.Inventory) },
      { path: 'settings', loadComponent: () => import('./pages/settings').then((m) => m.Settings) },
      {
        path: '', canActivate: [manager],
        children: [
          { path: 'today', loadComponent: () => import('./pages/today').then((m) => m.Today) },
          { path: 'calendar', loadComponent: () => import('./pages/calendar').then((m) => m.Calendar) },
          { path: 'properties', loadComponent: () => import('./pages/properties').then((m) => m.Properties) },
          { path: 'properties/:id', loadComponent: () => import('./pages/property').then((m) => m.Property) },
          { path: 'channels', loadComponent: () => import('./pages/channels').then((m) => m.Channels) },
          { path: 'guests', loadComponent: () => import('./pages/guests').then((m) => m.Guests) },
          { path: 'team', loadComponent: () => import('./pages/team').then((m) => m.Team) },
          { path: 'finance', loadComponent: () => import('./pages/finance').then((m) => m.Finance) },
          { path: 'finance/reports', loadComponent: () => import('./pages/reports').then((m) => m.Reports) },
          { path: 'imports', loadComponent: () => import('./pages/imports').then((m) => m.Imports) },
          { path: 'imports/:id', loadComponent: () => import('./pages/import-review').then((m) => m.ImportReview) },
          { path: 'assistant', loadComponent: () => import('./pages/assistant').then((m) => m.Assistant) },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
