import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { CurrencyCode, PortfolioService, Transaction } from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';
import { currencySymbol, toDateInput } from '../shared/initials.util';

@Component({
  selector: 'app-pnl',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pnl.component.html',
})
export class PnLComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  readonly currencies: CurrencyCode[] = ['USD', 'EUR', 'ILS', 'UAH'];
  readonly viewMode = signal<'month' | 'year' | 'all'>('month');
  readonly selectedCurrency = signal<CurrencyCode>(
    this.portfolio.tenant().defaultCurrency || 'USD',
  );
  readonly refDate = signal(new Date());
  readonly searchQuery = signal('');

  readonly isTxModalOpen = signal(false);
  readonly editingTxId = signal<string | null>(null);
  readonly txForm = signal<{
    type: 'income' | 'expense';
    date: string;
    amount: number;
    currency: CurrencyCode;
    category: string;
    subCategory: string;
    description: string;
    unitId: string;
  }>({
    type: 'expense',
    date: toDateInput(new Date()),
    amount: 0,
    currency: 'USD',
    category: '',
    subCategory: '',
    description: '',
    unitId: '',
  });

  readonly symbol = computed(() => currencySymbol(this.selectedCurrency()));

  readonly periodLabel = computed(() => {
    const d = this.refDate();
    const mode = this.viewMode();
    if (mode === 'all') return this.i18n.t('allTime');
    if (mode === 'year') return String(d.getFullYear());
    return d.toLocaleDateString(this.i18n.lang() === 'ru' ? 'ru-RU' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
  });

  readonly filteredTransactions = computed(() => {
    const mode = this.viewMode();
    const ref = this.refDate();
    const q = this.searchQuery().trim().toLowerCase();

    return this.portfolio.transactions().filter((t) => {
      const d = new Date(t.date);
      if (mode === 'year' && d.getFullYear() !== ref.getFullYear()) return false;
      if (
        mode === 'month' &&
        (d.getFullYear() !== ref.getFullYear() || d.getMonth() !== ref.getMonth())
      ) {
        return false;
      }
      if (q) {
        const hay = `${t.category} ${t.subCategory} ${t.description} ${t.property}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  readonly stats = computed(() => {
    const target = this.selectedCurrency();
    const txs = this.filteredTransactions();
    const revenue = txs
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + this.portfolio.convertAmount(t.amount, t.currency, target), 0);
    const expenses = txs
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + this.portfolio.convertAmount(t.amount, t.currency, target), 0);
    const net = revenue - expenses;
    const margin = revenue > 0 ? (net / revenue) * 100 : 0;
    return { revenue, expenses, net, margin, count: txs.length };
  });

  shiftPeriod(delta: number): void {
    const d = new Date(this.refDate());
    if (this.viewMode() === 'year') d.setFullYear(d.getFullYear() + delta);
    else d.setMonth(d.getMonth() + delta);
    this.refDate.set(d);
  }

  openNewTx(): void {
    this.editingTxId.set(null);
    this.txForm.set({
      type: 'expense',
      date: toDateInput(new Date()),
      amount: 0,
      currency: this.selectedCurrency(),
      category: '',
      subCategory: '',
      description: '',
      unitId: '',
    });
    this.isTxModalOpen.set(true);
  }

  openEditTx(tx: Transaction): void {
    this.editingTxId.set(tx.id);
    this.txForm.set({
      type: tx.type,
      date: toDateInput(tx.date),
      amount: tx.amount,
      currency: tx.currency,
      category: tx.category || '',
      subCategory: tx.subCategory || '',
      description: tx.description || '',
      unitId: tx.unitId || '',
    });
    this.isTxModalOpen.set(true);
  }

  patchTx<K extends keyof ReturnType<typeof this.txForm>>(
    key: K,
    value: ReturnType<typeof this.txForm>[K],
  ): void {
    this.txForm.update((f) => ({ ...f, [key]: value }));
  }

  saveTx(): void {
    const f = this.txForm();
    if (!f.amount || f.amount <= 0 || !f.date) {
      this.toast.error(this.i18n.lang() === 'ru' ? 'Укажите сумму и дату' : 'Amount and date required');
      return;
    }
    const payload = {
      type: f.type,
      date: new Date(`${f.date}T12:00:00.000Z`).toISOString(),
      amount: Number(f.amount),
      currency: f.currency,
      category: f.category.trim(),
      subCategory: f.subCategory.trim(),
      description: f.description.trim(),
      unitId: f.unitId || null,
      property: this.portfolio.getUnitName(f.unitId) || 'General',
    };
    const id = this.editingTxId();
    const obs = id
      ? this.api.updateTransaction(id, payload)
      : this.api.createTransaction(payload);

    obs.subscribe((res) => {
      if (res.success) {
        this.isTxModalOpen.set(false);
        this.toast.success(this.i18n.t('saved'));
      } else {
        this.toast.error(res.error || 'Failed to save transaction');
      }
    });
  }

  deleteTx(tx: Transaction): void {
    if (!confirm(this.i18n.lang() === 'ru' ? 'Удалить операцию?' : 'Delete transaction?')) return;
    this.api.deleteTransaction(tx.id).subscribe((res) => {
      if (res.success) this.toast.success(this.i18n.t('delete'));
      else this.toast.error(res.error || 'Failed to delete');
    });
  }

  exportExcel(): void {
    const rows = this.filteredTransactions().map((t) => ({
      Date: toDateInput(t.date),
      Type: t.type,
      Property: t.property || this.portfolio.getUnitName(t.unitId),
      Category: t.category,
      SubCategory: t.subCategory,
      Amount: t.amount,
      Currency: t.currency,
      Description: t.description,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PnL');
    XLSX.writeFile(wb, 'ApartEl_PnL.xlsx');
  }
}
