import { Injectable, inject, signal } from '@angular/core';

export interface Toast { id: number; kind: 'ok' | 'bad'; text: string }
export interface Question { title: string; text?: string; action: string; danger?: boolean; done: (yes: boolean) => void }

@Injectable({ providedIn: 'root' })
export class Notes {
  private next = 1;
  readonly toasts = signal<Toast[]>([]);
  readonly question = signal<Question | null>(null);

  show(text: string, kind: Toast['kind'] = 'ok') {
    const id = this.next++;
    this.toasts.update((l) => [...l.slice(-2), { id, kind, text }]);
    setTimeout(() => this.drop(id), kind === 'bad' ? 8000 : 3500);
  }
  drop(id: number) { this.toasts.update((l) => l.filter((t) => t.id !== id)); }

  confirm(q: Omit<Question, 'done'>): Promise<boolean> {
    return new Promise((resolve) => this.question.set({ ...q, done: (yes) => { this.question.set(null); resolve(yes); } }));
  }
}

/** Runs one action at a time, shows its error and, if given, a confirmation. */
export class Busy {
  readonly on = signal(false);
  constructor(private readonly notes: Notes) {}
  async run<T>(work: () => Promise<T>, done?: string): Promise<T | undefined> {
    if (this.on()) return undefined;
    this.on.set(true);
    try {
      const result = await work();
      if (done) this.notes.show(done);
      return result;
    } catch (e) {
      this.notes.show(e instanceof Error ? e.message : String(e), 'bad');
      return undefined;
    } finally {
      this.on.set(false);
    }
  }
}
export const busy = (): Busy => new Busy(inject(Notes));

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Browsers hide the clipboard on plain http pages, which is how a home server is opened.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0';
    (document.querySelector('dialog[open]') ?? document.body).append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}
