import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { I18nService } from '../shared/i18n.service';
import { PropertiesUnitsComponent } from './properties-units.component';
import { PropertiesChannelsComponent } from './properties-channels.component';
import { PropertiesInventoryComponent } from './properties-inventory.component';

@Component({
  selector: 'app-properties',
  standalone: true,
  imports: [
    PropertiesUnitsComponent,
    PropertiesChannelsComponent,
    PropertiesInventoryComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">{{ i18n.t('properties') }}</h1>

        <div class="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          @for (tab of tabs; track tab.id) {
            <button
              type="button"
              (click)="activeTab.set(tab.id)"
              class="px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors"
              [class.bg-slate-900]="activeTab() === tab.id"
              [class.dark:bg-white]="activeTab() === tab.id"
              [class.text-white]="activeTab() === tab.id"
              [class.dark:text-slate-900]="activeTab() === tab.id"
              [class.text-slate-500]="activeTab() !== tab.id"
            >
              {{ i18n.t(tab.labelKey) }}
            </button>
          }
        </div>
      </div>

      @switch (activeTab()) {
        @case ('units') { <app-properties-units /> }
        @case ('channels') { <app-properties-channels /> }
        @case ('inventory') { <app-properties-inventory /> }
      }
    </div>
  `,
})
export class PropertiesComponent {
  readonly i18n = inject(I18nService);
  readonly activeTab = signal<'units' | 'channels' | 'inventory'>('units');
  readonly tabs = [
    { id: 'units' as const, labelKey: 'units' as const },
    { id: 'channels' as const, labelKey: 'channels' as const },
    { id: 'inventory' as const, labelKey: 'inventory' as const },
  ];
}
