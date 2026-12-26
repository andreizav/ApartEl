import { Injectable, inject } from '@angular/core';
import { daysBetween, fromDay } from './dates';
import { Prefs } from './prefs';
import { Store } from './store';
import { BookingStatus, Entity, Priority, Source, TaskStatus, TaskType } from './types';

/** Numbers, dates and names of states in the language of the reader. */
@Injectable({ providedIn: 'root' })
export class Format {
  private readonly prefs = inject(Prefs);
  private readonly store = inject(Store);
  private readonly t = this.prefs.t;
  private readonly cache = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();

  private locale() { return this.prefs.lang() === 'en' ? 'en-GB' : 'ru-RU'; }
  private date(options: Intl.DateTimeFormatOptions) {
    const key = this.locale() + JSON.stringify(options);
    if (!this.cache.has(key)) this.cache.set(key, new Intl.DateTimeFormat(this.locale(), options));
    return this.cache.get(key) as Intl.DateTimeFormat;
  }

  money(amount: number, currency?: string | null, digits?: number): string {
    const code = currency || this.store.boot()?.workspace.defaultCurrency || 'USD';
    const whole = digits ?? (Number.isInteger(amount) ? 0 : 2);
    const key = `${this.locale()}${code}${whole}`;
    try {
      if (!this.cache.has(key)) this.cache.set(key, new Intl.NumberFormat(this.locale(), { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', minimumFractionDigits: whole, maximumFractionDigits: whole }));
      return (this.cache.get(key) as Intl.NumberFormat).format(amount);
    } catch {
      return `${amount} ${code}`;
    }
  }
  number(n: number): string { return n.toLocaleString(this.locale()); }

  /** `3 янв.`; the year is shown only when it could be mistaken. */
  day(day: string, weekday = false): string {
    const today = this.store.today();
    const other = day.slice(0, 4) !== today.slice(0, 4) && Math.abs(daysBetween(today, day)) > 180;
    return this.date({ day: 'numeric', month: 'short', ...(other ? { year: 'numeric' } : {}), ...(weekday ? { weekday: 'short' } : {}), timeZone: 'UTC' }).format(fromDay(day)).replace(' г.', '');
  }
  range(from: string, to: string): string { return `${this.day(from)} – ${this.day(to)}`; }
  month(day: string, long = true): string {
    const text = this.date({ month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(fromDay(day)).replace(' г.', '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  weekday(day: string): string { return this.date({ weekday: 'short', timeZone: 'UTC' }).format(fromDay(day)); }
  time(iso: string): string { return this.date({ hour: '2-digit', minute: '2-digit', timeZone: this.store.boot()?.workspace.timezone }).format(new Date(iso)); }
  moment(iso: string): string {
    return this.date({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: this.store.boot()?.workspace.timezone }).format(new Date(iso));
  }
  /** `10:24` for today, otherwise the date. */
  when(iso: string): string {
    const zone = this.store.boot()?.workspace.timezone;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(iso));
    return day === this.store.today() ? this.time(iso) : this.day(day);
  }
  dayOf(iso: string): string { return new Intl.DateTimeFormat('en-CA', { timeZone: this.store.boot()?.workspace.timezone }).format(new Date(iso)); }
  relative(day: string): string {
    const n = Math.round((fromDay(day).getTime() - fromDay(this.store.today()).getTime()) / 86_400_000);
    return n === 0 ? this.t('Сегодня', 'Today') : n === 1 ? this.t('Завтра', 'Tomorrow') : n === -1 ? this.t('Вчера', 'Yesterday') : this.day(day, true);
  }

  source(s: string): string {
    const names: Record<Source, string> = {
      direct: this.t('Напрямую', 'Direct'), airbnb: 'Airbnb', booking: 'Booking.com', vrbo: 'Vrbo', expedia: 'Expedia', other: this.t('Другое', 'Other'), blocked: this.t('Закрыто', 'Closed'),
    };
    return names[s as Source] ?? s;
  }
  status(s: BookingStatus): string {
    return { pending: this.t('Ожидает', 'Pending'), confirmed: this.t('Подтверждена', 'Confirmed'), checked_in: this.t('Живёт', 'Checked in'), checked_out: this.t('Выехал', 'Checked out'), cancelled: this.t('Отменена', 'Cancelled') }[s];
  }
  taskType(s: TaskType): string {
    return { cleaning: this.t('Уборка', 'Cleaning'), maintenance: this.t('Ремонт', 'Repairs'), checkin: this.t('Заселение', 'Check-in'), inquiry: this.t('Вопрос гостя', 'Guest question'), other: this.t('Другое', 'Other') }[s] ?? s;
  }
  taskStatus(s: TaskStatus): string {
    return { open: this.t('Новая', 'New'), in_progress: this.t('В работе', 'In progress'), resolved: this.t('Готово', 'Done'), archived: this.t('Архив', 'Archived') }[s];
  }
  priority(s: Priority): string {
    return { low: this.t('Низкая', 'Low'), normal: this.t('Обычная', 'Normal'), high: this.t('Важная', 'High'), urgent: this.t('Срочно', 'Urgent') }[s];
  }
  access(s: string): string {
    return { owner: this.t('Владелец', 'Owner'), manager: this.t('Управляющий', 'Manager'), staff: this.t('Сотрудник', 'Team member') }[s] ?? s;
  }
  entity(s: Entity): string {
    return { units: this.t('Объекты', 'Properties'), bookings: this.t('Брони', 'Bookings'), transactions: this.t('Операции', 'Transactions'), inventory: this.t('Инвентарь', 'Supplies'), clients: this.t('Гости', 'Guests'), staff: this.t('Команда', 'Team'), categories: this.t('Статьи', 'Items'), plans: this.t('План и факт', 'Plan and fact'), rates: this.t('Курсы', 'Rates') }[s];
  }
}
