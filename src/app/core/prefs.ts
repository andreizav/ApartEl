import { Injectable, effect, signal } from '@angular/core';

export type Lang = 'ru' | 'en';
const read = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
export const remember = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private window */ }
};

/** Language and theme of this device. */
@Injectable({ providedIn: 'root' })
export class Prefs {
  readonly lang = signal<Lang>(read('apartel_lang') === 'en' ? 'en' : 'ru');
  readonly theme = signal<'light' | 'dark' | 'auto'>((read('apartel_theme') as 'light' | 'dark') ?? 'auto');

  constructor() {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const paint = () => document.documentElement.classList.toggle('dark', this.theme() === 'dark' || (this.theme() === 'auto' && system.matches));
    system.addEventListener('change', paint);
    effect(() => {
      paint();
      remember('apartel_theme', this.theme() === 'auto' ? null : this.theme());
    });
    effect(() => {
      document.documentElement.lang = this.lang();
      remember('apartel_lang', this.lang());
    });
  }

  /** Both languages are written side by side where the text is used. */
  readonly t = (ru: string, en: string): string => (this.lang() === 'en' ? en : ru);

  readonly plural = (n: number, ru: [string, string, string], en: [string, string]): string => {
    if (this.lang() === 'en') return `${n} ${n === 1 ? en[0] : en[1]}`;
    const m = Math.abs(n) % 100;
    const d = m % 10;
    return `${n} ${m > 10 && m < 20 ? ru[2] : d === 1 ? ru[0] : d > 1 && d < 5 ? ru[1] : ru[2]}`;
  };
}
