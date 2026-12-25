import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './shared/prisma.service';

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) {}

  getInfo(): { name: string; status: string } {
    return { name: 'ApartEl API', status: 'ok' };
  }

  async getHealth(): Promise<{ status: string; db: string; timestamp: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        db: 'connected',
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        db: 'disconnected',
        message: 'Database connection unavailable',
      });
    }
  }
}
