import { Module } from '@nestjs/common';
import { LlmModule } from '../ai/llm.module';
import { BookingsModule } from '../bookings/bookings.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({ imports: [LlmModule, BookingsModule, InventoryModule], controllers: [ImportsController], providers: [ImportsService] })
export class ImportsModule {}
