import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../shared/prisma.service';
import { BootstrapService } from './bootstrap.service';

describe('BootstrapService', () => {
  let service: BootstrapService;

  const mockPrisma = {
    portfolioGroup: { findMany: jest.fn() },
    booking: { findMany: jest.fn() },
    client: { findMany: jest.fn() },
    staff: { findMany: jest.fn() },
    transaction: { findMany: jest.fn() },
    transactionCategory: { findMany: jest.fn() },
    inventoryCategory: { findMany: jest.fn() },
    serviceRequest: { findMany: jest.fn() },
    tenant: { findUnique: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BootstrapService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<BootstrapService>(BootstrapService);
  });

  it('returns Zero-Seed empty arrays and strips staff passwords', async () => {
    mockPrisma.portfolioGroup.findMany.mockResolvedValue([]);
    mockPrisma.booking.findMany.mockResolvedValue([]);
    mockPrisma.client.findMany.mockResolvedValue([]);
    mockPrisma.staff.findMany.mockResolvedValue([
      { id: 'u1', email: 'owner@test.com', password: 'secret-hash', role: 'Manager' },
    ]);
    mockPrisma.transaction.findMany.mockResolvedValue([]);
    mockPrisma.transactionCategory.findMany.mockResolvedValue([]);
    mockPrisma.inventoryCategory.findMany.mockResolvedValue([]);
    mockPrisma.serviceRequest.findMany.mockResolvedValue([]);
    mockPrisma.tenant.findUnique.mockResolvedValue({
      id: 't1',
      name: 'Empty Workspace',
      features: '{}',
      defaultCurrency: 'ILS',
    });

    const data = await service.getBootstrapData(
      't1',
      { id: 'u1', email: 'owner@test.com', password: 'secret-hash' },
      { id: 't1' },
    );

    expect(data.portfolio).toEqual([]);
    expect(data.bookings).toEqual([]);
    expect(data.requests).toEqual([]);
    expect('password' in (data.user as Record<string, unknown>)).toBe(false);
    expect('password' in data.staff[0]).toBe(false);
    expect(data.appSettings.defaultCurrency).toBe('ILS');
  });
});
