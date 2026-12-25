import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { PortfolioService } from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';

@Component({
  selector: 'app-properties-channels',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <div class="flex items-center justify-between gap-3">
        <p class="text-xs text-slate-500">
          {{ i18n.lang() === 'ru' ? 'Ручная синхронизация iCal и привязок OTA (Action-First)' : 'Manual iCal & OTA mapping sync (Action-First)' }}
        </p>
        <button
          type="button"
          (click)="syncNow()"
          [disabled]="isSyncing()"
          class="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 flex items-center gap-1.5 disabled:opacity-50"
        >
          <span class="material-symbols-outlined text-[16px]" [class.animate-spin]="isSyncing()">sync</span>
          {{ i18n.t('syncChannels') }}
        </button>
      </div>

      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-slate-100 dark:border-slate-800 text-slate-500">
            <tr>
              <th class="px-4 py-3 font-semibold">{{ i18n.t('units') }}</th>
              <th class="px-4 py-3 font-semibold">iCal Export</th>
              <th class="px-4 py-3 font-semibold">iCal Import URL</th>
              <th class="px-4 py-3 font-semibold">{{ i18n.lang() === 'ru' ? 'Последняя синхр.' : 'Last Sync' }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            @for (conn of portfolio.icalConnections(); track conn.id) {
              <tr>
                <td class="px-4 py-3 font-medium text-slate-900 dark:text-white">{{ conn.unitName || portfolio.getUnitName(conn.unitId) }}</td>
                <td class="px-4 py-3">
                  <button type="button" (click)="copy(conn.exportUrl)" class="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1">
                    <span class="material-symbols-outlined text-[14px]">content_copy</span>
                    {{ i18n.lang() === 'ru' ? 'Копировать .ics' : 'Copy .ics' }}
                  </button>
                </td>
                <td class="px-4 py-3">
                  <input
                    type="url"
                    [ngModel]="conn.importUrl"
                    (ngModelChange)="updateImportUrl(conn.id, $event)"
                    placeholder="https://..."
                    class="w-full min-w-[200px] h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </td>
                <td class="px-4 py-3 text-slate-500 whitespace-nowrap">{{ conn.lastSync || 'Never' }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4" class="px-4 py-10 text-center text-slate-400">
                  {{ i18n.lang() === 'ru' ? 'Нажмите «Синхронизировать», чтобы создать iCal-ссылки для ваших объектов.' : 'Click "Sync Now" to generate iCal links for your units.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      @if (portfolio.icalConnections().length > 0) {
        <div class="flex justify-end">
          <button type="button" (click)="saveIcal()" class="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800">
            {{ i18n.t('save') }}
          </button>
        </div>
      }
    </div>
  `,
})
export class PropertiesChannelsComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  readonly isSyncing = signal(false);

  syncNow(): void {
    this.isSyncing.set(true);
    this.api.syncChannels().subscribe((res) => {
      this.isSyncing.set(false);
      if (res.success) this.toast.success(this.i18n.t('saved'));
      else this.toast.error(res.error || 'Sync failed');
    });
  }

  updateImportUrl(id: string, url: string): void {
    this.portfolio.icalConnections.update((list) =>
      list.map((c) => (c.id === id ? { ...c, importUrl: url } : c)),
    );
  }

  saveIcal(): void {
    this.api
      .updateIcalConnections(this.portfolio.icalConnections())
      .subscribe((res) => {
        if (res.success) this.toast.success(this.i18n.t('saved'));
        else this.toast.error(res.error || 'Save failed');
      });
  }

  copy(text: string): void {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      this.toast.success(this.i18n.t('copied'));
    });
  }
}
