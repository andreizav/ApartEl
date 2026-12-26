import { Injectable, computed, inject, signal } from '@angular/core';
import { Prefs, remember } from './prefs';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
type Query = Record<string, string | number | boolean | null | undefined>;
const KEY = 'apartel_token';

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly prefs = inject(Prefs);
  private readonly token = signal<string | null>((() => { try { return localStorage.getItem(KEY); } catch { return null; } })());
  readonly signedIn = computed(() => this.token() !== null);
  /** Set by the app: what to do when the session is over. */
  onExpired: () => void = () => undefined;

  setToken(token: string | null) {
    remember(KEY, token);
    this.token.set(token);
  }

  private headers(): Record<string, string> {
    const token = this.token();
    return { 'x-lang': this.prefs.lang(), ...(token ? { authorization: `Bearer ${token}` } : {}) };
  }

  private async send(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    const form = body instanceof FormData;
    let res: Response;
    try {
      res = await fetch(`/api${path}`, {
        method, signal, headers: { ...this.headers(), ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}) },
        body: form ? body : body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(this.prefs.t('Нет связи с сервером. Проверьте интернет.', 'No connection to the server. Check the internet.'), 0);
    }
    if (res.ok) return res;
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    if (res.status === 401 && this.token() && !path.startsWith('/auth/')) {
      this.setToken(null);
      this.onExpired();
    }
    throw new ApiError(data?.message ?? this.prefs.t(`Ошибка ${res.status}`, `Error ${res.status}`), res.status);
  }

  private async json<T>(method: string, path: string, body?: unknown): Promise<T> {
    return (await this.send(method, path, body)).json() as Promise<T>;
  }

  get<T>(path: string, query: Query = {}): Promise<T> {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== null && v !== undefined && v !== '') q.set(k, String(v));
    return this.json<T>('GET', q.size ? `${path}?${q}` : path);
  }
  post<T = unknown>(path: string, body: unknown = {}): Promise<T> { return this.json<T>('POST', path, body); }
  patch<T = unknown>(path: string, body: unknown): Promise<T> { return this.json<T>('PATCH', path, body); }
  put<T = unknown>(path: string, body: unknown): Promise<T> { return this.json<T>('PUT', path, body); }
  delete<T = unknown>(path: string): Promise<T> { return this.json<T>('DELETE', path); }

  upload<T>(path: string, files: File[], fields: Record<string, string> = {}, name = 'file'): Promise<T> {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    for (const f of files) form.append(name, f, f.name);
    return this.json<T>('POST', path, form);
  }

  stream(path: string, signal: AbortSignal): Promise<Response> { return this.send('GET', path, undefined, signal); }

  /** Downloads need the sign-in header, so a plain link would not work. */
  async download(path: string, fileName: string): Promise<void> {
    const url = URL.createObjectURL(await (await this.send('GET', path)).blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
