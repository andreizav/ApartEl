import { extractJson } from '../modules/ai/llm.service';
import { pickModel } from '../modules/ai/presets';
import { CryptoService } from './crypto.service';
import { addDays, nights, zonedTime } from './dates';
import { cleanFileName } from './files.service';
import { assertPublicUrl, isPrivateAddress } from './safe-fetch';

describe('secrets', () => {
  it('encrypts with a new nonce each time and refuses a changed value', () => {
    const c = new CryptoService();
    const [a, b] = [c.encrypt('ключ'), c.encrypt('ключ')];
    expect(a).not.toBe(b);
    expect(c.decrypt(a)).toBe('ключ');
    expect(c.decrypt(a.slice(0, -4) + 'AAA=')).toBeNull();
    expect(c.verify('id', c.sign('id'))).toBe(true);
    expect(c.verify('id2', c.sign('id'))).toBe(false);
  });
  it('does not start in production without a secret', () => {
    expect(() => CryptoService.readSecret({ NODE_ENV: 'production' })).toThrow('JWT_SECRET');
  });
});

describe('links', () => {
  it.each(['10.1.1.1', '127.0.0.1', '169.254.169.254', '192.168.31.125', '::1', '::ffff:10.0.0.1', 'fd00::1', 'x'])('%s is private', (a) =>
    expect(isPrivateAddress(a)).toBe(true),
  );
  it.each(['8.8.8.8', '2606:4700::1111'])('%s is public', (a) => expect(isPrivateAddress(a)).toBe(false));
  it.each(['http://example.com', 'https://127.0.0.1/', 'https://[::1]/', 'https://u:p@8.8.8.8/', 'file:///etc/passwd'])('refuses %s', (u) =>
    expect(assertPublicUrl(u)).rejects.toThrow(),
  );
});

describe('dates', () => {
  it('crosses months and clock changes', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(nights('2027-03-27', '2027-03-29')).toBe(2);
    expect(zonedTime('2027-07-01', '11:00', 'Europe/Kyiv').toISOString()).toBe('2027-07-01T08:00:00.000Z');
    expect(zonedTime('2027-01-01', '11:00', 'Europe/Kyiv').toISOString()).toBe('2027-01-01T09:00:00.000Z');
  });
});

describe('models', () => {
  const m = (id: string, vision: boolean | null = null) => ({ id, name: id, vision, tools: null });
  it('finds JSON in a chatty answer', () => {
    expect(extractJson('<think>hm {</think>Вот:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('нет')).toBeUndefined();
  });
  it('chooses a suitable model by itself', () => {
    expect(pickModel('openai', [m('text-embedding-3-small'), m('whisper-1'), m('gpt-5'), m('gpt-5-mini')])).toBe('gpt-5-mini');
    expect(pickModel('local', [m('Huihui-Qwen-abliterated-30b', true), m('Qwen4-35B', true), m('DeepSeek-700b', true)])).toBe('Qwen4-35B');
    expect(pickModel('groq', [m('whisper-large')])).toBeNull();
  });
});

it('restores Cyrillic file names and drops folders', () => {
  expect(cleanFileName(Buffer.from('../журнал.xlsx').toString('latin1'))).toBe('.._журнал.xlsx');
});
