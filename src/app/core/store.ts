import { DestroyRef, Injectable, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { Api } from './api';
import { todayIn } from './dates';
import { Prefs } from './prefs';
import { Boot, Group, Member, Topic, Unit } from './types';

type Listener = (topics: Set<Topic>) => void;

/** Tells open screens which part of the workspace changed, on this or any other device. */
@Injectable({ providedIn: 'root' })
export class Live {
  private readonly api = inject(Api);
  private readonly listeners = new Set<Listener>();
  private pending = new Set<Topic>();
  private timer?: ReturnType<typeof setTimeout>;
  private control?: AbortController;
  readonly online = signal(true);

  listen(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Several changes at once lead to one reload. */
  touch(...topics: Topic[]) {
    for (const t of topics) this.pending.add(t);
    this.timer ??= setTimeout(() => {
      const now = this.pending;
      this.pending = new Set();
      this.timer = undefined;
      for (const fn of [...this.listeners]) fn(now);
    }, 120);
  }

  start() {
    this.stop();
    const control = (this.control = new AbortController());
    void (async () => {
      let pause = 1000;
      let first = true;
      while (!control.signal.aborted) {
        try {
          const res = await this.api.stream('/events', control.signal);
          this.online.set(true);
          // Something may have changed while the connection was down.
          if (!first) this.touch('bookings', 'tasks', 'inbox', 'team', 'units', 'finance', 'inventory', 'channels', 'imports', 'notifications', 'settings', 'ai');
          first = false;
          pause = 1000;
          const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value;
            const parts = buffer.split('\n\n');
            buffer = parts.pop()!;
            for (const p of parts) if (p.startsWith('data: ')) this.touch((JSON.parse(p.slice(6)) as { topic: Topic }).topic);
          }
        } catch { /* reconnect below */ }
        if (control.signal.aborted || !this.api.signedIn()) return;
        await new Promise((r) => setTimeout(r, pause));
        this.online.set(false);
        pause = Math.min(pause * 2, 30_000);
      }
    })();
  }

  stop() {
    this.control?.abort();
  }
}

export interface Loaded<T> {
  data: Signal<T | undefined>;
  error: Signal<string | null>;
  loading: Signal<boolean>;
  reload: () => void;
}

/**
 * Loads data for a screen and reloads it when its topics change. Signals read by `load`
 * before its first `await` are followed too. Old data stays visible during a reload.
 */
export function live<T>(load: () => Promise<T> | null, topics: Topic[] = []): Loaded<T> {
  const hub = inject(Live);
  const data = signal<T | undefined>(undefined);
  const error = signal<string | null>(null);
  const loading = signal(true);
  const tick = signal(0);
  let run = 0;
  effect(() => {
    tick();
    const mine = ++run;
    const work = load();
    if (!work) return;
    untracked(() => loading.set(true));
    work.then(
      (v) => { if (mine === run) { data.set(v); error.set(null); loading.set(false); } },
      (e: unknown) => { if (mine === run) { error.set(e instanceof Error ? e.message : String(e)); loading.set(false); } },
    );
  });
  const reload = () => tick.update((n) => n + 1);
  const off = hub.listen((changed) => { if (topics.some((t) => changed.has(t))) reload(); });
  inject(DestroyRef).onDestroy(() => { run = -1; off(); });
  return { data, error, loading, reload };
}

/** What every screen needs: who is signed in, the properties, the team and the counters. */
@Injectable({ providedIn: 'root' })
export class Store {
  private readonly api = inject(Api);
  private readonly prefs = inject(Prefs);
  private readonly hub = inject(Live);
  readonly boot = signal<Boot | null>(null);
  readonly error = signal<string | null>(null);

  readonly me = computed(() => this.boot()!.me);
  readonly ws = computed(() => this.boot()!.workspace);
  readonly manager = computed(() => this.boot()?.me.access !== 'staff');
  readonly owner = computed(() => this.boot()?.me.access === 'owner');
  readonly groups = computed<Group[]>(() => this.boot()?.groups ?? []);
  readonly units = computed<Unit[]>(() => this.groups().flatMap((g) => g.units));
  readonly activeUnits = computed(() => this.units().filter((u) => u.status !== 'Archived' && u.status !== 'Office'));
  readonly team = computed<Member[]>(() => this.boot()?.team ?? []);
  readonly today = computed(() => todayIn(this.boot()?.workspace.timezone ?? 'UTC'));
  private readonly unitMap = computed(() => new Map(this.units().map((u) => [u.id, u])));
  private readonly teamMap = computed(() => new Map(this.team().map((m) => [m.id, m])));

  constructor() {
    this.hub.listen((t) => {
      if (this.boot() && ['units', 'team', 'inbox', 'notifications', 'tasks', 'imports', 'settings', 'ai'].some((x) => t.has(x as Topic))) void this.load();
    });
  }

  unit(id: string | null | undefined): Unit | undefined { return id ? this.unitMap().get(id) : undefined; }
  member(id: string | null | undefined): Member | undefined { return id ? this.teamMap().get(id) : undefined; }

  async load(): Promise<boolean> {
    try {
      const first = !this.boot();
      const boot = await this.api.get<Boot>('/bootstrap');
      this.boot.set(boot);
      this.error.set(null);
      if (first) {
        this.prefs.lang.set(boot.me.language === 'en' ? 'en' : 'ru');
        this.hub.start();
      }
      return true;
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
      return false;
    }
  }

  signOut() {
    this.hub.stop();
    this.api.setToken(null);
    this.boot.set(null);
  }
}
