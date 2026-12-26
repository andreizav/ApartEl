import { Body, Controller, Delete, Get, Header, Param, Post, Put, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { publicBase } from '../../shared/public-base';
import { Zod, zId, zText } from '../../shared/zod';
import { Public, TenantId } from '../auth/access';
import { ChannelsService } from './channels.service';

const Feed = z.object({ unitId: zId, url: zText(1000).min(8) });
const Schedule = z.object({ minutes: z.union([z.literal(0), z.literal(15), z.literal(30), z.literal(60), z.literal(180)]) });
const Sync = z.object({ unitId: z.string().max(80).optional() });
const Listing = z.object({ url: z.url().max(1000) });

@Controller()
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  @Get('channels')
  list(@TenantId() t: string, @Req() req: Request) {
    return this.channels.list(t, publicBase(req));
  }

  @Post('channels/feeds')
  add(@TenantId() t: string, @Body(new Zod(Feed)) body: z.infer<typeof Feed>) {
    return this.channels.addFeed(t, body.unitId, body.url);
  }

  @Delete('channels/feeds/:id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.channels.removeFeed(t, id);
  }

  @Post('channels/sync')
  sync(@TenantId() t: string, @Body(new Zod(Sync)) body: z.infer<typeof Sync>) {
    return this.channels.syncAll(t, body.unitId);
  }

  @Put('channels/schedule')
  schedule(@TenantId() t: string, @Body(new Zod(Schedule)) body: z.infer<typeof Schedule>) {
    return this.channels.setSchedule(t, body.minutes);
  }

  @Post('channels/listing')
  listing(@Body(new Zod(Listing)) body: z.infer<typeof Listing>) {
    return this.channels.listingPreview(body.url);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('ical/:file')
  @Header('content-type', 'text/calendar; charset=utf-8')
  @Header('cache-control', 'no-cache')
  export(@Param('file') file: string, @Query('skip') skip?: string) {
    return this.channels.exportCalendar(file.replace(/\.ics$/, ''), typeof skip === 'string' ? skip : undefined);
  }
}
