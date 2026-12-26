import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { badRequest, notFound } from './app-error';
import { CryptoService } from './crypto.service';
import { PrismaService } from './prisma.service';

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const PICTURE = /^image\/(jpeg|png|webp|gif|avif|tiff)$/;

/** Uploaded names arrive as latin1 bytes; restore Cyrillic and drop path parts. */
export function cleanFileName(raw: string): string {
  const decoded = Buffer.from(raw, 'latin1').toString('utf8');
  const name = decoded.includes('\uFFFD') ? raw : decoded;
  // eslint-disable-next-line no-control-regex
  return name.replace(/[/\\\u0000-\u001f]+/g, '_').slice(-180) || 'file';
}

/** Files live in PostgreSQL, so one database backup holds the whole workspace. */
@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  async save(tenantId: string, input: { name: string; mime: string; data: Buffer }) {
    if (!input.data.length) throw badRequest('Файл пустой', 'The file is empty');
    if (input.data.length > MAX_FILE_BYTES) throw badRequest('Файл больше 20 МБ', 'The file is over 20 MB');
    return this.prisma.storedFile.create({
      data: {
        tenantId,
        name: input.name.slice(0, 200),
        mime: input.mime || 'application/octet-stream',
        size: input.data.length,
        data: new Uint8Array(input.data),
      },
      select: { id: true, name: true, mime: true, size: true },
    });
  }

  /** Photos are turned upright, reduced to 1600 px and stripped of location data. */
  async savePhoto(tenantId: string, input: { name: string; mime: string; data: Buffer }) {
    if (!PICTURE.test(input.mime)) throw badRequest('Нужна фотография JPG, PNG или WebP', 'A JPG, PNG or WebP photo is required');
    let data: Buffer;
    try {
      data = await sharp(input.data, { limitInputPixels: 80_000_000 })
        .rotate()
        .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw badRequest('Не удалось прочитать фотографию', 'The photo could not be read');
    }
    return this.save(tenantId, { name: input.name.replace(/\.\w+$/, '') + '.webp', mime: 'image/webp', data });
  }

  async read(tenantId: string, id: string) {
    const file = await this.prisma.storedFile.findFirst({ where: { id, tenantId } });
    if (!file) throw notFound('Файл не найден', 'File not found');
    return { ...file, data: Buffer.from(file.data) };
  }

  /** Link that opens one file without a sign-in header (needed for `<img>`). */
  link(id: string): string {
    return `/api/files/${id}?s=${this.crypto.sign(id)}`;
  }

  async openLink(id: string, signature: string) {
    if (!this.crypto.verify(id, signature)) throw notFound('Файл не найден', 'File not found');
    const file = await this.prisma.storedFile.findUnique({ where: { id } });
    if (!file) throw notFound('Файл не найден', 'File not found');
    return file;
  }

  /** Photo lists hold file ids and, from earlier versions, plain links or data URLs. */
  photoLinks(refs: string[]): { ref: string; url: string }[] {
    return refs.map((ref) => ({ ref, url: /^(https?:|data:image\/)/.test(ref) ? ref : this.link(ref) }));
  }
}
