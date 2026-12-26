import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Zod, zDay } from '../../shared/zod';
import { TenantId } from '../auth/access';
import { BookingInput, BookingPatch, BookingsService } from './bookings.service';

const Range = z.object({
  from: zDay.optional(),
  to: zDay.optional(),
  unitId: z.string().max(80).optional(),
  clientId: z.string().max(80).optional(),
});

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  list(@TenantId() t: string, @Query(new Zod(Range)) q: z.infer<typeof Range>) {
    return this.bookings.list(t, q);
  }

  @Post()
  create(@TenantId() t: string, @Body(new Zod(BookingInput)) body: BookingInput) {
    return this.bookings.create(t, body);
  }

  @Patch(':id')
  update(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(BookingPatch)) body: BookingPatch) {
    return this.bookings.update(t, id, body);
  }

  @Delete(':id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.bookings.remove(t, id);
  }
}
