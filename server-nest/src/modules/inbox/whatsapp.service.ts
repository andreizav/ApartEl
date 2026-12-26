import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import type { WAMessage, WASocket } from 'baileys';
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as QRCode from 'qrcode';
import { badRequest, errorText } from '../../shared/app-error';
import { CryptoService } from '../../shared/crypto.service';
import { EventsService } from '../../shared/events.service';
import { FilesService, MAX_FILE_BYTES } from '../../shared/files.service';
import { PrismaService } from '../../shared/prisma.service';
import { phoneDigits } from '../bookings/bookings.service';
import { Attachment, InboxService, Outgoing } from './inbox.service';

const GRAPH = `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION?.trim() || 'v23.0'}`;

type Status = 'off' | 'starting' | 'qr' | 'connected' | 'error';
interface Session {
  status: Status;
  qr: string | null;
  sock?: WASocket;
  stopped: boolean;
  retry: number;
  timer?: NodeJS.Timeout;
}

/** WhatsApp in two ways: a linked phone (QR code) or the official Cloud API. */
@Injectable()
export class WhatsappService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly sessions = new Map<string, Session>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly files: FilesService,
    private readonly events: EventsService,
    private readonly inbox: InboxService,
  ) {
    inbox.register('whatsapp', (tenantId, to, message) => this.deliver(tenantId, to, message));
  }

  async onApplicationBootstrap() {
    const linked = await this.prisma.tenant.findMany({ where: { waMode: 'qr' }, select: { id: true } });
    for (const t of linked) {
      if (await this.prisma.whatsappKey.count({ where: { tenantId: t.id, key: 'creds' } })) void this.open(t.id);
    }
  }

  onModuleDestroy() {
    for (const s of this.sessions.values()) this.stop(s);
  }

  private stop(s: Session) {
    s.stopped = true;
    clearTimeout(s.timer);
    void s.sock?.end(undefined).catch(() => undefined);
  }

  async status(tenantId: string) {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const s = this.sessions.get(tenantId);
    return {
      mode: t.waMode,
      phone: t.waPhone,
      error: t.waError,
      qr: s?.qr ?? null,
      status: t.waMode === 'cloud' ? (t.waError ? 'error' : 'connected') : t.waMode === 'qr' ? (s?.status ?? 'off') : 'off',
      verifyToken: t.waVerifyToken,
    };
  }

  /** Begins linking a phone. The QR code appears in `status` within a few seconds. */
  async startQr(tenantId: string) {
    const current = this.sessions.get(tenantId);
    if (current && ['connected', 'starting', 'qr'].includes(current.status)) return this.status(tenantId);
    await this.prisma.whatsappKey.deleteMany({ where: { tenantId } });
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { waMode: 'qr', waError: null, waPhone: null } });
    void this.open(tenantId);
    return this.status(tenantId);
  }

  async connectCloud(tenantId: string, input: { phoneId: string; token: string; secret: string }) {
    const res = await fetch(`${GRAPH}/${encodeURIComponent(input.phoneId)}?fields=display_phone_number`, {
      headers: { authorization: `Bearer ${input.token}` },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { display_phone_number?: string; error?: { message?: string } } | null;
    if (!res?.ok || !body?.display_phone_number) {
      const why = body?.error?.message?.slice(0, 160) ?? 'no connection';
      throw badRequest(`Meta не приняла данные: ${why}`, `Meta rejected the data: ${why}`);
    }
    await this.unlink(tenantId);
    const taken = await this.prisma.tenant.findFirst({ where: { waCloudPhoneId: input.phoneId, waMode: 'cloud', id: { not: tenantId } } });
    if (taken) throw badRequest('Этот номер уже подключён к другой организации', 'This number is already connected to another workspace');
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        waMode: 'cloud',
        waPhone: body.display_phone_number,
        waCloudPhoneId: input.phoneId,
        waError: null,
        waCloudToken: this.crypto.encrypt(input.token),
        waCloudSecret: this.crypto.encrypt(input.secret),
        waVerifyToken: this.crypto.token(18),
      },
    });
    this.events.emit(tenantId, 'settings');
    return this.status(tenantId);
  }

  async disconnect(tenantId: string) {
    await this.unlink(tenantId);
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        waMode: 'off',
        waPhone: null,
        waError: null,
        waCloudToken: null,
        waCloudSecret: null,
        waCloudPhoneId: null,
        waVerifyToken: null,
      },
    });
    this.events.emit(tenantId, 'settings');
    return { ok: true };
  }

  private async unlink(tenantId: string) {
    const s = this.sessions.get(tenantId);
    if (s) {
      if (s.status === 'connected') await s.sock?.logout().catch(() => undefined);
      this.stop(s);
      this.sessions.delete(tenantId);
    }
    await this.prisma.whatsappKey.deleteMany({ where: { tenantId } });
  }

  // ---- linked phone -------------------------------------------------------

  private async open(tenantId: string, retry = 0) {
    const previous = this.sessions.get(tenantId);
    if (previous) this.stop(previous);
    const session: Session = { status: 'starting', qr: null, stopped: false, retry };
    this.sessions.set(tenantId, session);
    try {
      // The library is an ES module and is loaded only when WhatsApp is used.
      const wa = await import('baileys');
      const pino = (await import('pino')).default;
      const { state, save } = await this.authState(tenantId, wa);
      const sock = wa.makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }) as never,
        browser: wa.Browsers.appropriate('ApartEl'),
        markOnlineOnConnect: false,
        syncFullHistory: false,
      });
      session.sock = sock;
      sock.ev.on('creds.update', () => void save());
      sock.ev.on('connection.update', (u) => void this.onConnection(tenantId, session, u, wa.DisconnectReason.loggedOut));
      sock.ev.on('messages.upsert', ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const m of messages) {
          this.onMessage(tenantId, m, wa).catch((e: unknown) => this.logger.warn(`WhatsApp message was not saved: ${errorText(e)}`));
        }
      });
    } catch (error) {
      session.status = 'error';
      this.logger.warn(`WhatsApp did not start: ${errorText(error)}`);
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { waError: 'start' } });
      this.events.emit(tenantId, 'settings');
    }
  }

  private async onConnection(
    tenantId: string,
    s: Session,
    u: { connection?: string; qr?: string; lastDisconnect?: { error?: Error } },
    loggedOut: number,
  ) {
    if (s.stopped) return;
    if (u.qr) {
      s.qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 });
      s.status = 'qr';
    }
    if (u.connection === 'open') {
      Object.assign(s, { status: 'connected', qr: null, retry: 0 });
      const phone = s.sock?.user?.id.split(/[:@]/)[0];
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { waPhone: phone ? `+${phone}` : null, waError: null } });
    }
    if (u.connection === 'close') {
      const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
      const wasShowingQr = s.status === 'qr';
      if (code === loggedOut || (wasShowingQr && code === 408)) {
        this.stop(s);
        this.sessions.delete(tenantId);
        await this.prisma.whatsappKey.deleteMany({ where: { tenantId } });
        await this.prisma.tenant.update({
          where: { id: tenantId },
          data: { waMode: 'off', waPhone: null, waError: code === loggedOut ? 'unlinked' : 'qr-expired' },
        });
      } else {
        // 515 is the normal restart right after the QR code was scanned.
        s.status = 'starting';
        const delay = code === 515 ? 500 : Math.min(2000 * 2 ** s.retry, 120_000);
        s.timer = setTimeout(() => void this.open(tenantId, s.retry + 1), delay);
      }
    }
    this.events.emit(tenantId, 'settings');
  }

  /** Session keys are kept encrypted in the database, so a restart needs no new QR code. */
  private async authState(tenantId: string, wa: typeof import('baileys')) {
    const { BufferJSON, initAuthCreds, proto } = wa;
    const read = async (key: string): Promise<unknown> => {
      const row = await this.prisma.whatsappKey.findUnique({ where: { tenantId_key: { tenantId, key } } });
      const plain = this.crypto.decrypt(row?.value);
      return plain ? JSON.parse(plain, BufferJSON.reviver) : null;
    };
    const write = async (key: string, value: unknown) => {
      if (value === null || value === undefined) {
        await this.prisma.whatsappKey.deleteMany({ where: { tenantId, key } });
        return;
      }
      const text = this.crypto.encrypt(JSON.stringify(value, BufferJSON.replacer));
      await this.prisma.whatsappKey.upsert({
        where: { tenantId_key: { tenantId, key } },
        update: { value: text },
        create: { tenantId, key, value: text },
      });
    };
    const creds = ((await read('creds')) as ReturnType<typeof initAuthCreds> | null) ?? initAuthCreds();
    return {
      save: () => write('creds', creds),
      state: {
        creds,
        keys: {
          get: async (type: string, ids: string[]) => {
            const out: Record<string, never> = {};
            await Promise.all(
              ids.map(async (id) => {
                let value = await read(`${type}-${id}`);
                if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value);
                if (value) out[id] = value as never;
              }),
            );
            return out;
          },
          set: async (data: Record<string, Record<string, unknown> | undefined>) => {
            for (const [type, group] of Object.entries(data)) {
              for (const [id, value] of Object.entries(group ?? {})) await write(`${type}-${id}`, value);
            }
          },
        },
      } as never,
    };
  }

  private async onMessage(tenantId: string, m: WAMessage, wa: typeof import('baileys')) {
    const key = m.key as WAMessage['key'] & { remoteJidAlt?: string };
    const jid = key.remoteJid ?? '';
    // Private chats only: groups, channels and statuses are not customer messages.
    if (!/@(s\.whatsapp\.net|lid)$/.test(jid) || !key.id) return;
    const phoneJid = [jid, key.remoteJidAlt ?? ''].find((x) => x.endsWith('@s.whatsapp.net'));
    const digits = phoneJid?.split(/[:@]/)[0] ?? '';
    const c = wa.normalizeMessageContent(m.message);
    if (!c) return;
    const text =
      c.conversation ||
      c.extendedTextMessage?.text ||
      c.imageMessage?.caption ||
      c.documentMessage?.caption ||
      c.videoMessage?.caption ||
      '';
    const media = c.imageMessage ?? c.documentMessage ?? c.audioMessage ?? c.videoMessage;
    const at = new Date(Number(m.messageTimestamp ?? Date.now() / 1000) * 1000);
    const platformId = digits || jid;

    if (key.fromMe) {
      // An answer typed on the phone itself: show it here as well.
      const id = `whatsapp:${tenantId}:${key.id}`;
      const client = await this.prisma.client.findFirst({ where: { tenantId, platform: 'whatsapp', platformId } });
      if (!client || !text || (await this.prisma.message.findUnique({ where: { id } }))) return;
      await new Promise((r) => setTimeout(r, 1500));
      await this.prisma.message
        .create({ data: { id, tenantId, clientId: client.id, text, sender: 'agent', platform: 'whatsapp', status: 'sent', timestamp: at } })
        .catch(() => undefined);
      await this.prisma.client.update({ where: { id: client.id }, data: { unreadCount: 0, aiDraft: null, lastActive: at } });
      this.events.emit(tenantId, 'inbox', client.id);
      return;
    }
    let file: Attachment | undefined;
    if (media && Number(media.fileLength ?? 0) <= MAX_FILE_BYTES) {
      const data = await wa.downloadMediaMessage(m, 'buffer', {}).catch(() => null);
      if (data) file = await this.keep(tenantId, Buffer.from(data), media.mimetype ?? '', c.documentMessage?.fileName ?? '');
    }
    if (!text && !file) return;
    await this.inbox.receive(tenantId, {
      platform: 'whatsapp',
      platformId,
      externalId: key.id,
      name: m.pushName || (digits ? `+${digits}` : 'WhatsApp'),
      phone: digits ? `+${digits}` : undefined,
      text,
      file,
      at,
    });
  }

  private async keep(tenantId: string, data: Buffer, mimeRaw: string, name: string): Promise<Attachment | undefined> {
    const mime = mimeRaw.split(';')[0] || 'application/octet-stream';
    try {
      const saved = mime.startsWith('image/')
        ? await this.files.savePhoto(tenantId, { name: name || 'photo.jpg', mime, data })
        : await this.files.save(tenantId, { name: name || (mime.startsWith('audio/') ? 'voice.ogg' : 'file'), mime, data });
      return { fileId: saved.id, name: saved.name, mime: saved.mime, size: saved.size };
    } catch {
      return undefined;
    }
  }

  // ---- sending ------------------------------------------------------------

  private async deliver(tenantId: string, to: string, m: Outgoing): Promise<string> {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    if (t.waMode === 'cloud') return this.deliverCloud(tenantId, to, m);
    const s = this.sessions.get(tenantId);
    if (t.waMode !== 'qr' || s?.status !== 'connected' || !s.sock) throw new Error('WhatsApp is not connected');
    let jid = to.includes('@') ? to : `${phoneDigits(to)}@s.whatsapp.net`;
    if (jid.endsWith('@s.whatsapp.net')) {
      const found = (await s.sock.onWhatsApp(jid))?.[0];
      if (!found?.exists) throw new Error('This number has no WhatsApp');
      jid = found.jid;
    }
    const sent = await s.sock.sendMessage(
      jid,
      m.file
        ? m.file.mime.startsWith('image/')
          ? { image: m.file.data, caption: m.text || undefined }
          : { document: m.file.data, mimetype: m.file.mime, fileName: m.file.name, caption: m.text || undefined }
        : { text: m.text },
    );
    return sent?.key.id ?? '';
  }

  private async cloudToken(tenantId: string) {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const token = this.crypto.decrypt(t.waCloudToken);
    if (!token || !t.waCloudPhoneId) throw new Error('WhatsApp is not connected');
    return { token, phoneId: t.waCloudPhoneId };
  }

  private async graph<T>(token: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${GRAPH}/${path}`, {
      method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(30_000),
      headers: { authorization: `Bearer ${token}`, ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } };
    if (!res.ok) {
      // 131047: the guest wrote more than 24 hours ago, so WhatsApp only accepts approved templates.
      if (json.error?.code === 131047) throw new Error('More than 24 hours since the guest wrote');
      throw new Error(json.error?.message?.slice(0, 200) ?? `error ${res.status}`);
    }
    return json;
  }

  private async deliverCloud(tenantId: string, to: string, m: Outgoing): Promise<string> {
    const { token, phoneId } = await this.cloudToken(tenantId);
    let payload: Record<string, unknown> = { type: 'text', text: { body: m.text.slice(0, 4096) } };
    if (m.file) {
      const form = new FormData();
      form.append('messaging_product', 'whatsapp');
      form.append('file', new Blob([new Uint8Array(m.file.data)], { type: m.file.mime }), m.file.name);
      const media = await this.graph<{ id: string }>(token, `${phoneId}/media`, form);
      const type = /^image\/(jpeg|png)$/.test(m.file.mime) ? 'image' : 'document';
      payload = {
        type,
        [type]: {
          id: media.id,
          ...(m.text ? { caption: m.text.slice(0, 1024) } : {}),
          ...(type === 'document' ? { filename: m.file.name } : {}),
        },
      };
    }
    const sent = await this.graph<{ messages?: { id: string }[] }>(token, `${phoneId}/messages`, {
      messaging_product: 'whatsapp',
      to: phoneDigits(to),
      ...payload,
    });
    return sent.messages?.[0]?.id ?? '';
  }

  // ---- Cloud API webhook --------------------------------------------------

  async verifyWebhook(token: string): Promise<boolean> {
    return Boolean(token && (await this.prisma.tenant.count({ where: { waMode: 'cloud', waVerifyToken: token } })));
  }

  /** Accepts a notification only with a valid signature of the workspace that owns the number. */
  async onWebhook(raw: Buffer | undefined, signature: string | undefined, body: CloudWebhook): Promise<boolean> {
    if (!raw || !signature) return false;
    let accepted = false;
    for (const change of (body.entry ?? []).flatMap((e) => e.changes ?? [])) {
      const v = change.value;
      const phoneId = v?.metadata?.phone_number_id;
      const tenant = phoneId ? await this.prisma.tenant.findFirst({ where: { waMode: 'cloud', waCloudPhoneId: phoneId } }) : null;
      const secret = this.crypto.decrypt(tenant?.waCloudSecret);
      if (!tenant || !secret || !v) continue;
      const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`);
      const given = Buffer.from(signature);
      if (expected.length !== given.length || !timingSafeEqual(expected, given)) continue;
      accepted = true;
      for (const m of v.messages ?? []) {
        const media = m.image ?? m.document ?? m.audio ?? m.video;
        const file = media ? await this.fetchCloudFile(tenant.id, media).catch(() => undefined) : undefined;
        const text = m.text?.body ?? media?.caption ?? m.button?.text ?? '';
        if (!text && !file) continue;
        await this.inbox.receive(tenant.id, {
          platform: 'whatsapp',
          platformId: m.from,
          externalId: m.id,
          phone: `+${m.from}`,
          text,
          file,
          name: v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? `+${m.from}`,
          at: new Date(Number(m.timestamp) * 1000),
        });
      }
      for (const s of v.statuses ?? []) {
        if (!['delivered', 'read', 'failed'].includes(s.status)) continue;
        await this.prisma.message.updateMany({
          where: { id: `whatsapp:${tenant.id}:${s.id}`, tenantId: tenant.id },
          data: { status: s.status, error: s.errors?.[0]?.title ?? null },
        });
        this.events.emit(tenant.id, 'inbox');
      }
    }
    return accepted;
  }

  private async fetchCloudFile(tenantId: string, media: CloudMedia): Promise<Attachment | undefined> {
    const { token } = await this.cloudToken(tenantId);
    const info = await this.graph<{ url: string; file_size?: number; mime_type?: string }>(token, media.id);
    if ((info.file_size ?? 0) > MAX_FILE_BYTES || !/^https:\/\/[\w.-]+\.(fbsbx|facebook|fbcdn|whatsapp)\.(com|net)\//.test(info.url))
      return undefined;
    const res = await fetch(info.url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
    return res.ok ? this.keep(tenantId, Buffer.from(await res.arrayBuffer()), info.mime_type ?? '', media.filename ?? '') : undefined;
  }
}

interface CloudMedia {
  id: string;
  caption?: string;
  filename?: string;
}
export interface CloudWebhook {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: {
          id: string;
          from: string;
          timestamp: string;
          text?: { body: string };
          button?: { text: string };
          image?: CloudMedia;
          document?: CloudMedia;
          audio?: CloudMedia;
          video?: CloudMedia;
        }[];
        statuses?: { id: string; status: string; errors?: { title?: string }[] }[];
      };
    }[];
  }[];
}
