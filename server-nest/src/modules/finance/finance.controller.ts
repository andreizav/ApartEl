import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RatesService } from '../../shared/rates.service';
import { Zod, zCurrency, zDay } from '../../shared/zod';
import { type Actor, Me, TenantId } from '../auth/access';
import { FinanceService, TxInput, TxPatch } from './finance.service';
import { PlanInput, ReportsService } from './reports.service';

const PeriodQuery = z.object({ from: zDay, to: zDay, unitId: z.string().max(80).optional(), currency: zCurrency.optional() });
type PeriodQuery = z.infer<typeof PeriodQuery>;
const YearQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  currency: zCurrency.optional(),
  costs: z.enum(['all', 'regular', 'oneoff']).default('all'),
});
type YearQuery = z.infer<typeof YearQuery>;

@Controller('finance')
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly rates: RatesService,
    private readonly reports: ReportsService,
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

  @Get('years')
  years(@TenantId() t: string) {
    return this.reports.years(t);
  }

  @Get('report')
  report(@TenantId() t: string, @Query(new Zod(YearQuery)) q: YearQuery) {
    return this.reports.profit(t, q.year, q.currency, q.costs);
  }

  @Get('report/export')
  async reportFile(@Me() me: Actor, @Query(new Zod(YearQuery)) q: YearQuery, @Res() res: Response) {
    const file = await this.reports.excel(me.tenantId, q.year, q.currency, q.costs, me.language);
    res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('content-disposition', `attachment; filename="pl-${q.year}.xlsx"`);
    res.end(file);
  }

  @Put('plan')
  plan(@TenantId() t: string, @Body(new Zod(PlanInput)) body: PlanInput) {
    return this.reports.plan(t, body);
  }

  @Get('works')
  works(@TenantId() t: string, @Query(new Zod(PeriodQuery)) q: PeriodQuery) {
    return this.reports.works(t, q.from, q.to, q.currency);
  }

  @Get('cash')
  cash(@TenantId() t: string) {
    return this.reports.cash(t);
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
