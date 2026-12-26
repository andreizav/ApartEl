import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { z } from 'zod';
import { badRequest } from '../../shared/app-error';
import { todayIn } from '../../shared/dates';
import { FilesService } from '../../shared/files.service';
import { PrismaService } from '../../shared/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { LlmService } from './llm.service';

const Receipt = z.object({
  isReceipt: z.boolean(),
  date: z.string().nullable().describe('YYYY-MM-DD'),
  total: z.number().nullable(),
  currency: z.string().nullable().describe('ISO code, for example UAH'),
  seller: z.string().nullable(),
  category: z.string().nullable(),
  description: z.string().nullable().describe('What was bought, up to 12 words'),
});

@Injectable()
export class ReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly llm: LlmService,
    private readonly finance: FinanceService,
  ) {}

  /** Fills in an expense form from a photo. Nothing is saved to the finances here. */
  async read(tenantId: string, input: { name: string; mime: string; data: Buffer }) {
    const saved = await this.files.savePhoto(tenantId, input);
    const [stored, tenant, known] = await Promise.all([
      this.files.read(tenantId, saved.id),
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
      this.finance.categories(tenantId),
    ]);
    const today = todayIn(tenant.timezone);
    const names = known
      .filter((c) => c.type === 'expense')
      .map((c) => c.name)
      .slice(0, 30);
    const jpeg = await sharp(stored.data).jpeg({ quality: 88 }).toBuffer();
    const { data } = await this.llm.askJson(
      {
        tenantId,
        purpose: 'receipt',
        maxTokens: 500,
        messages: [
          {
            role: 'system',
            text:
              `Read a purchase receipt or invoice. Today is ${today}; the workspace currency is ${tenant.defaultCurrency}. total is the final amount paid. ` +
              `Write category and description in ${tenant.locale === 'en' ? 'English' : 'Russian'}. ${names.length ? `Prefer one of these categories: ${names.join(', ')}.` : ''} Use null for what cannot be read.`,
          },
          { role: 'user', text: 'Read this receipt.', pictures: [{ mime: 'image/jpeg', data: jpeg }] },
        ],
      },
      Receipt,
    );
    if (!data.isReceipt || !data.total || data.total <= 0) {
      throw badRequest(
        'На фото не удалось прочитать чек. Снимите его ближе или введите сумму вручную.',
        'The receipt could not be read. Take a closer photo or enter the amount by hand.',
      );
    }
    const date = data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date) && data.date <= today ? data.date : today;
    return {
      fileId: saved.id,
      url: this.files.link(saved.id),
      date,
      amount: data.total,
      currency: /^[A-Z]{3}$/.test(data.currency ?? '') ? data.currency : tenant.defaultCurrency,
      category: data.category ?? '',
      description: [data.seller, data.description].filter(Boolean).join(': ').slice(0, 300),
    };
  }
}
