import { Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

const PREFIX = 'enc:v1:';

/** Encrypts keys and tokens at rest and signs links to files. */
@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name);
  private readonly secret = CryptoService.readSecret();
  private readonly dataKey = this.derive('apartel data');
  private readonly signKey = this.derive('apartel links');

  /** The signing secret. Production refuses to start without one. */
  static readSecret(env: NodeJS.ProcessEnv = process.env): string {
    const secret = env.JWT_SECRET?.trim();
    if (secret) return secret;
    if (env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET is not set: generate one with `openssl rand -hex 32`');
    }
    return 'local-development-only';
  }

  get jwtSecret(): string {
    return this.secret;
  }

  private derive(info: string): Buffer {
    // APP_ENCRYPTION_KEY lets the sign-in secret be rotated without losing stored keys.
    const base = info === 'apartel data' ? process.env.APP_ENCRYPTION_KEY?.trim() || this.secret : this.secret;
    return Buffer.from(hkdfSync('sha256', base, 'apartel', info, 32));
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.dataKey, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
  }

  isEncrypted(value: string): boolean {
    return value.startsWith(PREFIX);
  }

  /** Returns `null` when the value is absent or was encrypted with another key. */
  decrypt(value: string | null | undefined): string | null {
    if (!value) return null;
    if (!value.startsWith(PREFIX)) return value;
    try {
      const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
      const decipher = createDecipheriv('aes-256-gcm', this.dataKey, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      this.logger.warn('A stored secret cannot be decrypted: it must be entered again');
      return null;
    }
  }

  sign(text: string): string {
    return createHmac('sha256', this.signKey).update(text).digest('base64url').slice(0, 32);
  }

  verify(text: string, signature: string): boolean {
    const a = Buffer.from(this.sign(text));
    const b = Buffer.from(String(signature));
    return a.length === b.length && timingSafeEqual(a, b);
  }

  token(bytes = 24): string {
    return randomBytes(bytes).toString('base64url');
  }

  hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
