import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { publicBase } from '../../shared/public-base';
import { Zod } from '../../shared/zod';
import { type Actor, Me, TenantId } from '../auth/access';
import { MemberInput, MemberPatch, TeamService } from './team.service';

@Controller('team')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  list(@TenantId() t: string) {
    return this.team.list(t);
  }

  @Post()
  create(@Me() me: Actor, @Body(new Zod(MemberInput)) body: MemberInput) {
    return this.team.create(me, body);
  }

  @Patch(':id')
  update(@Me() me: Actor, @Param('id') id: string, @Body(new Zod(MemberPatch)) body: MemberPatch) {
    return this.team.update(me, id, body);
  }

  @Delete(':id')
  remove(@Me() me: Actor, @Param('id') id: string) {
    return this.team.remove(me, id);
  }

  @Post(':id/invite')
  invite(@Me() me: Actor, @Param('id') id: string, @Req() req: Request) {
    return this.team.invite(me, id, publicBase(req));
  }

  @Post(':id/telegram')
  telegram(@Me() me: Actor, @Param('id') id: string) {
    return this.team.telegramLink(me, id);
  }
}
