import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RatesService } from '../../shared/rates.service';
import { Zod, zCurrency, zDay } from '../../shared/zod';
import { type Actor, Me, TenantId } from '../auth/access';
import { FinanceService, TxInput, TxPatch } from './finance.service';

const PeriodQuery = z.object({ from: zDay, to: zDay, unitId: z.string().max(80).optional(), currency: zCurrency.optional() });
type PeriodQuery = z.infer<typeof PeriodQuery>;

@Controller('finance')
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly rates: RatesService,
  ) {}

  @Get()
  list(@TenantId() t: string, @Query(new Zod(PeriodQuery)) q: PeriodQuery) {
    return this.finance.list(t, q);
  }

  @Get('summary')
  summary(@TenantId() t: string, @Query(new Zod(PeriodQuery)) q: PeriodQuery) {
    return this.finance.summary(t, q);
  }

  @Get('categories')
  categories(@TenantId() t: string) {
    return this.finance.categories(t);
  }

  @Get('rates')
  getRates() {
    return this.rates.get();
  }

  @Get('export')
  async export(@Me() me: Actor, @Query(new Zod(PeriodQuery)) q: PeriodQuery, @Res() res: Response) {
    const file = await this.finance.excel(me.tenantId, q, me.language);
    res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('content-disposition', `attachment; filename="apartel-${q.from}_${q.to}.xlsx"`);
    res.end(file);
  }

  @Post()
  create(@TenantId() t: string, @Body(new Zod(TxInput)) body: TxInput) {
    return this.finance.create(t, body);
  }

  @Patch(':id')
  update(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(TxPatch)) body: TxPatch) {
    return this.finance.update(t, id, body);
  }

  @Delete(':id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.finance.remove(t, id);
  }
}
