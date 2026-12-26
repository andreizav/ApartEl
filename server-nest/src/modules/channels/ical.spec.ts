import { channelOf, describeEvent, parseCalendar, writeCalendar } from './ical';

const wrap = (...lines: string[]) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', ...lines, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');

describe('iCalendar', () => {
  it('reads folded lines, quoted parameters, times and alarms', () => {
    const text = wrap(
      'UID:1@airbnb.com',
      'DTSTART;TZID="Europe/Kyiv:x":20270103T140000',
      'DTEND;VALUE=DATE:20270105',
      'SUMMARY:Reser',
      ' ved',
      'DESCRIPTION:https://www.airbnb.com/hosting/reservations/details/HMABC12345\\nPhone',
      'BEGIN:VALARM',
      'SUMMARY:Alarm',
      'END:VALARM',
    );
    const [e] = parseCalendar(text)!;
    expect(e).toMatchObject({ uid: '1@airbnb.com', start: '2027-01-03', end: '2027-01-05', summary: 'Reserved', cancelled: false });
    expect(describeEvent('airbnb', e)).toEqual({ blocked: false, guest: 'Airbnb', ref: 'HMABC12345' });
  });
  it('gives one night when the end is missing and refuses other files', () => {
    expect(parseCalendar(wrap('UID:2', 'DTSTART:20270103'))![0].end).toBe('2027-01-04');
    expect(parseCalendar('<html></html>')).toBeNull();
  });
  it('reads back what it writes', () => {
    const [e] = parseCalendar(writeCalendar('A, B', [{ id: 'b1', start: '2027-01-03', end: '2027-01-05' }], 'Reserved'))!;
    expect(e).toMatchObject({ uid: 'b1@apartel', start: '2027-01-03', end: '2027-01-05' });
  });
  it('recognises channels by the real host only', () => {
    expect(channelOf('https://www.airbnb.co.uk/x.ics')).toBe('airbnb');
    expect(channelOf('https://ical.booking.com/v1/export')).toBe('booking');
    expect(channelOf('https://evil.com/airbnb.com')).toBe('other');
  });
});
