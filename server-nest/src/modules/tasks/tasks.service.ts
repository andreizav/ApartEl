import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma, ServiceRequest } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { badRequest, forbidden, notFound } from '../../shared/app-error';
import { EventsService } from '../../shared/events.service';
import { FilesService } from '../../shared/files.service';
import { parseJson } from '../../shared/json';
import { tr } from '../../shared/lang';
import { NotifyService } from '../../shared/notify.service';
import { PrismaService } from '../../shared/prisma.service';
import { zMoney, zName, zRef, zText } from '../../shared/zod';
import { Actor, allows } from '../auth/access';

export const TASK_TYPES = ['cleaning', 'maintenance', 'checkin', 'inquiry', 'other'] as const;
export const TASK_STATUSES = ['open', 'in_progress', 'resolved', 'archived'] as const;
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;

const Item = z.object({ text: zText(200), done: z.boolean().default(false) });
const fields = {
  title: zName,
  description: zText(4000).nullish(),
  type: z.enum(TASK_TYPES),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(PRIORITIES),
  unitId: zRef,
  bookingId: zRef,
  clientId: zRef,
  assigneeId: zRef,
  dueDate: z.union([z.iso.datetime({ offset: true }), z.null()]),
  cost: zMoney.nullish(),
  checklist: z.array(Item).max(60),
  photos: z.array(z.string().max(80)).max(30),
  result: zText(2000).nullish(),
};
export const TaskInput = z.object(fields).partial().required({ title: true });
export type TaskInput = z.infer<typeof TaskInput>;
export const TaskPatch = z.object(fields).partial();
export type TaskPatch = z.infer<typeof TaskPatch>;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly events: EventsService,
    private readonly notify: NotifyService,
    private readonly bus: EventEmitter2,
  ) {}

  view(t: ServiceRequest) {
    const { tenantId: _t, autoKey, checklist, photos, ...rest } = t;
    return {
      ...rest,
      auto: Boolean(autoKey),
      checklist: parseJson<{ text: string; done: boolean }[]>(checklist, []),
      photos: this.files.photoLinks(parseJson<string[]>(photos, [])),
    };
  }

  async list(actor: Actor, q: { scope?: 'active' | 'done'; unitId?: string; clientId?: string; bookingId?: string }) {
    const mine = !allows(actor.access, 'manager');
    const rows = await this.prisma.serviceRequest.findMany({
      where: {
        tenantId: actor.tenantId,
        ...(mine ? { assigneeId: actor.id } : {}),
        ...(q.scope === 'active' ? { status: { in: ['open', 'in_progress'] } } : {}),
        ...(q.scope === 'done' ? { status: { in: ['resolved', 'archived'] } } : {}),
        ...(q.unitId ? { unitId: q.unitId } : {}),
        ...(q.clientId ? { clientId: q.clientId } : {}),
        ...(q.bookingId ? { bookingId: q.bookingId } : {}),
      },
      orderBy: q.scope === 'done' ? { resolvedAt: 'desc' } : [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: q.scope === 'done' ? 200 : 1000,
    });
    return rows.map((r) => this.view(r));
  }

  async get(tenantId: string, id: string) {
    const task = await this.prisma.serviceRequest.findFirst({ where: { id, tenantId } });
    if (!task) throw notFound('Задача не найдена', 'Task not found');
    return task;
  }

  private async checkRefs(tenantId: string, i: TaskPatch) {
    const checks: [string | null | undefined, () => Promise<unknown>][] = [
      [i.unitId, () => this.prisma.unit.findFirst({ where: { id: i.unitId!, group: { tenantId } }, select: { id: true } })],
      [i.bookingId, () => this.prisma.booking.findFirst({ where: { id: i.bookingId!, tenantId }, select: { id: true } })],
      [i.clientId, () => this.prisma.client.findFirst({ where: { id: i.clientId!, tenantId }, select: { id: true } })],
      [i.assigneeId, () => this.prisma.staff.findFirst({ where: { id: i.assigneeId!, tenantId }, select: { id: true } })],
    ];
    for (const [id, find] of checks) {
      if (id && !(await find())) throw badRequest('Связанная запись не найдена', 'A linked record was not found');
    }
  }

  private data(i: TaskPatch): Prisma.ServiceRequestUncheckedUpdateInput {
    const { checklist, photos, dueDate, ...rest } = i;
    return {
      ...rest,
      ...(checklist ? { checklist: JSON.stringify(checklist) } : {}),
      ...(photos ? { photos: JSON.stringify(photos) } : {}),
      ...(dueDate !== undefined ? { dueDate: dueDate ? new Date(dueDate) : null } : {}),
    };
  }

  async create(tenantId: string, input: TaskInput, source = 'manual') {
    await this.checkRefs(tenantId, input);
    const task = await this.prisma.serviceRequest.create({
      data: { type: 'other', ...this.data(input), title: input.title, tenantId, source } as Prisma.ServiceRequestUncheckedCreateInput,
    });
    this.events.emit(tenantId, 'tasks', task.id);
    if (task.assigneeId) this.bus.emit('task.assigned', { tenantId, taskId: task.id });
    return task;
  }

  async update(actor: Actor, id: string, patch: TaskPatch) {
    const before = await this.get(actor.tenantId, id);
    let allowed = patch;
    if (!allows(actor.access, 'manager')) {
      if (before.assigneeId !== actor.id) throw forbidden();
      // The person doing the work reports on it but does not re-plan it.
      allowed = { status: patch.status, checklist: patch.checklist, photos: patch.photos, result: patch.result };
      if (allowed.status === 'archived') throw forbidden();
    }
    return this.apply(actor.tenantId, before, allowed, actor.id);
  }

  /** Shared by the app and the Telegram buttons. */
  async apply(tenantId: string, before: ServiceRequest, patch: TaskPatch, actorId: string | null) {
    await this.checkRefs(tenantId, patch);
    const data = this.data(patch);
    const status = patch.status ?? before.status;
    if (status !== before.status) {
      if (status === 'in_progress' && !before.startedAt) data.startedAt = new Date();
      if (status === 'resolved') Object.assign(data, { resolvedAt: new Date(), completedById: actorId });
      if (status === 'open' || status === 'in_progress') Object.assign(data, { resolvedAt: null, completedById: null });
    }
    const task = await this.prisma.serviceRequest.update({ where: { id: before.id }, data });
    await this.settle(task);
    this.events.emit(tenantId, 'tasks', task.id);
    if (task.assigneeId && task.assigneeId !== before.assigneeId) this.bus.emit('task.assigned', { tenantId, taskId: task.id });
    if (status === 'resolved' && before.status !== 'resolved') await this.announceDone(task, actorId);
    return this.view(task);
  }

  /** The agreed pay of a finished task becomes an expense; reopening takes it back. */
  private async settle(task: ServiceRequest) {
    const sourceRef = `task:${task.id}`;
    if (task.status !== 'resolved' || !task.cost || task.cost <= 0) {
      const { count } = await this.prisma.transaction.deleteMany({ where: { sourceRef } });
      if (count) this.events.emit(task.tenantId, 'finance');
      return;
    }
    const [tenant, unit, worker] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: task.tenantId } }),
      task.unitId ? this.prisma.unit.findUnique({ where: { id: task.unitId } }) : null,
      task.assigneeId ? this.prisma.staff.findUnique({ where: { id: task.assigneeId } }) : null,
    ]);
    const names: Record<string, [string, string]> = {
      cleaning: ['Уборка', 'Cleaning'],
      maintenance: ['Ремонт', 'Repairs'],
    };
    const [ru, en] = names[task.type] ?? ['Обслуживание', 'Services'];
    const data = {
      tenantId: task.tenantId,
      date: task.resolvedAt ?? new Date(),
      type: 'expense',
      amount: task.cost,
      currency: tenant.defaultCurrency,
      category: tr(tenant.locale, ru, en),
      subCategory: worker?.name ?? '',
      description: task.title,
      property: unit?.name ?? '',
      unitId: task.unitId,
      workerId: worker?.id ?? null,
      bookingId: task.bookingId,
      source: 'task',
    };
    await this.prisma.transaction.upsert({
      where: { sourceRef },
      update: data,
      create: { ...data, id: `tx-${randomUUID()}`, sourceRef },
    });
    this.events.emit(task.tenantId, 'finance');
  }

  private async announceDone(task: ServiceRequest, actorId: string | null) {
    const [tenant, unit, worker] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: task.tenantId } }),
      task.unitId ? this.prisma.unit.findUnique({ where: { id: task.unitId } }) : null,
      actorId ? this.prisma.staff.findUnique({ where: { id: actorId } }) : null,
    ]);
    if (worker && allows(worker.access, 'manager')) return;
    await this.notify.send(task.tenantId, {
      kind: 'task',
      title: `${tr(tenant.locale, 'Готово', 'Done')}: ${task.title}`,
      body: [unit?.name, worker?.name, task.result].filter(Boolean).join(' · '),
      link: `/tasks?task=${task.id}`,
    });
  }

  async remove(tenantId: string, id: string) {
    await this.get(tenantId, id);
    await this.prisma.$transaction([
      this.prisma.transaction.deleteMany({ where: { sourceRef: `task:${id}` } }),
      this.prisma.serviceRequest.delete({ where: { id } }),
    ]);
    this.events.emit(tenantId, 'tasks', id);
    this.events.emit(tenantId, 'finance');
    return { ok: true };
  }
}
