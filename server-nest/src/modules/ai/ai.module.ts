import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { FinanceModule } from '../finance/finance.module';
import { InboxModule } from '../inbox/inbox.module';
import { InventoryModule } from '../inventory/inventory.module';
import { TasksModule } from '../tasks/tasks.module';
import { AiController } from './ai.controller';
import { AssistantService } from './assistant.service';
import { LlmModule } from './llm.module';
import { ReceiptsService } from './receipts.service';

@Module({
  imports: [LlmModule, BookingsModule, FinanceModule, InboxModule, InventoryModule, TasksModule],
  controllers: [AiController],
  providers: [AssistantService, ReceiptsService],
})
export class AiModule {}
