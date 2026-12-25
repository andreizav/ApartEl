import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../shared/prisma.service';
import { RequestsService } from './requests.service';

describe('RequestsService', () => {
  let service: RequestsService;

  const mockPrisma = {
    serviceRequest: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    unit: { findFirst: jest.fn() },
    booking: { findFirst: jest.fn(), update: jest.fn() },
    client: { findFirst: jest.fn() },
    staff: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb) =>
      cb({
        serviceRequest: mockPrisma.serviceRequest,
        booking: mockPrisma.booking,
      }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RequestsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<RequestsService>(RequestsService);
  });

  it('returns empty list for Zero-Seed workspace', async () => {
    mockPrisma.serviceRequest.findMany.mockResolvedValue([]);
    const result = await service.findAll('tenant-empty');
    expect(result).toEqual([]);
  });

  it('creates a cleaning request and links assignedCleanerId on the booking', async () => {
    mockPrisma.booking.findFirst.mockResolvedValue({ id: 'b1' });
    mockPrisma.staff.findFirst.mockResolvedValue({ id: 's1' });
    mockPrisma.serviceRequest.create.mockResolvedValue({
      id: 'r1',
      tenantId: 't1',
      type: 'cleaning',
      bookingId: 'b1',
      assigneeId: 's1',
      status: 'open',
    });

    const created = await service.create('t1', {
      title: 'Checkout cleaning',
      type: 'cleaning',
      bookingId: 'b1',
      assigneeId: 's1',
    });

    expect(created.id).toBe('r1');
    expect(mockPrisma.booking.update).toHaveBeenCalledWith({
      where: { id: 'b1' },
      data: { assignedCleanerId: 's1' },
    });
  });

  it('sets resolvedAt when transitioning to resolved and rejects cross-tenant updates', async () => {
    mockPrisma.serviceRequest.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.update('tenant-other', 'r1', { status: 'resolved' }),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.serviceRequest.findFirst.mockResolvedValueOnce({
      id: 'r1',
      tenantId: 't1',
      type: 'maintenance',
      status: 'open',
      resolvedAt: null,
    });
    mockPrisma.serviceRequest.update.mockImplementation(async ({ data }) => ({
      id: 'r1',
      ...data,
    }));

    const updated = await service.update('t1', 'r1', { status: 'resolved' });
    expect(updated.resolvedAt).toBeInstanceOf(Date);
  });
});
