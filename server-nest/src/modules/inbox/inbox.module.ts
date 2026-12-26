import { Module } from '@nestjs/common';
import { LlmModule } from '../ai/llm.module';
import { TasksModule } from '../tasks/tasks.module';
import { InboxController } from './inbox.controller';
import { InboxService } from './inbox.service';
import { TelegramService } from './telegram.service';
import { WhatsappService } from './whatsapp.service';

@Module({
  imports: [LlmModule, TasksModule],
  controllers: [InboxController],
  providers: [InboxService, TelegramService, WhatsappService],
  exports: [InboxService, TelegramService, WhatsappService],
})
export class InboxModule {}
