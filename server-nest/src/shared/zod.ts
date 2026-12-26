import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { z, ZodType } from 'zod';

/** `@Body(new Zod(schema))`: validates the input and strips unknown fields. */
@Injectable()
export class Zod<T extends ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown, _meta?: ArgumentMetadata): z.infer<T> {
    const parsed = this.schema.safeParse(value ?? {});
    if (parsed.success) return parsed.data;
    const details = parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw new BadRequestException({
      message: details.map((d) => (d.field ? `${d.field}: ${d.message}` : d.message)).join('; '),
      details,
    });
  }
}

const day = /^\d{4}-\d{2}-\d{2}$/;
/** Calendar day `YYYY-MM-DD`; full ISO timestamps are cut to their day. */
export const zDay = z
  .string()
  .transform((v) => v.slice(0, 10))
  .refine((v) => day.test(v) && !Number.isNaN(Date.parse(v)), 'expected YYYY-MM-DD');

export const zText = (max = 200) => z.string().trim().max(max);
export const zName = z.string().trim().min(1).max(160);
export const zId = z.string().min(1).max(80);
/** Optional reference: empty string and null both clear it. */
export const zRef = z.union([z.string().max(80), z.null()]).transform((v) => v || null);
export const zMoney = z.coerce
  .number()
  .finite()
  .min(-1e9)
  .max(1e9)
  .transform((v) => Math.round(v * 100) / 100);
export const zCurrency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/);
