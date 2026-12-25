import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthTokenService } from './auth-token.service';
import { BootstrapPayload, PortfolioService } from './portfolio.service';
import type {
  AppSettings,
  Booking,
  ChannelMapping,
  Client,
  CurrencyCode,
  ICalConnection,
  InventoryCategory,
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
} from './models';

export interface ApiResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface CreateRequestPayload {
  title: string;
  description?: string;
  type?: RequestType;
  status?: RequestStatus;
  priority?: RequestPriority;
  source?: RequestSource;
  unitId?: string | null;
  bookingId?: string | null;
  clientId?: string | null;
  assigneeId?: string | null;
  dueDate?: string | null;
}

export interface UpdateRequestPayload {
  title?: string;
  description?: string | null;
  type?: RequestType;
  status?: RequestStatus;
  priority?: RequestPriority;
  unitId?: string | null;
  bookingId?: string | null;
  clientId?: string | null;
  assigneeId?: string | null;
  dueDate?: string | null;
}

export interface BookingPayload {
  unitId: string;
  startDate: string;
  endDate: string;
  guestName?: string;
  guestPhone?: string | null;
  source?: Booking['source'];
  status?: Booking['status'];
  price?: number;
  assignedCleanerId?: string | null;
  description?: string | null;
}

export interface UnitPayload {
  groupId?: string;
  name?: string;
  internalName?: string;
  officialAddress?: string;
  basePrice?: number;
  cleaningFee?: number;
  wifiSsid?: string;
  wifiPassword?: string;
  accessCodes?: string;
  status?: 'Active' | 'Maintenance';
  assignedCleanerId?: string | null;
  airbnbListingId?: string;
  bookingListingId?: string;
  photos?: string[];
}

export interface TransactionPayload {
  date?: string;
  property?: string;
  category?: string;
  subCategory?: string;
  description?: string;
  amount?: number;
  currency?: CurrencyCode;
  type?: 'income' | 'expense';
  unitId?: string | null;
  bookingId?: string | null;
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    const body = err.error;
    if (typeof body === 'string' && body.trim()) return body;
    if (body && typeof body === 'object') {
      const obj = body as { message?: string | string[]; error?: string };
      if (Array.isArray(obj.message) && obj.message.length > 0) {
        return obj.message.join('; ');
      }
      if (typeof obj.message === 'string' && obj.message.trim()) {
        return obj.message;
      }
      if (typeof obj.error === 'string' && obj.error.trim()) {
        return obj.error;
      }
    }
    if (err.status === 0) return 'Server unreachable';
  }
  return fallback;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly portfolio = inject(PortfolioService);
  private readonly tokenService = inject(AuthTokenService);
  private readonly apiUrl = environment.apiUrl.replace(/\/$/, '');

  checkHealth(): Observable<{ ok: boolean; db: string }> {
    return this.http
      .get<{ status: string; db: string }>(`${this.apiUrl}/api/health`)
      .pipe(
        map((res) => ({ ok: res.status === 'ok', db: res.db })),
        catchError(() => of({ ok: false, db: 'disconnected' })),
      );
  }

  login(email: string, password: string): Observable<ApiResult> {
    return this.http
      .post<{ token: string; user: Staff; tenant: Tenant }>(
        `${this.apiUrl}/api/auth/login`,
        { email: email.trim(), password },
      )
      .pipe(
        switchMap((res) => {
          this.tokenService.setToken(res.token);
          return this.loadBootstrap();
        }),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Login failed') }),
        ),
      );
  }

  register(orgName: string, email: string, password: string): Observable<ApiResult> {
    return this.http
      .post<{ token: string; user: Staff; tenant: Tenant }>(
        `${this.apiUrl}/api/auth/register`,
        { orgName: orgName.trim(), email: email.trim(), password },
      )
      .pipe(
        switchMap((res) => {
          this.tokenService.setToken(res.token);
          return this.loadBootstrap();
        }),
        map(() => ({ success: true })),
        catchError((err) =>
          of({
            success: false,
            error: extractErrorMessage(err, 'Registration failed'),
          }),
        ),
      );
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ApiResult> {
    return this.http
      .patch(`${this.apiUrl}/api/auth/password`, { currentPassword, newPassword })
      .pipe(
        map(() => ({ success: true })),
        catchError((err) =>
          of({
            success: false,
            error: extractErrorMessage(err, 'Failed to change password'),
          }),
        ),
      );
  }

  logout(): void {
    const token = this.tokenService.getToken();
    if (token) {
      this.http
        .post(`${this.apiUrl}/api/auth/logout`, {})
        .pipe(catchError(() => of(null)))
        .subscribe();
    }
    this.tokenService.clear();
    this.portfolio.reset();
  }

  loadBootstrap(): Observable<void> {
    return this.http
      .get<BootstrapPayload>(`${this.apiUrl}/api/bootstrap`)
      .pipe(
        tap((data) => this.portfolio.applyBootstrap(data)),
        map(() => undefined),
      );
  }

  ensureBootstrapped(): Observable<boolean> {
    if (this.portfolio.loaded()) return of(true);
    return this.loadBootstrap().pipe(
      map(() => true),
      catchError(() => {
        this.tokenService.clear();
        this.portfolio.reset();
        return of(false);
      }),
    );
  }

  clearWorkspace(): Observable<ApiResult> {
    return this.http.post(`${this.apiUrl}/api/bootstrap/clear`, {}).pipe(
      switchMap(() => this.loadBootstrap()),
      map(() => ({ success: true })),
      catchError((err) =>
        of({
          success: false,
          error: extractErrorMessage(err, 'Failed to clear workspace'),
        }),
      ),
    );
  }

  // --- Portfolio ---
  createGroup(name: string): Observable<ApiResult<PropertyGroup>> {
    return this.http
      .post<PropertyGroup>(`${this.apiUrl}/api/portfolio/groups`, { name })
      .pipe(
        tap((group) => this.portfolio.portfolio.update((list) => [...list, group])),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to create group') }),
        ),
      );
  }

  updateGroup(groupId: string, patch: { name?: string; expanded?: boolean }): Observable<ApiResult<PropertyGroup>> {
    return this.http
      .patch<PropertyGroup>(`${this.apiUrl}/api/portfolio/groups/${groupId}`, patch)
      .pipe(
        tap((updated) =>
          this.portfolio.portfolio.update((list) =>
            list.map((g) => (g.id === groupId ? updated : g)),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update group') }),
        ),
      );
  }

  deleteGroup(groupId: string): Observable<ApiResult> {
    return this.http
      .delete(`${this.apiUrl}/api/portfolio/groups/${groupId}`)
      .pipe(
        tap(() =>
          this.portfolio.portfolio.update((list) =>
            list.filter((g) => g.id !== groupId),
          ),
        ),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to delete group') }),
        ),
      );
  }

  createUnit(payload: UnitPayload & { groupId: string; name: string }): Observable<ApiResult<PropertyUnit>> {
    return this.http
      .post<PropertyUnit>(`${this.apiUrl}/api/portfolio/units`, payload)
      .pipe(
        tap((unit) =>
          this.portfolio.portfolio.update((groups) =>
            groups.map((g) =>
              g.id === payload.groupId
                ? { ...g, expanded: true, units: [...g.units, unit] }
                : g,
            ),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to create unit') }),
        ),
      );
  }

  updateUnit(unitId: string, payload: UnitPayload): Observable<ApiResult<PropertyUnit>> {
    return this.http
      .patch<PropertyUnit>(`${this.apiUrl}/api/portfolio/units/${unitId}`, payload)
      .pipe(
        tap((unit) =>
          this.portfolio.portfolio.update((groups) =>
            groups.map((g) => ({
              ...g,
              units: g.units.map((u) => (u.id === unitId ? unit : u)),
            })),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update unit') }),
        ),
      );
  }

  deleteUnit(unitId: string): Observable<ApiResult> {
    return this.http
      .delete<{ ok: boolean; tenant: Tenant | null }>(
        `${this.apiUrl}/api/portfolio/units/${unitId}`,
      )
      .pipe(
        tap((res) => {
          if (res.tenant) this.portfolio.tenant.set(res.tenant);
          this.portfolio.portfolio.update((groups) =>
            groups.map((g) => ({
              ...g,
              units: g.units.filter((u) => u.id !== unitId),
            })),
          );
          this.portfolio.bookings.update((list) => list.filter((b) => b.unitId !== unitId));
          this.portfolio.channelMappings.update((list) =>
            list.filter((m) => m.unitId !== unitId),
          );
          this.portfolio.icalConnections.update((list) =>
            list.filter((c) => c.unitId !== unitId),
          );
        }),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to delete unit') }),
        ),
      );
  }

  updatePortfolio(portfolio: PropertyGroup[]): Observable<ApiResult<PropertyGroup[]>> {
    return this.http
      .put<PropertyGroup[]>(`${this.apiUrl}/api/portfolio`, portfolio)
      .pipe(
        tap((data) => this.portfolio.portfolio.set(data)),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to save portfolio') }),
        ),
      );
  }

  // --- Bookings ---
  createBooking(payload: BookingPayload): Observable<ApiResult<Booking>> {
    return this.http
      .post<{ success: boolean; booking: Booking }>(
        `${this.apiUrl}/api/bookings`,
        payload,
      )
      .pipe(
        map((res) => this.portfolio.revive(res.booking) as Booking),
        tap((booking) =>
          this.portfolio.bookings.update((list) => [booking, ...list]),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to create booking') }),
        ),
      );
  }

  updateBooking(id: string, payload: Partial<BookingPayload>): Observable<ApiResult<Booking>> {
    return this.http
      .patch<{ success: boolean; booking: Booking }>(
        `${this.apiUrl}/api/bookings/${id}`,
        payload,
      )
      .pipe(
        map((res) => this.portfolio.revive(res.booking) as Booking),
        tap((updated) =>
          this.portfolio.bookings.update((list) =>
            list.map((b) => (b.id === id ? updated : b)),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update booking') }),
        ),
      );
  }

  deleteBooking(id: string): Observable<ApiResult> {
    return this.http.delete(`${this.apiUrl}/api/bookings/${id}`).pipe(
      tap(() =>
        this.portfolio.bookings.update((list) => list.filter((b) => b.id !== id)),
      ),
      map(() => ({ success: true })),
      catchError((err) =>
        of({ success: false, error: extractErrorMessage(err, 'Failed to delete booking') }),
      ),
    );
  }

  // --- Unified Requests ---
  fetchRequests(filters?: { status?: string; type?: string; assigneeId?: string }): Observable<ServiceRequest[]> {
    let params = new HttpParams();
    if (filters?.status) params = params.set('status', filters.status);
    if (filters?.type) params = params.set('type', filters.type);
    if (filters?.assigneeId) params = params.set('assigneeId', filters.assigneeId);
    return this.http
      .get<ServiceRequest[]>(`${this.apiUrl}/api/requests`, { params })
      .pipe(
        map((list) => this.portfolio.revive(list) as ServiceRequest[]),
        tap((list) => {
          if (!filters) this.portfolio.requests.set(list);
        }),
      );
  }

  createRequest(payload: CreateRequestPayload): Observable<ApiResult<ServiceRequest>> {
    return this.http
      .post<ServiceRequest>(`${this.apiUrl}/api/requests`, payload)
      .pipe(
        map((r) => this.portfolio.revive(r) as ServiceRequest),
        tap((created) => {
          this.portfolio.requests.update((list) => [created, ...list]);
          if (created.type === 'cleaning' && created.bookingId && created.assigneeId) {
            this.portfolio.bookings.update((list) =>
              list.map((b) =>
                b.id === created.bookingId
                  ? { ...b, assignedCleanerId: created.assigneeId }
                  : b,
              ),
            );
          }
        }),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to create request') }),
        ),
      );
  }

  updateRequest(id: string, payload: UpdateRequestPayload): Observable<ApiResult<ServiceRequest>> {
    return this.http
      .patch<ServiceRequest>(`${this.apiUrl}/api/requests/${id}`, payload)
      .pipe(
        map((r) => this.portfolio.revive(r) as ServiceRequest),
        tap((updated) =>
          this.portfolio.requests.update((list) =>
            list.map((r) => (r.id === id ? updated : r)),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update request') }),
        ),
      );
  }

  deleteRequest(id: string): Observable<ApiResult> {
    return this.http.delete(`${this.apiUrl}/api/requests/${id}`).pipe(
      tap(() =>
        this.portfolio.requests.update((list) => list.filter((r) => r.id !== id)),
      ),
      map(() => ({ success: true })),
      catchError((err) =>
        of({ success: false, error: extractErrorMessage(err, 'Failed to delete request') }),
      ),
    );
  }

  // --- Clients ---
  createClient(payload: {
    phoneNumber: string;
    name: string;
    email?: string;
    address?: string;
    country?: string;
    platform?: 'whatsapp' | 'telegram' | 'direct';
    status?: 'New' | 'Replied' | 'Archived';
    previousBookings?: number;
  }): Observable<ApiResult<Client>> {
    return this.http
      .post<Client>(`${this.apiUrl}/api/clients`, payload)
      .pipe(
        map((c) => this.portfolio.revive(c) as Client),
        tap((created) =>
          this.portfolio.clients.update((list) => {
            const exists = list.some((c) => c.id === created.id);
            return exists
              ? list.map((c) => (c.id === created.id ? created : c))
              : [created, ...list];
          }),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to save guest') }),
        ),
      );
  }

  updateClient(
    clientId: string,
    payload: {
      phoneNumber?: string;
      name?: string;
      email?: string;
      address?: string;
      country?: string;
      platform?: 'whatsapp' | 'telegram' | 'direct';
      status?: 'New' | 'Replied' | 'Archived';
      previousBookings?: number;
    },
  ): Observable<ApiResult<Client>> {
    return this.http
      .patch<Client>(
        `${this.apiUrl}/api/clients/${encodeURIComponent(clientId)}`,
        payload,
      )
      .pipe(
        map((c) => this.portfolio.revive(c) as Client),
        tap((updated) =>
          this.portfolio.clients.update((list) =>
            list.map((c) => (c.id === updated.id ? updated : c)),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update guest') }),
        ),
      );
  }

  markClientRead(clientId: string): void {
    this.portfolio.clients.update((list) =>
      list.map((c) => (c.id === clientId ? { ...c, unreadCount: 0 } : c)),
    );
    this.http
      .post(`${this.apiUrl}/api/clients/${encodeURIComponent(clientId)}/read`, {})
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  deleteClient(clientId: string): Observable<ApiResult> {
    return this.http
      .delete(`${this.apiUrl}/api/clients/${encodeURIComponent(clientId)}`)
      .pipe(
        tap(() =>
          this.portfolio.clients.update((list) =>
            list.filter((c) => c.id !== clientId),
          ),
        ),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to delete guest') }),
        ),
      );
  }

  // --- Messages ---
  sendMessage(
    recipientId: string,
    text: string,
    platform: 'telegram' | 'whatsapp' | 'direct' = 'direct',
  ): Observable<ApiResult> {
    return this.http
      .post<{ success: boolean }>(`${this.apiUrl}/api/messages/send`, {
        recipientId,
        text,
        platform,
      })
      .pipe(
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to send message') }),
        ),
      );
  }

  sendFile(
    recipientId: string,
    file: File,
    platform: 'telegram' = 'telegram',
    caption = '',
  ): Observable<ApiResult> {
    const formData = new FormData();
    formData.append('recipientId', recipientId);
    formData.append('file', file);
    formData.append('platform', platform);
    if (caption) formData.append('caption', caption);
    return this.http
      .post(`${this.apiUrl}/api/messages/send/attachment`, formData)
      .pipe(
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to send file') }),
        ),
      );
  }

  // --- Staff ---
  addStaff(payload: {
    name: string;
    role: string;
    email: string;
    phone?: string;
    status?: 'Active' | 'Inactive';
  }): Observable<ApiResult<Staff>> {
    return this.http.post<Staff>(`${this.apiUrl}/api/staff`, payload).pipe(
      map((s) => this.portfolio.revive(s) as Staff),
      tap((created) => this.portfolio.staff.update((list) => [...list, created])),
      map((data) => ({ success: true, data })),
      catchError((err) =>
        of({ success: false, error: extractErrorMessage(err, 'Failed to add staff') }),
      ),
    );
  }

  updateStaff(
    id: string,
    payload: {
      name?: string;
      role?: string;
      email?: string;
      phone?: string;
      status?: 'Active' | 'Inactive';
    },
  ): Observable<ApiResult<Staff>> {
    return this.http
      .patch<Staff>(`${this.apiUrl}/api/staff/${id}`, payload)
      .pipe(
        map((s) => this.portfolio.revive(s) as Staff),
        tap((updated) =>
          this.portfolio.staff.update((list) =>
            list.map((m) => (m.id === id ? updated : m)),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update staff') }),
        ),
      );
  }

  deleteStaff(id: string): Observable<ApiResult> {
    return this.http.delete(`${this.apiUrl}/api/staff/${id}`).pipe(
      tap(() =>
        this.portfolio.staff.update((list) => list.filter((m) => m.id !== id)),
      ),
      map(() => ({ success: true })),
      catchError((err) =>
        of({ success: false, error: extractErrorMessage(err, 'Failed to delete staff') }),
      ),
    );
  }

  // --- Transactions & Categories ---
  createTransaction(payload: TransactionPayload & { date: string; amount: number; type: 'income' | 'expense' }): Observable<ApiResult<Transaction>> {
    return this.http
      .post<Transaction>(`${this.apiUrl}/api/transactions`, payload)
      .pipe(
        tap((created) =>
          this.portfolio.transactions.update((list) => [created, ...list]),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to create transaction') }),
        ),
      );
  }

  updateTransaction(id: string, payload: TransactionPayload): Observable<ApiResult<Transaction>> {
    return this.http
      .patch<Transaction>(`${this.apiUrl}/api/transactions/${id}`, payload)
      .pipe(
        tap((updated) =>
          this.portfolio.transactions.update((list) =>
            list.map((t) => (t.id === id ? updated : t)),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update transaction') }),
        ),
      );
  }

  deleteTransaction(id: string): Observable<ApiResult> {
    return this.http.delete(`${this.apiUrl}/api/transactions/${id}`).pipe(
      tap(() =>
        this.portfolio.transactions.update((list) =>
          list.filter((t) => t.id !== id),
        ),
      ),
      map(() => ({ success: true })),
      catchError((err) =>
        of({ success: false, error: extractErrorMessage(err, 'Failed to delete transaction') }),
      ),
    );
  }

  loadCategories(): Observable<TransactionCategory[]> {
    return this.http
      .get<TransactionCategory[]>(`${this.apiUrl}/api/transactions/categories`)
      .pipe(tap((cats) => this.portfolio.transactionCategories.set(cats)));
  }

  createCategory(name: string, type: 'income' | 'expense'): Observable<ApiResult<TransactionCategory>> {
    return this.http
      .post<TransactionCategory>(`${this.apiUrl}/api/transactions/categories`, {
        name,
        type,
      })
      .pipe(
        tap((cat) =>
          this.portfolio.transactionCategories.update((list) => [...list, cat]),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to create category') }),
        ),
      );
  }

  updateCategory(id: string, name: string, type: 'income' | 'expense'): Observable<ApiResult<TransactionCategory>> {
    return this.http
      .patch<TransactionCategory>(
        `${this.apiUrl}/api/transactions/categories/${id}`,
        { name, type },
      )
      .pipe(
        tap((updated) =>
          this.portfolio.transactionCategories.update((list) =>
            list.map((c) => (c.id === id ? updated : c)),
          ),
        ),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update category') }),
        ),
      );
  }

  deleteCategory(id: string): Observable<ApiResult> {
    return this.http
      .delete(`${this.apiUrl}/api/transactions/categories/${id}`)
      .pipe(
        tap(() =>
          this.portfolio.transactionCategories.update((list) =>
            list.filter((c) => c.id !== id),
          ),
        ),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to delete category') }),
        ),
      );
  }

  createSubCategory(categoryId: string, name: string): Observable<ApiResult> {
    return this.http
      .post(`${this.apiUrl}/api/transactions/subcategories`, { categoryId, name })
      .pipe(
        switchMap(() => this.loadCategories()),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to create subcategory') }),
        ),
      );
  }

  deleteSubCategory(id: string): Observable<ApiResult> {
    return this.http
      .delete(`${this.apiUrl}/api/transactions/subcategories/${id}`)
      .pipe(
        switchMap(() => this.loadCategories()),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to delete subcategory') }),
        ),
      );
  }

  syncUnitIncome(unitId: string): Observable<ApiResult<{ synced: number; transactions: Transaction[] }>> {
    return this.http
      .post<{ synced: number; transactions: Transaction[] }>(
        `${this.apiUrl}/api/transactions/sync-unit-income/${unitId}`,
        {},
      )
      .pipe(
        tap((res) => {
          if (res.transactions.length > 0) {
            this.portfolio.transactions.update((list) => [
              ...res.transactions,
              ...list,
            ]);
          }
        }),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to sync income') }),
        ),
      );
  }

  // --- Inventory ---
  updateInventory(inventory: InventoryCategory[]): Observable<ApiResult<InventoryCategory[]>> {
    return this.http
      .put<InventoryCategory[]>(`${this.apiUrl}/api/inventory`, inventory)
      .pipe(
        tap((data) => this.portfolio.inventory.set(data)),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to save inventory') }),
        ),
      );
  }

  refillInventoryItem(
    categoryId: string,
    itemId: string,
    quantity: number,
    price: number,
  ): Observable<ApiResult<InventoryCategory[]>> {
    return this.http
      .post<InventoryCategory[]>(`${this.apiUrl}/api/inventory/refill`, {
        categoryId,
        itemId,
        quantity,
        price,
      })
      .pipe(
        tap((data) => this.portfolio.inventory.set(data)),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to refill stock') }),
        ),
      );
  }

  updateInventoryStock(itemId: string, quantityDelta: number): Observable<ApiResult<{ newQuantity: number }>> {
    return this.http
      .post<{ success: boolean; newQuantity: number }>(
        `${this.apiUrl}/api/inventory/stock`,
        { itemId, quantityDelta },
      )
      .pipe(
        tap((res) =>
          this.portfolio.inventory.update((cats) =>
            cats.map((c) => ({
              ...c,
              items: c.items.map((i) =>
                i.id === itemId ? { ...i, quantity: res.newQuantity } : i,
              ),
            })),
          ),
        ),
        map((res) => ({ success: true, data: { newQuantity: res.newQuantity } })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to update stock') }),
        ),
      );
  }

  // --- Channels ---
  syncChannels(): Observable<ApiResult<{ channelMappings: ChannelMapping[]; icalConnections: ICalConnection[] }>> {
    return this.http
      .post<{ channelMappings: ChannelMapping[]; icalConnections: ICalConnection[] }>(
        `${this.apiUrl}/api/channels/sync`,
        {},
      )
      .pipe(
        tap((res) => {
          this.portfolio.channelMappings.set(res.channelMappings);
          this.portfolio.icalConnections.set(res.icalConnections);
        }),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to sync channels') }),
        ),
      );
  }

  updateChannelMappings(mappings: ChannelMapping[]): Observable<ApiResult<ChannelMapping[]>> {
    return this.http
      .put<ChannelMapping[]>(`${this.apiUrl}/api/channels/mappings`, mappings)
      .pipe(
        tap((data) => this.portfolio.channelMappings.set(data)),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to save mappings') }),
        ),
      );
  }

  updateIcalConnections(connections: ICalConnection[]): Observable<ApiResult<ICalConnection[]>> {
    return this.http
      .put<ICalConnection[]>(`${this.apiUrl}/api/channels/ical`, connections)
      .pipe(
        tap((data) => this.portfolio.icalConnections.set(data)),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to save iCal links') }),
        ),
      );
  }

  updateOtaConfigs(
    configs: Partial<Record<'airbnb' | 'booking' | 'expedia', OtaConfig>>,
  ): Observable<ApiResult> {
    return this.http
      .put<Record<'airbnb' | 'booking' | 'expedia', OtaConfig>>(
        `${this.apiUrl}/api/channels/ota`,
        configs,
      )
      .pipe(
        tap((data) => this.portfolio.otaConfigs.set(data)),
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to save OTA config') }),
        ),
      );
  }

  // --- Settings & Telegram ---
  updateSettings(
    settings: Partial<AppSettings> & { name?: string },
  ): Observable<ApiResult<AppSettings>> {
    return this.http
      .put<AppSettings>(`${this.apiUrl}/api/settings`, settings)
      .pipe(
        tap((data) => {
          this.portfolio.appSettings.set(data);
          this.portfolio.tenant.update((t) => ({
            ...t,
            ...(settings.name?.trim() ? { name: settings.name.trim() } : {}),
            ...(data.defaultCurrency ? { defaultCurrency: data.defaultCurrency } : {}),
          }));
        }),
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to save settings') }),
        ),
      );
  }

  testTelegram(token: string, chatId: string): Observable<ApiResult> {
    return this.http
      .post(`${this.apiUrl}/api/settings/telegram/test`, { token, chatId })
      .pipe(
        map(() => ({ success: true })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Telegram test failed') }),
        ),
      );
  }

  syncTelegram(): Observable<ApiResult<{ count: number }>> {
    return this.http
      .post<{ success: boolean; count?: number; error?: string }>(
        `${this.apiUrl}/api/settings/telegram/sync`,
        {},
      )
      .pipe(
        switchMap((res) => {
          if (!res.success) {
            return of({ success: false, error: res.error || 'Telegram sync failed' });
          }
          const count = res.count ?? 0;
          if (count > 0) {
            return this.loadBootstrap().pipe(
              map(() => ({ success: true, data: { count } })),
            );
          }
          return of({ success: true, data: { count } });
        }),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Telegram sync failed') }),
        ),
      );
  }

  // --- Scraper ---
  scrapeUrl(url: string): Observable<ApiResult<{ title: string; image: string }>> {
    return this.http
      .get<{ title: string; image: string }>(`${this.apiUrl}/api/scraper`, {
        params: { url },
      })
      .pipe(
        map((data) => ({ success: true, data })),
        catchError((err) =>
          of({ success: false, error: extractErrorMessage(err, 'Failed to fetch listing info') }),
        ),
      );
  }
}
