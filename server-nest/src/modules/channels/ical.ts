import { addDays, fromDay } from '../../shared/dates';

export interface CalendarEvent {
  uid: string;
  start: string;
  end: string;
  summary: string;
  description: string;
  cancelled: boolean;
}

const unescape = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** `20270103`, `20270103T140000Z` and `20270103T140000` all give the calendar day. */
function parseDay(value: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  return Number.isNaN(fromDay(day).getTime()) ? null : day;
}

/** Reads the busy periods of an iCalendar file. Returns `null` when it is not a calendar. */
export function parseCalendar(text: string): CalendarEvent[] | null {
  if (!/BEGIN:VCALENDAR/i.test(text)) return null;
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
  const events: CalendarEvent[] = [];
  let cur: Record<string, string> | null = null;
  let nested = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) {
      cur = {};
      nested = 0;
      continue;
    }
    if (!cur) continue;
    if (/^BEGIN:/i.test(line)) {
      nested++;
      continue;
    }
    if (/^END:VEVENT/i.test(line)) {
      const start = parseDay(cur['DTSTART'] ?? '');
      let end = parseDay(cur['DTEND'] ?? '');
      if (start) {
        if (!end || end <= start) end = addDays(start, 1);
        events.push({
          uid: cur['UID']?.trim() || `${start}_${end}`,
          start,
          end,
          summary: unescape(cur['SUMMARY'] ?? '').trim(),
          description: unescape(cur['DESCRIPTION'] ?? '').trim(),
          cancelled: /^cancelled$/i.test(cur['STATUS']?.trim() ?? ''),
        });
      }
      cur = null;
      continue;
    }
    if (/^END:/i.test(line)) {
      nested--;
      continue;
    }
    if (nested > 0) continue;
    const at = line.indexOf(':');
    if (at < 0) continue;
    // A quoted parameter may contain a colon: DTSTART;TZID="Europe/Kyiv:x":2027…
    const m = /^([A-Za-z-]+)((?:;[^:"]*(?:"[^"]*")?[^:"]*)*):(.*)$/.exec(line);
    if (m) cur[m[1].toUpperCase()] = m[3];
  }
  return events;
}

const esc = (v: string) => v.replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
const compact = (day: string) => day.replaceAll('-', '');

/** Busy dates only: guest names and phones never leave the workspace. */
export function writeCalendar(name: string, busy: { id: string; start: string; end: string }[], label: string): string {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ApartEl//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name)}`,
    ...busy.flatMap((b) => [
      'BEGIN:VEVENT',
      `UID:${b.id}@apartel`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(b.start)}`,
      `DTEND;VALUE=DATE:${compact(b.end)}`,
      `SUMMARY:${esc(label)}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export type ChannelName = 'airbnb' | 'booking' | 'vrbo' | 'other';

export function channelOf(url: string): ChannelName {
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();
  if (/(^|\.)airbnb\./.test(host)) return 'airbnb';
  if (/(^|\.)booking\.com$/.test(host)) return 'booking';
  if (/(^|\.)(vrbo|homeaway)\./.test(host)) return 'vrbo';
  return 'other';
}

/** Tells a real stay from dates that were only closed on the channel. */
export function describeEvent(channel: ChannelName, e: CalendarEvent): { blocked: boolean; guest: string; ref: string | null } {
  const ref = /\/details\/([A-Z0-9]{6,})/.exec(e.description)?.[1] ?? null;
  if (channel === 'airbnb') {
    const blocked = /not available|unavailable|blocked/i.test(e.summary);
    return { blocked, guest: blocked ? '' : 'Airbnb', ref };
  }
  // Booking.com names stays and closed dates alike, so they are kept as stays.
  if (channel === 'booking') return { blocked: false, guest: 'Booking.com', ref };
  const blocked = /^(blocked|not available|unavailable|closed)/i.test(e.summary);
  return { blocked, guest: blocked ? '' : e.summary.replace(/^reserved\s*-?\s*/i, '').slice(0, 160), ref };
}
