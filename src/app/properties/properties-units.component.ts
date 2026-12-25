import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { PortfolioService, PropertyUnit } from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';
import { currencySymbol } from '../shared/initials.util';

@Component({
  selector: 'app-properties-units',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col md:flex-row min-h-[500px]">
      <!-- Left Sidebar: Groups & Units -->
      <div class="w-full md:w-72 border-b md:border-b-0 md:border-r border-slate-100 dark:border-slate-800 flex flex-col shrink-0">
        <div class="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
          <button type="button" (click)="openNewGroup()" class="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
            + {{ i18n.lang() === 'ru' ? 'Группа' : 'Group' }}
          </button>
          <button type="button" (click)="openNewUnit()" class="flex-1 h-8 px-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90">
            + {{ i18n.lang() === 'ru' ? 'Юнит' : 'Unit' }}
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-2 space-y-2">
          @for (group of portfolio.portfolio(); track group.id) {
            <div>
              <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500">
                <span class="truncate">{{ group.name }}</span>
                <div class="flex items-center gap-1">
                  <span class="text-[10px]">{{ group.units.length }}</span>
                  @if (group.units.length === 0) {
                    <button type="button" (click)="deleteGroup(group.id)" class="text-slate-400 hover:text-rose-500" aria-label="Delete group">
                      <span class="material-symbols-outlined text-[14px] block">close</span>
                    </button>
                  }
                </div>
              </div>
              <div class="space-y-0.5 pl-1">
                @for (unit of group.units; track unit.id) {
                  <button
                    type="button"
                    (click)="selectUnit(unit)"
                    class="w-full px-3 py-2 rounded-lg text-left text-xs font-medium flex items-center gap-2 transition-colors"
                    [class.bg-slate-900]="selectedUnitId() === unit.id"
                    [class.dark:bg-white]="selectedUnitId() === unit.id"
                    [class.text-white]="selectedUnitId() === unit.id"
                    [class.dark:text-slate-900]="selectedUnitId() === unit.id"
                    [class.text-slate-700]="selectedUnitId() !== unit.id"
                    [class.dark:text-slate-200]="selectedUnitId() !== unit.id"
                    [class.hover:bg-slate-100]="selectedUnitId() !== unit.id"
                    [class.dark:hover:bg-slate-800]="selectedUnitId() !== unit.id"
                  >
                    <span class="w-1.5 h-1.5 rounded-full shrink-0" [class.bg-emerald-500]="unit.status === 'Active'" [class.bg-amber-400]="unit.status !== 'Active'"></span>
                    <span class="truncate">{{ unit.name }}</span>
                  </button>
                }
              </div>
            </div>
          } @empty {
            <div class="p-8 text-center text-xs text-slate-400">
              {{ i18n.lang() === 'ru' ? 'Создайте группу и добавьте первый объект.' : 'Create a group and add your first unit.' }}
            </div>
          }
        </div>
      </div>

      <!-- Right Detail Panel -->
      <div class="flex-1 flex flex-col min-w-0">
        @if (selectedUnit(); as unit) {
          <div class="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ unit.name }}</h2>
              <p class="text-xs text-slate-500">{{ unit.officialAddress || (i18n.lang() === 'ru' ? 'Адрес не указан' : 'No address set') }}</p>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" (click)="syncIncome(unit.id)" class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                {{ i18n.lang() === 'ru' ? 'Синхр. доходы' : 'Sync Income' }}
              </button>
              <button type="button" (click)="deleteUnit(unit)" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40">
                {{ i18n.t('delete') }}
              </button>
              <button type="button" (click)="saveUnit()" [disabled]="isSaving()" class="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50">
                {{ i18n.t('save') }}
              </button>
            </div>
          </div>

          <div class="p-5 overflow-y-auto space-y-5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Название' : 'Name' }}</label>
                <input type="text" [ngModel]="editForm().name" (ngModelChange)="patchEdit('name', $event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Статус' : 'Status' }}</label>
                <select [ngModel]="editForm().status" (ngModelChange)="patchEdit('status', $event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm">
                  <option value="Active">Active</option>
                  <option value="Maintenance">Maintenance</option>
                </select>
              </div>
              <div class="sm:col-span-2">
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Адрес' : 'Address' }}</label>
                <input type="text" [ngModel]="editForm().officialAddress" (ngModelChange)="patchEdit('officialAddress', $event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Базовая цена' : 'Base Price' }} ({{ symbol() }})</label>
                <input type="number" min="0" [ngModel]="editForm().basePrice" (ngModelChange)="patchEdit('basePrice', +$event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Уборка' : 'Cleaning Fee' }} ({{ symbol() }})</label>
                <input type="number" min="0" [ngModel]="editForm().cleaningFee" (ngModelChange)="patchEdit('cleaningFee', +$event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">Wi-Fi SSID</label>
                <input type="text" [ngModel]="editForm().wifiSsid" (ngModelChange)="patchEdit('wifiSsid', $event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">Wi-Fi Password</label>
                <input type="text" [ngModel]="editForm().wifiPassword" (ngModelChange)="patchEdit('wifiPassword', $event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm" />
              </div>
              <div class="sm:col-span-2">
                <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Коды доступа / замки' : 'Access Codes' }}</label>
                <textarea rows="2" [ngModel]="editForm().accessCodes" (ngModelChange)="patchEdit('accessCodes', $event)" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm resize-none"></textarea>
              </div>
            </div>

            <!-- Unit Bookings Summary -->
            <div class="pt-2 border-t border-slate-100 dark:border-slate-800">
              <h3 class="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">
                {{ i18n.lang() === 'ru' ? 'Бронирования объекта' : 'Unit Bookings' }} ({{ unitBookings().length }})
              </h3>
              <div class="space-y-1.5">
                @for (b of unitBookings().slice(0, 5); track b.id) {
                  <div class="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between text-xs">
                    <span class="font-medium text-slate-800 dark:text-slate-100">{{ b.guestName || b.source }}</span>
                    <span class="text-slate-500">{{ b.startDate | date:'MMM d' }} – {{ b.endDate | date:'MMM d' }}</span>
                  </div>
                } @empty {
                  <div class="text-xs text-slate-400">—</div>
                }
              </div>
            </div>
          </div>
        } @else {
          <div class="flex-1 flex flex-col items-center justify-center p-10 text-slate-400">
            <span class="material-symbols-outlined text-4xl mb-2 opacity-40">domain</span>
            <p class="text-sm">{{ i18n.lang() === 'ru' ? 'Выберите или добавьте объект' : 'Select or create a property unit' }}</p>
          </div>
        }
      </div>
    </div>

    <!-- New Unit Modal -->
    @if (isUnitModalOpen()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">{{ i18n.lang() === 'ru' ? 'Новый юнит' : 'New Unit' }}</h3>
            <button type="button" (click)="isUnitModalOpen.set(false)" class="text-slate-400"><span class="material-symbols-outlined text-[20px]">close</span></button>
          </div>
          <div class="p-5 space-y-3">
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Группа' : 'Group' }}</label>
              <select [ngModel]="newUnitGroupId()" (ngModelChange)="newUnitGroupId.set($event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm">
                @for (g of portfolio.portfolio(); track g.id) { <option [value]="g.id">{{ g.name }}</option> }
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Название юнита' : 'Unit Name' }}</label>
              <input type="text" [ngModel]="newUnitName()" (ngModelChange)="newUnitName.set($event)" class="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">{{ i18n.lang() === 'ru' ? 'Импорт по ссылке (Airbnb / Booking, опционально)' : 'Listing URL (optional)' }}</label>
              <div class="flex gap-2">
                <input type="url" [ngModel]="importUrl()" (ngModelChange)="importUrl.set($event)" placeholder="https://..." class="flex-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
                <button type="button" (click)="fetchFromUrl()" [disabled]="isScraping() || !importUrl()" class="px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-50">
                  {{ isScraping() ? '...' : 'Fetch' }}
                </button>
              </div>
            </div>
          </div>
          <div class="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <button type="button" (click)="isUnitModalOpen.set(false)" class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300">{{ i18n.t('cancel') }}</button>
            <button type="button" (click)="createUnit()" [disabled]="!newUnitName().trim() || !newUnitGroupId()" class="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50">{{ i18n.t('save') }}</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class PropertiesUnitsComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  readonly symbol = computed(() => currencySymbol(this.portfolio.tenant().defaultCurrency));
  readonly selectedUnitId = signal<string | null>(
    this.portfolio.portfolio()[0]?.units[0]?.id ?? null,
  );
  readonly isSaving = signal(false);

  readonly editForm = signal<{
    name: string;
    officialAddress: string;
    basePrice: number;
    cleaningFee: number;
    wifiSsid: string;
    wifiPassword: string;
    accessCodes: string;
    status: 'Active' | 'Maintenance';
  }>({
    name: '',
    officialAddress: '',
    basePrice: 0,
    cleaningFee: 0,
    wifiSsid: '',
    wifiPassword: '',
    accessCodes: '',
    status: 'Active',
  });

  readonly isUnitModalOpen = signal(false);
  readonly newUnitGroupId = signal('');
  readonly newUnitName = signal('');
  readonly importUrl = signal('');
  readonly isScraping = signal(false);

  readonly selectedUnit = computed<PropertyUnit | null>(() => {
    const id = this.selectedUnitId();
    if (!id) return null;
    for (const g of this.portfolio.portfolio()) {
      const found = g.units.find((u) => u.id === id);
      if (found) return found;
    }
    return null;
  });

  readonly unitBookings = computed(() => {
    const id = this.selectedUnitId();
    if (!id) return [];
    return this.portfolio.bookings().filter((b) => b.unitId === id);
  });

  constructor() {
    const first = this.selectedUnit();
    if (first) this.syncEditForm(first);
  }

  private syncEditForm(unit: PropertyUnit): void {
    this.editForm.set({
      name: unit.name,
      officialAddress: unit.officialAddress || '',
      basePrice: unit.basePrice || 0,
      cleaningFee: unit.cleaningFee || 0,
      wifiSsid: unit.wifiSsid || '',
      wifiPassword: unit.wifiPassword || '',
      accessCodes: unit.accessCodes || '',
      status: unit.status || 'Active',
    });
  }

  selectUnit(unit: PropertyUnit): void {
    this.selectedUnitId.set(unit.id);
    this.syncEditForm(unit);
  }

  patchEdit<K extends keyof ReturnType<typeof this.editForm>>(
    key: K,
    value: ReturnType<typeof this.editForm>[K],
  ): void {
    this.editForm.update((f) => ({ ...f, [key]: value }));
  }

  openNewGroup(): void {
    const name = prompt(this.i18n.lang() === 'ru' ? 'Название группы:' : 'Group name:');
    if (!name?.trim()) return;
    this.api.createGroup(name.trim()).subscribe((res) => {
      if (res.success) this.toast.success(this.i18n.t('saved'));
      else this.toast.error(res.error || 'Failed to create group');
    });
  }

  deleteGroup(groupId: string): void {
    this.api.deleteGroup(groupId).subscribe((res) => {
      if (!res.success) this.toast.error(res.error || 'Failed to delete group');
    });
  }

  openNewUnit(): void {
    const groups = this.portfolio.portfolio();
    if (groups.length === 0) {
      this.api.createGroup(this.i18n.lang() === 'ru' ? 'Основные объекты' : 'Main Portfolio').subscribe((res) => {
        if (res.success && res.data) {
          this.newUnitGroupId.set(res.data.id);
          this.newUnitName.set('');
          this.importUrl.set('');
          this.isUnitModalOpen.set(true);
        }
      });
      return;
    }
    this.newUnitGroupId.set(groups[0].id);
    this.newUnitName.set('');
    this.importUrl.set('');
    this.isUnitModalOpen.set(true);
  }

  fetchFromUrl(): void {
    const url = this.importUrl().trim();
    if (!url) return;
    this.isScraping.set(true);
    this.api.scrapeUrl(url).subscribe((res) => {
      this.isScraping.set(false);
      if (res.success && res.data?.title) {
        this.newUnitName.set(res.data.title.slice(0, 80));
        this.toast.success('Fetched listing title');
      } else {
        this.toast.error(res.error || 'Could not fetch URL');
      }
    });
  }

  createUnit(): void {
    const groupId = this.newUnitGroupId();
    const name = this.newUnitName().trim();
    if (!groupId || !name) return;
    this.api.createUnit({ groupId, name, status: 'Active' }).subscribe((res) => {
      if (res.success && res.data) {
        this.selectUnit(res.data);
        this.isUnitModalOpen.set(false);
        this.toast.success(this.i18n.t('saved'));
      } else {
        this.toast.error(res.error || 'Failed to create unit');
      }
    });
  }

  saveUnit(): void {
    const unit = this.selectedUnit();
    if (!unit) return;
    this.isSaving.set(true);
    this.api.updateUnit(unit.id, this.editForm()).subscribe((res) => {
      this.isSaving.set(false);
      if (res.success) this.toast.success(this.i18n.t('saved'));
      else this.toast.error(res.error || 'Failed to save unit');
    });
  }

  deleteUnit(unit: PropertyUnit): void {
    if (!confirm(this.i18n.lang() === 'ru' ? `Удалить ${unit.name}?` : `Delete ${unit.name}?`)) return;
    this.api.deleteUnit(unit.id).subscribe((res) => {
      if (res.success) {
        this.selectedUnitId.set(null);
        this.toast.success(this.i18n.t('delete'));
      } else {
        this.toast.error(res.error || 'Failed to delete unit');
      }
    });
  }

  syncIncome(unitId: string): void {
    this.api.syncUnitIncome(unitId).subscribe((res) => {
      if (res.success) {
        const count = res.data?.synced ?? 0;
        this.toast.success(
          this.i18n.lang() === 'ru'
            ? `Добавлено доходов: ${count}`
            : `Synced income entries: ${count}`,
        );
      } else {
        this.toast.error(res.error || 'Failed to sync income');
      }
    });
  }
}
