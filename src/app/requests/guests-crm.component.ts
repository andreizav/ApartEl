import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { Client, PortfolioService } from '../shared/portfolio.service';
import { ToastService } from '../shared/toast.service';
import { getInitials } from '../shared/initials.util';

@Component({
  selector: 'app-guests-crm',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guests-crm.component.html',
})
export class GuestsCrmComponent {
  private readonly api = inject(ApiService);
  readonly portfolio = inject(PortfolioService);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);

  readonly initialClientId = input<string | null>(null);

  readonly searchQuery = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly replyText = signal('');
  readonly isSending = signal(false);
  readonly isSyncingTg = signal(false);

  readonly isClientModalOpen = signal(false);
  readonly editingClientId = signal<string | null>(null);
  readonly clientForm = signal<{
    name: string;
    phoneNumber: string;
    email: string;
    country: string;
    address: string;
    platform: 'direct' | 'telegram' | 'whatsapp';
    status: 'New' | 'Replied' | 'Archived';
  }>({
    name: '',
    phoneNumber: '',
    email: '',
    country: '',
    address: '',
    platform: 'direct',
    status: 'New',
  });

  constructor() {
    effect(() => {
      const id = this.initialClientId();
      if (id) {
        this.selectClient(id);
      }
    });
  }

  readonly filteredClients = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.portfolio
      .clients()
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.phoneNumber || '').toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime());
  });

  readonly selectedClient = computed(
    () => this.portfolio.clients().find((c) => c.id === this.selectedId()) ?? null,
  );

  initials(name: string): string {
    return getInitials(name);
  }

  selectClient(id: string): void {
    this.selectedId.set(id);
    const client = this.portfolio.clients().find((c) => c.id === id);
    if (client && client.unreadCount > 0) {
      this.api.markClientRead(client.id);
    }
  }

  stayStatus(phone: string): { label: string; active: boolean } | null {
    if (!phone) return null;
    const now = new Date();
    const matches = this.portfolio
      .bookings()
      .filter((b) => b.guestPhone === phone && b.status !== 'cancelled');
    const current = matches.find(
      (b) => new Date(b.startDate) <= now && now <= new Date(b.endDate),
    );
    if (current) {
      return {
        label: this.portfolio.getUnitName(current.unitId) || 'In house',
        active: true,
      };
    }
    const upcoming = matches.find((b) => new Date(b.startDate) > now);
    if (upcoming) {
      return {
        label: new Date(upcoming.startDate).toLocaleDateString([], { month: 'short', day: 'numeric' }),
        active: false,
      };
    }
    return null;
  }

  syncTelegram(): void {
    this.isSyncingTg.set(true);
    this.api.syncTelegram().subscribe((res) => {
      this.isSyncingTg.set(false);
      if (res.success) {
        const count = res.data?.count ?? 0;
        this.toast.success(
          this.i18n.lang() === 'ru'
            ? `Новых сообщений: ${count}`
            : `New messages: ${count}`,
        );
      } else {
        this.toast.error(res.error || 'Telegram sync failed');
      }
    });
  }

  openNewClient(): void {
    this.editingClientId.set(null);
    this.clientForm.set({
      name: '',
      phoneNumber: '',
      email: '',
      country: '',
      address: '',
      platform: 'direct',
      status: 'New',
    });
    this.isClientModalOpen.set(true);
  }

  openEditClient(client: Client): void {
    this.editingClientId.set(client.id);
    this.clientForm.set({
      name: client.name,
      phoneNumber: client.phoneNumber || '',
      email: client.email || '',
      country: client.country || '',
      address: client.address || '',
      platform: client.platform || 'direct',
      status: client.status || 'New',
    });
    this.isClientModalOpen.set(true);
  }

  patchClient<K extends keyof ReturnType<typeof this.clientForm>>(
    key: K,
    value: ReturnType<typeof this.clientForm>[K],
  ): void {
    this.clientForm.update((f) => ({ ...f, [key]: value }));
  }

  saveClient(): void {
    const f = this.clientForm();
    if (!f.name.trim() || !f.phoneNumber.trim()) {
      this.toast.error(
        this.i18n.lang() === 'ru' ? 'Введите имя и телефон' : 'Name and phone are required',
      );
      return;
    }

    const editId = this.editingClientId();
    const obs = editId
      ? this.api.updateClient(editId, f)
      : this.api.createClient(f);

    obs.subscribe((res) => {
      if (res.success && res.data) {
        this.selectedId.set(res.data.id);
        this.isClientModalOpen.set(false);
        this.toast.success(this.i18n.t('saved'));
      } else {
        this.toast.error(res.error || 'Failed to save guest');
      }
    });
  }

  deleteClient(client: Client): void {
    if (!confirm(this.i18n.lang() === 'ru' ? `Удалить ${client.name}?` : `Delete ${client.name}?`)) {
      return;
    }
    this.api.deleteClient(client.id).subscribe((res) => {
      if (res.success) {
        this.selectedId.set(null);
        this.toast.success(this.i18n.t('delete'));
      } else {
        this.toast.error(res.error || 'Failed to delete guest');
      }
    });
  }

  createInquiryFromClient(client: Client): void {
    this.api
      .createRequest({
        title: `${this.i18n.t('inquiry')}: ${client.name}`,
        type: 'inquiry',
        priority: 'normal',
        source: client.platform === 'telegram' ? 'telegram' : 'manual',
        clientId: client.id,
      })
      .subscribe((res) => {
        if (res.success) {
          this.toast.success(
            this.i18n.lang() === 'ru' ? 'Запрос добавлен в очередь' : 'Request added to queue',
          );
        } else {
          this.toast.error(res.error || 'Failed to create request');
        }
      });
  }

  sendReply(): void {
    const client = this.selectedClient();
    const text = this.replyText().trim();
    if (!client || !text) return;

    this.isSending.set(true);
    const platform = client.platform === 'telegram' && client.platformId ? 'telegram' : 'direct';
    const recipient = platform === 'telegram' ? client.platformId! : client.id;

    this.api.sendMessage(recipient, text, platform).subscribe((res) => {
      this.isSending.set(false);
      if (res.success) {
        this.replyText.set('');
        this.api.loadBootstrap().subscribe();
      } else {
        this.toast.error(res.error || 'Failed to send message');
      }
    });
  }
}
