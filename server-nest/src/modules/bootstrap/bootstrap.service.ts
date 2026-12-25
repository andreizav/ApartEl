import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma.service';
import { sanitizeStaff, sanitizeTenant } from '../../shared/sanitize';

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

@Injectable()
export class BootstrapService {
  constructor(private readonly prisma: PrismaService) {}

  async getBootstrapData(tenantId: string, user: unknown, tenant: unknown) {
    const [
      groups,
      bookings,
      clients,
      staff,
      transactions,
      transactionCategories,
      inventory,
      requests,
      tenantData,
    ] = await Promise.all([
      this.prisma.portfolioGroup.findMany({
        where: { tenantId },
        include: {
          units: {
            include: {
              channelMappings: true,
              icalConnections: true,
            },
          },
        },
      }),
      this.prisma.booking.findMany({
        where: { tenantId },
        orderBy: { startDate: 'asc' },
      }),
      this.prisma.client.findMany({
        where: { tenantId },
        include: { messages: { orderBy: { timestamp: 'asc' } } },
        orderBy: { lastActive: 'desc' },
      }),
      this.prisma.staff.findMany({
        where: { tenantId },
        orderBy: { name: 'asc' },
      }),
      this.prisma.transaction.findMany({
        where: { tenantId },
        orderBy: { date: 'desc' },
      }),
      this.prisma.transactionCategory.findMany({
        where: { tenantId },
        include: { subCategories: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.inventoryCategory.findMany({
        where: { tenantId },
        include: { items: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.serviceRequest.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.tenant.findUnique({ where: { id: tenantId } }),
    ]);

    const channelMappings = groups.flatMap((g) =>
      g.units.flatMap((u) => u.channelMappings),
    );
    const icalConnections = groups.flatMap((g) =>
      g.units.flatMap((u) => u.icalConnections),
    );

    const clientsWithMessages = clients.map((c) => ({
      ...c,
      messages: c.messages.map((m) => ({
        ...m,
        attachment: safeParseJson(m.attachment, null),
      })),
    }));

    const storedOtaConfigs = safeParseJson<Record<string, unknown>>(
      tenantData?.otaConfigs,
      {},
    );
    const otaConfigs = {
      airbnb: { isEnabled: false },
      booking: { isEnabled: false },
      expedia: { isEnabled: false },
      ...storedOtaConfigs,
    };

    const appSettings = {
      autoDraft: tenantData?.autoDraft ?? false,
      tgBotToken: tenantData?.tgBotToken ?? '',
      tgAdminGroupId: tenantData?.tgAdminGroupId ?? '',
      aiApiKey: tenantData?.aiApiKey ?? '',
      aiSystemPrompt: tenantData?.aiSystemPrompt ?? '',
      defaultCurrency: tenantData?.defaultCurrency ?? 'USD',
    };

    const portfolio = groups.map((g) => ({
      ...g,
      units: g.units.map(({ channelMappings: _cm, icalConnections: _ic, ...u }) => ({
        ...u,
        photos: safeParseJson<string[]>(u.photos, []),
      })),
    }));

    return {
      user: user && typeof user === 'object' ? sanitizeStaff(user as { password?: unknown }) : user,
      tenant: tenantData ? sanitizeTenant(tenantData) : tenant,
      portfolio,
      bookings,
      clients: clientsWithMessages,
      staff: staff.map((s) => sanitizeStaff(s)),
      transactions,
      transactionCategories,
      inventory,
      requests,
      channelMappings,
      icalConnections,
      otaConfigs,
      appSettings,
    };
  }

  async clear(tenantId: string, excludeStaffId?: string) {
    await this.prisma.$transaction(async (tx) => {
      const groups = await tx.portfolioGroup.findMany({
        where: { tenantId },
        select: { id: true },
      });
      const groupIds = groups.map((g) => g.id);

      const units = groupIds.length
        ? await tx.unit.findMany({
            where: { groupId: { in: groupIds } },
            select: { id: true },
          })
        : [];
      const unitIds = units.map((u) => u.id);

      const clients = await tx.client.findMany({
        where: { tenantId },
        select: { id: true },
      });
      const clientIds = clients.map((c) => c.id);

      const invCategories = await tx.inventoryCategory.findMany({
        where: { tenantId },
        select: { id: true },
      });
      const invCategoryIds = invCategories.map((c) => c.id);

      await tx.serviceRequest.deleteMany({ where: { tenantId } });
      if (clientIds.length) {
        await tx.message.deleteMany({ where: { clientId: { in: clientIds } } });
      }
      await tx.client.deleteMany({ where: { tenantId } });
      await tx.booking.deleteMany({ where: { tenantId } });
      await tx.transaction.deleteMany({ where: { tenantId } });
      await tx.transactionCategory.deleteMany({ where: { tenantId } });
      if (unitIds.length) {
        await tx.channelMapping.deleteMany({ where: { unitId: { in: unitIds } } });
        await tx.icalConnection.deleteMany({ where: { unitId: { in: unitIds } } });
      }
      if (invCategoryIds.length) {
        await tx.inventoryItem.deleteMany({
          where: { categoryId: { in: invCategoryIds } },
        });
      }
      await tx.inventoryCategory.deleteMany({ where: { tenantId } });
      if (groupIds.length) {
        await tx.unit.deleteMany({ where: { groupId: { in: groupIds } } });
      }
      await tx.portfolioGroup.deleteMany({ where: { tenantId } });
      await tx.staff.deleteMany({
        where: {
          tenantId,
          ...(excludeStaffId ? { id: { not: excludeStaffId } } : {}),
        },
      });
    });

    return { success: true, message: 'All workspace data cleared' };
  }
}
