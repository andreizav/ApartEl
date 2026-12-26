import { Module } from '@nestjs/common';
import { LlmService } from './llm.service';
import { ProvidersService } from './providers.service';
import { RepliesService } from './replies.service';

/** Models and texts written by them: used by the inbox, imports and the assistant. */
@Module({ providers: [LlmService, ProvidersService, RepliesService], exports: [LlmService, ProvidersService, RepliesService] })
export class LlmModule {}
