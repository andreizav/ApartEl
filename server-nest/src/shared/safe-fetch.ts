import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { badRequest } from './app-error';

const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
] as const) {
  blocked.addSubnet(net, bits, 'ipv6');
}

export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const ip = mapped ?? address;
  const family = isIP(ip);
  if (!family) return true;
  return blocked.check(ip, family === 6 ? 'ipv6' : 'ipv4');
}

/** Accepts only addresses on the public internet, so a pasted link cannot reach the home network. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcal:/i, 'https:'));
  } catch {
    throw badRequest('Это не похоже на ссылку', 'This does not look like a link');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw badRequest('Нужна обычная ссылка https://', 'A plain https:// link is required');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((r) => r.address);
  } catch {
    throw badRequest('Не удалось найти такой сайт', 'The site could not be found');
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw badRequest('Эта ссылка ведёт во внутреннюю сеть', 'This link points to a private network');
  }
  return url;
}

export interface FetchedText {
  status: number;
  text: string;
  url: string;
}

/** GET with every redirect checked, a time limit and a size limit. */
export async function fetchPublicText(
  raw: string,
  { maxBytes = 5_000_000, timeoutMs = 20_000, headers = {} as Record<string, string> } = {},
): Promise<FetchedText> {
  let url = await assertPublicUrl(raw);
  const signal = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(url, { redirect: 'manual', signal, headers: { 'user-agent': 'ApartEl/2 (calendar sync)', ...headers } });
    const next = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && next) {
      await res.body?.cancel();
      url = await assertPublicUrl(new URL(next, url).toString());
      continue;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body ?? []) {
      size += chunk.length;
      if (size > maxBytes) throw badRequest('Ответ сайта слишком большой', 'The response is too large');
      chunks.push(chunk);
    }
    return { status: res.status, text: Buffer.concat(chunks).toString('utf8'), url: url.toString() };
  }
  throw badRequest('Слишком много перенаправлений', 'Too many redirects');
}
