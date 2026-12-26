/** Stays are whole days written as `YYYY-MM-DD`; arithmetic is done in UTC so clock changes do not matter. */
export const fromDay = (day: string): Date => new Date(`${day}T00:00:00Z`);
export const toDay = (d: Date): string => d.toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => {
  const d = fromDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
};
export const daysBetween = (a: string, b: string): number => Math.round((fromDay(b).getTime() - fromDay(a).getTime()) / 86_400_000);
export const monthStart = (day: string): string => `${day.slice(0, 7)}-01`;
export const addMonths = (day: string, n: number): string => {
  const d = fromDay(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + n);
  return toDay(d);
};
export const monthEnd = (day: string): string => addDays(addMonths(day, 1), -1);
export const isWeekend = (day: string): boolean => [0, 6].includes(fromDay(day).getUTCDay());

export function todayIn(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
  } catch {
    return toDay(new Date());
  }
}

/** Value for `<input type="datetime-local">` in the time zone of the workspace, and back. */
export function toLocalInput(iso: string | null, timezone: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)).replace(' ', 'T');
}
export function fromLocalInput(value: string, timezone: string): string | null {
  if (!value) return null;
  const wanted = Date.parse(`${value}:00Z`);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const shown = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short', timeStyle: 'medium' }).format(guess);
    guess += wanted - Date.parse(`${shown.replace(' ', 'T')}Z`);
  }
  return new Date(guess).toISOString();
}
