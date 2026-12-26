import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Zod, zName } from '../../shared/zod';
import { TenantId } from '../auth/access';
import { PropertiesService, UnitInput, UnitPatch } from './properties.service';

const Many = z.object({ names: z.array(zName).min(1).max(500), common: UnitInput.omit({ name: true }).default({}) });
const Rename = z.object({ name: zName });

@Controller('units')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  list(@TenantId() t: string) {
    return this.properties.list(t);
  }

  @Post()
  async create(@TenantId() t: string, @Body(new Zod(UnitInput)) body: UnitInput) {
    return this.properties.view(await this.properties.createUnit(t, body));
  }

  @Post('many')
  createMany(@TenantId() t: string, @Body(new Zod(Many)) body: z.infer<typeof Many>) {
    return this.properties.createMany(t, body.names, body.common);
  }

  @Patch('groups/:id')
  rename(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(Rename)) body: { name: string }) {
    return this.properties.renameGroup(t, id, body.name);
  }

  @Patch(':id')
  update(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(UnitPatch)) body: UnitPatch) {
    return this.properties.updateUnit(t, id, body);
  }

  @Get(':id/impact')
  impact(@TenantId() t: string, @Param('id') id: string) {
    return this.properties.impact(t, id);
  }

  @Delete(':id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.properties.removeUnit(t, id);
  }
}
