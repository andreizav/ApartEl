import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (toastService.toasts().length > 0) {
      <div class="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
        @for (toast of toastService.toasts(); track toast.id) {
          <div
            role="status"
            class="pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl shadow-lg border text-sm font-medium transition-all"
            [class.bg-white]="toast.kind === 'info'"
            [class.dark:bg-slate-900]="toast.kind === 'info'"
            [class.border-slate-200]="toast.kind === 'info'"
            [class.dark:border-slate-700]="toast.kind === 'info'"
            [class.text-slate-800]="toast.kind === 'info'"
            [class.dark:text-slate-100]="toast.kind === 'info'"
            [class.bg-emerald-50]="toast.kind === 'success'"
            [class.dark:bg-emerald-950]="toast.kind === 'success'"
            [class.border-emerald-200]="toast.kind === 'success'"
            [class.dark:border-emerald-800]="toast.kind === 'success'"
            [class.text-emerald-900]="toast.kind === 'success'"
            [class.dark:text-emerald-100]="toast.kind === 'success'"
            [class.bg-rose-50]="toast.kind === 'error'"
            [class.dark:bg-rose-950]="toast.kind === 'error'"
            [class.border-rose-200]="toast.kind === 'error'"
            [class.dark:border-rose-800]="toast.kind === 'error'"
            [class.text-rose-900]="toast.kind === 'error'"
            [class.dark:text-rose-100]="toast.kind === 'error'"
          >
            <span class="material-symbols-outlined text-[18px] mt-0.5 shrink-0">
              @switch (toast.kind) {
                @case ('success') { check_circle }
                @case ('error') { error }
                @default { info }
              }
            </span>
            <span class="flex-1 leading-snug">{{ toast.message }}</span>
            <button
              type="button"
              (click)="toastService.dismiss(toast.id)"
              class="opacity-60 hover:opacity-100 transition-opacity shrink-0"
              aria-label="Close notification"
            >
              <span class="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
}
