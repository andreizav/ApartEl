export type CurrencyCode = 'USD' | 'EUR' | 'ILS' | 'UAH';

export type RequestType = 'inquiry' | 'cleaning' | 'maintenance' | 'checkin' | 'other';
export type RequestStatus = 'open' | 'in_progress' | 'resolved' | 'archived';
export type RequestPriority = 'low' | 'normal' | 'high' | 'urgent';
export type RequestSource = 'manual' | 'telegram' | 'booking' | 'ota';

export interface Tenant {
  id: string;
  name: string;
  plan: string;
  status: string;
  maxUnits: number;
  defaultCurrency: CurrencyCode;
  features: {
    staffBot: boolean;
    multiCalendar: boolean;
    reports: boolean;
  };
}

export interface PropertyUnit {
  id: string;
  groupId?: string;
  name: string;
  internalName: string;
  officialAddress: string;
  basePrice: number;
  cleaningFee: number;
  wifiSsid: string;
  wifiPassword: string;
  accessCodes: string;
  status: 'Active' | 'Maintenance';
  airbnbListingId?: string;
  bookingListingId?: string;
  assignedCleanerId?: string | null;
  photos: string[];
}

export interface PropertyGroup {
  id: string;
  name: string;
  units: PropertyUnit[];
  expanded: boolean;
  isMerge?: boolean;
}

export type BookingSource = 'airbnb' | 'booking' | 'expedia' | 'direct' | 'blocked';
export type BookingStatus = 'confirmed' | 'pending' | 'checked_in' | 'checked_out' | 'cancelled';

export interface Booking {
  id: string;
  unitId: string;
  guestName: string;
  guestPhone: string;
  startDate: Date;
  endDate: Date;
  source: BookingSource;
  status: BookingStatus;
  price?: number;
  createdAt: Date;
  assignedCleanerId?: string | null;
  description?: string | null;
}

export interface ChatAttachment {
  name: string;
  type: string;
  size: number;
}

export interface ChatMessage {
  id: string;
  text: string;
  sender: 'client' | 'staff' | 'bot' | 'agent';
  timestamp: Date;
  status?: 'sent' | 'delivered' | 'read' | 'sending' | 'failed';
  platform?: 'whatsapp' | 'telegram' | 'direct';
  attachment?: ChatAttachment | null;
}

export interface Client {
  id: string;
  phoneNumber: string;
  name: string;
  email: string;
  address: string;
  country: string;
  avatar: string;
  platform: 'whatsapp' | 'telegram' | 'direct';
  platformId?: string | null;
  status: 'New' | 'Replied' | 'Archived';
  lastActive: Date;
  createdAt: Date;
  unreadCount: number;
  online: boolean;
  messages: ChatMessage[];
  previousBookings: number;
}

export interface Staff {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  avatar: string;
  status: 'Active' | 'Inactive';
  unreadCount: number;
  online: boolean;
  lastActive: Date;
}

export interface ServiceRequest {
  id: string;
  tenantId: string;
  type: RequestType;
  status: RequestStatus;
  priority: RequestPriority;
  source: RequestSource;
  title: string;
  description?: string | null;
  unitId?: string | null;
  bookingId?: string | null;
  clientId?: string | null;
  assigneeId?: string | null;
  dueDate?: Date | null;
  resolvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Transaction {
  id: string;
  tenantId?: string;
  date: string;
  property: string;
  category: string;
  subCategory: string;
  description: string;
  amount: number;
  currency: CurrencyCode;
  type: 'income' | 'expense';
  unitId?: string | null;
  bookingId?: string | null;
}

export interface TransactionSubCategory {
  id: string;
  categoryId: string;
  name: string;
}

export interface TransactionCategory {
  id: string;
  name: string;
  type: 'income' | 'expense';
  subCategories: TransactionSubCategory[];
}

export interface InventoryItem {
  id: string;
  categoryId?: string;
  name: string;
  quantity: number;
  price?: number;
  unitId?: string | null;
}

export interface InventoryCategory {
  id: string;
  name: string;
  items: InventoryItem[];
}

export interface ChannelMapping {
  id: string;
  unitId: string;
  unitName: string;
  groupName: string;
  airbnbId: string;
  bookingId: string;
  markup: number;
  isMapped: boolean;
  status: 'Active' | 'Inactive';
}

export interface ICalConnection {
  id: string;
  unitId: string;
  unitName: string;
  importUrl: string;
  exportUrl: string;
  lastSync: string;
}

export interface OtaConfig {
  isEnabled: boolean;
  clientId?: string;
  clientSecret?: string;
  hotelId?: string;
  username?: string;
  password?: string;
  apiKey?: string;
  sharedSecret?: string;
}

export interface AppSettings {
  autoDraft: boolean;
  tgBotToken: string;
  tgAdminGroupId: string;
  aiApiKey: string;
  aiSystemPrompt: string;
  defaultCurrency: CurrencyCode;
}
