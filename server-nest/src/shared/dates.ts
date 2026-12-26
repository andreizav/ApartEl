/** Stays are stored as whole days at midnight UTC and travel over the API as `YYYY-MM-DD`. */
export const toDay = (d: Date): string => d.toISOString().slice(0, 10);
export const fromDay = (day: string): Date => new Date(`${day.slice(0, 10)}T00:00:00.000Z`);

export const addDays = (day: string, n: number): string => {
  const d = fromDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
};

export const nights = (from: string, to: string): number => Math.round((fromDay(to).getTime() - fromDay(from).getTime()) / 86_400_000);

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
