import { Module } from '@nestjs/common';
import { LlmModule } from '../ai/llm.module';
import { InboxModule } from '../inbox/inbox.module';
import { PropertiesModule } from '../properties/properties.module';
import { TeamModule } from '../team/team.module';
import { WorkspaceController } from './workspace.controller';
import { WorkspaceService } from './workspace.service';

@Module({
  imports: [LlmModule, InboxModule, PropertiesModule, TeamModule],
  controllers: [WorkspaceController],
  providers: [WorkspaceService],
})
export class WorkspaceModule {}
