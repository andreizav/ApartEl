import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Zod } from '../../shared/zod';
import { type Actor, Me, MinAccess, TenantId } from '../auth/access';
import { TaskInput, TaskPatch, TasksService } from './tasks.service';

const Filter = z.object({
  scope: z.enum(['active', 'done']).optional(),
  unitId: z.string().max(80).optional(),
  clientId: z.string().max(80).optional(),
  bookingId: z.string().max(80).optional(),
});

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @MinAccess('staff')
  @Get()
  list(@Me() me: Actor, @Query(new Zod(Filter)) q: z.infer<typeof Filter>) {
    return this.tasks.list(me, q);
  }

  @Post()
  async create(@TenantId() t: string, @Body(new Zod(TaskInput)) body: TaskInput) {
    return this.tasks.view(await this.tasks.create(t, body));
  }

  @MinAccess('staff')
  @Patch(':id')
  update(@Me() me: Actor, @Param('id') id: string, @Body(new Zod(TaskPatch)) body: TaskPatch) {
    return this.tasks.update(me, id, body);
  }

  @Delete(':id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.tasks.remove(t, id);
  }
}
