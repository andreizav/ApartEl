/** Stays are stored as whole days at midnight UTC and travel over the API as `YYYY-MM-DD`. */
export const toDay = (d: Date): string => d.toISOString().slice(0, 10);
export const fromDay = (day: string): Date => new Date(`${day.slice(0, 10)}T00:00:00.000Z`);

export const addDays = (day: string, n: number): string => {
  const d = fromDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
};

export const nights = (from: string, to: string): number => Math.round((fromDay(to).getTime() - fromDay(from).getTime()) / 86_400_000);

/** Day as people write it; the year appears only when it is not obvious. */
export function showDay(day: Date | string, lang?: string | null, now = new Date()): string {
  const d = typeof day === 'string' ? fromDay(day) : day;
  const far = d.getUTCFullYear() !== now.getUTCFullYear() && Math.abs(d.getTime() - now.getTime()) > 180 * 86_400_000;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ru-RU', {
    day: 'numeric',
    month: 'short',
    ...(far ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  })
    .format(d)
    .replace(/\s*г\.$/, '');
}
export const showStay = (from: Date | string, to: Date | string, lang?: string | null): string =>
  `${showDay(from, lang)} – ${showDay(to, lang)}`;

/** Today's calendar day in the workspace time zone. */
export function todayIn(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
  } catch {
    return toDay(now);
  }
}

/** Moment when the clock in `timezone` shows `day` and `time` (`HH:mm`). */
export function zonedTime(day: string, time: string, timezone: string): Date {
  const wanted = Date.parse(`${day}T${time}:00.000Z`);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const shown = new Intl.DateTimeFormat('sv-SE', {
      timeZone: timezone,
      dateStyle: 'short',
      timeStyle: 'medium',
    }).format(guess);
    guess += wanted - Date.parse(`${shown.replace(' ', 'T')}.000Z`);
  }
  return new Date(guess);
}
