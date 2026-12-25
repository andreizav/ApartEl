import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../../shared/prisma.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;

  const mockPrismaService = {
    staff: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    tenant: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    mockPrismaService.$transaction.mockImplementation(async (cb) =>
      cb({
        tenant: mockPrismaService.tenant,
        staff: mockPrismaService.staff,
      }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('uses configured JWT_SECRET, strips password, and matches email case-insensitively', async () => {
    mockConfigService.get.mockImplementation((key: string) => {
      if (key === 'JWT_SECRET') return 'super-secure-secret';
      if (key === 'NODE_ENV') return 'production';
      return undefined;
    });

    const userRow = {
      id: 'u1',
      email: 'test@test.com',
      tenantId: 't1',
      password: 'hashedpassword',
      name: 'Test',
    };
    mockPrismaService.staff.findFirst.mockResolvedValue(userRow);
    mockPrismaService.staff.update.mockResolvedValue(userRow);
    mockPrismaService.tenant.findUnique.mockResolvedValue({
      id: 't1',
      features: '{"staffBot":true}',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const result = await service.login({
      email: '  Test@Test.com ',
      password: 'password123',
    });

    expect(result.token).toBeDefined();
    expect('password' in result.user).toBe(false);
    expect(mockPrismaService.staff.findFirst).toHaveBeenCalledWith({
      where: { email: { equals: 'Test@Test.com', mode: 'insensitive' } },
    });
  });

  it('fails fast in production BEFORE querying or writing DB when JWT_SECRET is missing', async () => {
    mockConfigService.get.mockImplementation((key: string) => {
      if (key === 'JWT_SECRET') return undefined;
      if (key === 'NODE_ENV') return 'production';
      return undefined;
    });

    await expect(
      service.register({
        email: 'new@test.com',
        orgName: 'Org',
        password: 'password123',
      }),
    ).rejects.toThrow(InternalServerErrorException);

    expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
    expect(mockPrismaService.tenant.create).not.toHaveBeenCalled();
    expect(mockPrismaService.staff.create).not.toHaveBeenCalled();
  });

  it('registers atomically inside a transaction and strips password hash', async () => {
    mockConfigService.get.mockReturnValue('test-secret');
    mockPrismaService.staff.findFirst.mockResolvedValue(null);
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
    mockPrismaService.tenant.create.mockResolvedValue({
      id: 't1',
      name: 'Test Org',
      features: '{}',
    });
    mockPrismaService.staff.create.mockResolvedValue({
      id: 'u1',
      tenantId: 't1',
      email: 'new@test.com',
      password: 'hashed-pw',
    });

    const result = await service.register({
      email: 'New@Test.com',
      orgName: 'Test Org',
      password: 'newpassword123',
    });

    expect(mockPrismaService.$transaction).toHaveBeenCalledTimes(1);
    expect(result.token).toBeDefined();
    expect('password' in result.user).toBe(false);
    expect(mockPrismaService.staff.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'new@test.com',
          password: 'hashed-pw',
        }),
      }),
    );
  });

  it('returns ConflictException for duplicate email', async () => {
    mockConfigService.get.mockReturnValue('test-secret');
    mockPrismaService.staff.findFirst.mockResolvedValue({ id: 'existing' });

    await expect(
      service.register({
        email: 'dup@test.com',
        orgName: 'Dup',
        password: 'password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('returns uniform UnauthorizedException for invalid password or missing user', async () => {
    mockConfigService.get.mockReturnValue('test-secret');
    mockPrismaService.staff.findFirst.mockResolvedValue(null);
    await expect(
      service.login({ email: 'nobody@test.com', password: 'password123' }),
    ).rejects.toThrow(UnauthorizedException);

    mockPrismaService.staff.findFirst.mockResolvedValue({
      id: 'u1',
      password: 'hash',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);
    await expect(
      service.login({ email: 'u1@test.com', password: 'wrong' }),
    ).rejects.toThrow('Invalid email or password');
  });

  it('updates password when current password matches', async () => {
    mockPrismaService.staff.findUnique.mockResolvedValue({
      id: 'u1',
      password: 'old-hash',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('new-hash');
    mockPrismaService.staff.update.mockResolvedValue({});

    const res = await service.changePassword('u1', {
      currentPassword: 'old-password',
      newPassword: 'new-password-123',
    });
    expect(res).toEqual({ success: true });
    expect(mockPrismaService.staff.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { password: 'new-hash' },
    });
  });
});
