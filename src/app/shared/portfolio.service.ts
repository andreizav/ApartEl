import { Injectable, signal } from '@angular/core';
import type {
  AppSettings,
  Booking,
  BookingSource,
  BookingStatus,
  ChannelMapping,
  Client,
  CurrencyCode,
  ICalConnection,
  InventoryCategory,
  OtaConfig,
  PropertyGroup,
  ServiceRequest,
  Staff,
  Tenant,
  Transaction,
  TransactionCategory,
} from './models';

export type {
  AppSettings,
  Booking,
  BookingSource,
  BookingStatus,
  ChannelMapping,
  ChatMessage,
  Client,
  CurrencyCode,
  ICalConnection,
  InventoryCategory,
  InventoryItem,
  OtaConfig,
  PropertyGroup,
  PropertyUnit,
  RequestPriority,
  RequestSource,
  RequestStatus,
  RequestType,
  ServiceRequest,
  Staff,
  Tenant,
  Transaction,
  TransactionCategory,
  TransactionSubCategory,
} from './models';

export interface BootstrapPayload {
  user?: Staff | null;
  tenant?: Tenant | null;
  portfolio?: PropertyGroup[];
  bookings?: Booking[];
  clients?: Client[];
  staff?: Staff[];
  transactions?: Transaction[];
  transactionCategories?: TransactionCategory[];
  inventory?: InventoryCategory[];
  requests?: ServiceRequest[];
  channelMappings?: ChannelMapping[];
  icalConnections?: ICalConnection[];
  otaConfigs?: Partial<Record<'airbnb' | 'booking' | 'expedia', OtaConfig>>;
  appSettings?: AppSettings;
}

@Injectable({ providedIn: 'root' })
export class PortfolioService {
  readonly exchangeRates = signal<Record<CurrencyCode, number>>({
    USD: 1,
    EUR: 0.92,
    ILS: 3.65,
    UAH: 41.5,
  });

  readonly loaded = signal(false);

  readonly tenant = signal<Tenant>({
    id: '',
    name: '',
    plan: 'Pro',
    status: 'Active',
    maxUnits: 9999,
    defaultCurrency: 'USD',
    features: { staffBot: true, multiCalendar: true, reports: true },
  });

  readonly currentUser = signal<Staff | null>(null);
  readonly portfolio = signal<PropertyGroup[]>([]);
  readonly bookings = signal<Booking[]>([]);
  readonly transactions = signal<Transaction[]>([]);
  readonly transactionCategories = signal<TransactionCategory[]>([]);
  readonly clients = signal<Client[]>([]);
  readonly staff = signal<Staff[]>([]);
  readonly requests = signal<ServiceRequest[]>([]);
  readonly inventory = signal<InventoryCategory[]>([]);
  readonly channelMappings = signal<ChannelMapping[]>([]);
  readonly icalConnections = signal<ICalConnection[]>([]);

  readonly otaConfigs = signal<Record<'airbnb' | 'booking' | 'expedia', OtaConfig>>({
    airbnb: { isEnabled: false },
    booking: { isEnabled: false },
    expedia: { isEnabled: false },
  });

  readonly appSettings = signal<AppSettings>({
    autoDraft: false,
    tgBotToken: '',
    tgAdminGroupId: '',
    aiApiKey: '',
    aiSystemPrompt: '',
    defaultCurrency: 'USD',
  });

  reset(): void {
    this.loaded.set(false);
    this.currentUser.set(null);
    this.portfolio.set([]);
    this.bookings.set([]);
    this.transactions.set([]);
    this.transactionCategories.set([]);
    this.clients.set([]);
    this.staff.set([]);
    this.requests.set([]);
    this.inventory.set([]);
    this.channelMappings.set([]);
    this.icalConnections.set([]);
    this.otaConfigs.set({
      airbnb: { isEnabled: false },
      booking: { isEnabled: false },
      expedia: { isEnabled: false },
    });
    this.appSettings.set({
      autoDraft: false,
      tgBotToken: '',
      tgAdminGroupId: '',
      aiApiKey: '',
      aiSystemPrompt: '',
      defaultCurrency: 'USD',
    });
  }

  applyBootstrap(data: BootstrapPayload): void {
    if (data.tenant) this.tenant.set(this.revive(data.tenant) as Tenant);
    if (data.user !== undefined) {
      this.currentUser.set(data.user ? (this.revive(data.user) as Staff) : null);
    }
    if (data.portfolio) this.portfolio.set(this.revive(data.portfolio) as PropertyGroup[]);
    if (data.bookings) this.bookings.set(this.revive(data.bookings) as Booking[]);
    if (data.clients) this.clients.set(this.revive(data.clients) as Client[]);
    if (data.staff) this.staff.set(this.revive(data.staff) as Staff[]);
    if (data.transactions) this.transactions.set(data.transactions);
    if (data.transactionCategories) this.transactionCategories.set(data.transactionCategories);
    if (data.inventory) this.inventory.set(data.inventory);
    if (data.requests) this.requests.set(this.revive(data.requests) as ServiceRequest[]);
    if (data.channelMappings) this.channelMappings.set(data.channelMappings);
    if (data.icalConnections) this.icalConnections.set(data.icalConnections);
    if (data.otaConfigs) {
      this.otaConfigs.update((cur) => ({
        ...cur,
        ...(data.otaConfigs as Partial<Record<'airbnb' | 'booking' | 'expedia', OtaConfig>>),
      }));
    }
    if (data.appSettings) this.appSettings.set(data.appSettings);
    this.loaded.set(true);
  }

  revive<T>(obj: T): T {
    if (typeof obj === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(obj)) {
      const d = new Date(obj);
      return (isNaN(d.getTime()) ? obj : d) as unknown as T;
    }
    if (Array.isArray(obj)) {
      return obj.map((item) => this.revive(item)) as unknown as T;
    }
    if (obj && typeof obj === 'object' && !(obj instanceof Date)) {
      const copy: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
        copy[key] = this.revive(value);
      }
      return copy as T;
    }
    return obj;
  }

  convertAmount(amount: number, from: string, to: string): number {
    const rates = this.exchangeRates();
    const rateSource = rates[from as CurrencyCode] ?? 1;
    const rateTarget = rates[to as CurrencyCode] ?? 1;
    return amount * (rateTarget / rateSource);
  }

  getUnitName(unitId: string | null | undefined): string {
    if (!unitId) return '';
    for (const g of this.portfolio()) {
      const unit = g.units.find((u) => u.id === unitId);
      if (unit) return unit.name;
    }
    return '';
  }

  getStaffName(staffId: string | null | undefined): string {
    if (!staffId) return '';
    return this.staff().find((s) => s.id === staffId)?.name ?? '';
  }

  getClientName(clientId: string | null | undefined): string {
    if (!clientId) return '';
    return this.clients().find((c) => c.id === clientId)?.name ?? '';
  }
}
