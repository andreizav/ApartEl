import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './shared/prisma.service';

describe('AppController', () => {
  let appController: AppController;

  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
  };

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns API metadata', () => {
    expect(appController.getInfo()).toEqual({
      name: 'ApartEl API',
      status: 'ok',
    });
  });

  it('reports health with connected DB', async () => {
    const health = await appController.getHealth();
    expect(health.status).toBe('ok');
    expect(health.db).toBe('connected');
    expect(mockPrisma.$queryRaw).toHaveBeenCalled();
  });
});
