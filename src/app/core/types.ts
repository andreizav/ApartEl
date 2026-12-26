export type Access = 'owner' | 'manager' | 'staff';
export type Topic = 'bookings' | 'tasks' | 'inbox' | 'team' | 'units' | 'finance' | 'inventory' | 'channels' | 'imports' | 'notifications' | 'settings' | 'ai';

export interface Photo { ref: string; url: string }
export interface Unit {
  id: string; groupId: string; name: string; status: 'Active' | 'Maintenance' | 'Archived' | 'Office'; aliases: string; officialAddress: string | null;
  basePrice: number; cleaningFee: number; maxGuests: number | null; bedrooms: number | null; wifiSsid?: string | null; wifiPassword?: string | null;
  accessCodes?: string | null; checkInInfo?: string | null; houseRules: string | null; description: string | null; notes: string | null;
  airbnbUrl: string | null; bookingUrl: string | null; assignedCleanerId: string | null; photos: Photo[];
}
export interface Group { id: string; name: string; units: Unit[] }
export interface Member {
  id: string; name: string; role: string; email: string; phone: string; status: 'Active' | 'Inactive'; access: Access; language: string; payRate: number | null;
  unreadCount: number; lastActive: string | null; canSignIn: boolean; telegram: boolean; invitePending: boolean;
}
export interface Workspace {
  id: string; name: string; defaultCurrency: string; timezone: string; locale: 'ru' | 'en'; checkInTime: string; checkOutTime: string;
  houseInfo: string; cleaningChecklist: string; autoCleaning: boolean; autoIncome: boolean; replyMode: 'off' | 'draft' | 'auto'; aiLocalOnly: boolean; aiSystemPrompt: string;
  syncMinutes: number; lastSyncAt: string | null;
}
export interface Boot {
  me: { id: string; tenantId: string; name: string; email: string; access: Access; language: 'ru' | 'en' };
  workspace: Workspace; groups: Group[]; team: Member[];
  counts: { inbox: number; notifications: number; tasks: number; imports: number };
  ai: { ready: boolean; configured: boolean; name: string | null };
  telegram: { connected: boolean; error: string | null };
  whatsapp: { connected: boolean; mode: 'off' | 'qr' | 'cloud' };
}

export type Source = 'direct' | 'airbnb' | 'booking' | 'vrbo' | 'expedia' | 'other' | 'blocked';
export type BookingStatus = 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
export interface Booking {
  id: string; unitId: string; guestName: string; guestPhone: string | null; startDate: string; endDate: string; source: Source; status: BookingStatus;
  price: number; currency: string | null; paid: number; commission: number; guests: number | null; description: string | null; externalRef: string | null;
  feedId: string | null; clientId: string | null;
}
export type TaskType = 'cleaning' | 'maintenance' | 'checkin' | 'inquiry' | 'other';
export type TaskStatus = 'open' | 'in_progress' | 'resolved' | 'archived';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export interface Task {
  id: string; type: TaskType; status: TaskStatus; priority: Priority; source: string; title: string; description: string | null; unitId: string | null;
  bookingId: string | null; clientId: string | null; assigneeId: string | null; dueDate: string | null; resolvedAt: string | null; createdAt: string;
  cost: number | null; result: string | null; auto: boolean; checklist: { text: string; done: boolean }[]; photos: Photo[];
}
export interface Client {
  id: string; name: string; phoneNumber: string | null; email: string | null; country: string | null; language: string | null; notes: string | null;
  platform: string | null; status: string; lastActive: string | null; unreadCount: number; aiDraft: string | null; aiMuted: boolean; stays?: number; hasMessages?: boolean;
}
export interface ChatFile { name: string; mime: string; size: number; url: string | null }
export interface ChatMessage {
  id: string; text: string; sender: 'client' | 'agent' | 'bot' | 'staff'; at: string; platform: string | null; status: string | null; error: string | null; author: string | null; file: ChatFile | null;
}
interface LastMessage { text: string; sender: string; at: string }
export interface Threads {
  guests: { id: string; name: string; platform: string | null; unread: number; archived: boolean; hasDraft: boolean; last: LastMessage | null }[];
  team: { id: string; name: string; role: string; unread: number; telegram: boolean; last: LastMessage | null }[];
}
export interface Item {
  id: string; name: string; category: string; quantity: number; minQuantity: number; measure: string | null; price: number; unitId: string | null;
}
export interface Tx {
  id: string; date: string; type: 'income' | 'expense'; amount: number; currency: string; category: string | null; subCategory: string | null; description: string | null;
  unitId: string | null; property: string | null; bookingId: string | null; source: string; receipt: string | null;
  groupId: string | null; staffId: string | null; workerId: string | null; account: string | null; rate: number | null; oneOff: boolean; internal: boolean;
}
export interface ReportCell { plan: number | null; fact: number; file: boolean }
export interface ReportLine { category: string; months: ReportCell[] }
export interface ProfitReport { year: number; currency: string; sections: { type: 'income' | 'expense'; name: string | null; lines: ReportLine[] }[]; missingRates: string[] }
export interface WorkRow { name: string; count: number; total: number; days: Record<string, number> }
export interface Works { currency: string; days: string[]; total: number; count: number; people: (WorkRow & { units: WorkRow[] })[] }
export interface CashBox { account: string; currency: string; income: number; expense: number; count: number; last: string; balance: number }
export interface Summary {
  currency: string; income: number; expense: number; profit: number; internal: { income: number; expense: number }; nightsSold: number; nightsAvailable: number; occupancy: number; adr: number; revpar: number;
  categories: { type: 'income' | 'expense'; name: string; amount: number }[];
  units: { unitId: string | null; name: string | null; income: number; expense: number; profit: number; nights: number }[];
  months: { month: string; income: number; expense: number }[];
  sources: { source: Source; nights: number }[]; ratesUpdatedAt: string | null; missingRates: string[];
}
export interface Channels {
  syncMinutes: number; lastSyncAt: string | null;
  units: { unitId: string; exportUrl: string; feeds: { id: string; channel: string; importUrl: string; lastSyncAt: string | null; lastError: string | null; lastCount: number }[] }[];
}
export type Entity = 'units' | 'bookings' | 'transactions' | 'inventory' | 'clients' | 'staff' | 'categories' | 'plans' | 'rates';
export interface ImportNote { tone: 'good' | 'warn' | 'info'; ru: string; en: string }
export interface ImportRow { id: string; entity: Entity; data: Record<string, string | number | null>; state: 'new' | 'update' | 'duplicate' | 'error'; issues: string[]; include: boolean }
export interface ImportJob {
  id: string; fileName: string; fileUrl: string; status: 'queued' | 'reading' | 'review' | 'saving' | 'done' | 'failed' | 'undone'; progress: number; method: string | null;
  provider: string | null; error: string | null; createdAt: string; counts: Partial<Record<Entity, { total: number; ready: number; attention: number }>>;
  summary: { created: Partial<Record<Entity, number>>; skipped: string[] } | null; notes: ImportNote[]; rows?: ImportRow[];
}
export interface Provider {
  id: string; kind: string; name: string; baseUrl: string; model: string; enabled: boolean; priority: number; hasKey: boolean; lastOkAt: string | null; lastError: string | null;
  usage?: { calls: number; tokens: number; averageMs: number };
}
export interface Preset { kind: string; name: string; baseUrl: string; keyUrl: string | null }
export interface ModelInfo { id: string; name: string; vision: boolean | null; tools: boolean | null }
export interface ProviderTest { ok: boolean; provider: Provider; models: ModelInfo[]; auto: string | null; needsKey: boolean; error: string | null }
export interface AssistantAction { id: string; kind: string; title: string; lines: string[]; status: 'pending' | 'done' | 'declined' | 'failed'; error?: string }
export interface AssistantLine { id: string; role: 'user' | 'assistant'; text: string; at: string; actions: AssistantAction[]; sources: string[] }
export interface Notice { id: string; kind: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }
export interface Integrations {
  telegram: { connected: boolean; bot: string | null; error: string | null; group: boolean; groupCode: string | null };
  whatsapp: { mode: 'off' | 'qr' | 'cloud'; phone: string | null; error: string | null; qr: string | null; status: 'off' | 'starting' | 'qr' | 'connected' | 'error'; verifyToken: string | null };
  publicUrl: string | null;
}
