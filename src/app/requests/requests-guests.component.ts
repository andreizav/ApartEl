import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { I18nService } from '../shared/i18n.service';
import { RequestsQueueComponent } from './requests-queue.component';
import { GuestsCrmComponent } from './guests-crm.component';

@Component({
  selector: 'app-requests-guests',
  standalone: true,
  imports: [RequestsQueueComponent, GuestsCrmComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-xl font-bold text-slate-900 dark:text-white tracking-tight">{{ i18n.t('requests') }}</h1>

        <div class="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            (click)="activeTab.set('queue')"
            class="px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors"
            [class.bg-slate-900]="activeTab() === 'queue'"
            [class.dark:bg-white]="activeTab() === 'queue'"
            [class.text-white]="activeTab() === 'queue'"
            [class.dark:text-slate-900]="activeTab() === 'queue'"
            [class.text-slate-500]="activeTab() !== 'queue'"
          >
            {{ i18n.t('requestsQueue') }}
          </button>
          <button
            type="button"
            (click)="activeTab.set('guests')"
            class="px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors"
            [class.bg-slate-900]="activeTab() === 'guests'"
            [class.dark:bg-white]="activeTab() === 'guests'"
            [class.text-white]="activeTab() === 'guests'"
            [class.dark:text-slate-900]="activeTab() === 'guests'"
            [class.text-slate-500]="activeTab() !== 'guests'"
          >
            {{ i18n.t('guestsChats') }}
          </button>
        </div>
      </div>

      @if (activeTab() === 'queue') {
        <app-requests-queue (openClient)="jumpToClient($event)" />
      } @else {
        <app-guests-crm [initialClientId]="selectedClientId()" />
      }
    </div>
  `,
})
export class RequestsGuestsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  readonly i18n = inject(I18nService);

  readonly activeTab = signal<'queue' | 'guests'>('queue');
  readonly selectedClientId = signal<string | null>(null);

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      if (params['tab'] === 'guests') this.activeTab.set('guests');
      if (params['clientId']) {
        this.selectedClientId.set(String(params['clientId']));
        this.activeTab.set('guests');
      }
    });
  }

  jumpToClient(clientId: string): void {
    this.selectedClientId.set(clientId);
    this.activeTab.set('guests');
  }
}
