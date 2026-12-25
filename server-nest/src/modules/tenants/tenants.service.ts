import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma.service';
import { parseTenantFeatures, sanitizeTenant } from '../../shared/sanitize';

@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  async getTenant(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return sanitizeTenant(tenant);
  }

  async updateTenant(
    tenantId: string,
    updates: {
      name?: string;
      defaultCurrency?: string;
      plan?: string;
      maxUnits?: number;
      features?: Record<string, boolean>;
    },
  ) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const currentFeatures = parseTenantFeatures(tenant.features);
    const updatedFeatures = updates.features
      ? { ...currentFeatures, ...updates.features }
      : currentFeatures;

    const updated = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(updates.name?.trim() && { name: updates.name.trim() }),
        ...(updates.defaultCurrency && { defaultCurrency: updates.defaultCurrency }),
        ...(updates.plan && { plan: updates.plan }),
        ...(typeof updates.maxUnits === 'number' && { maxUnits: updates.maxUnits }),
        features: JSON.stringify(updatedFeatures),
      },
    });

    return sanitizeTenant(updated);
  }
}
