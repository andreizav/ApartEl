import { Global, Module } from '@nestjs/common';
import { CryptoService } from './crypto.service';
import { EventsService } from './events.service';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';
import { NotifyService } from './notify.service';
import { PrismaService } from './prisma.service';
import { RatesService } from './rates.service';

const providers = [PrismaService, CryptoService, EventsService, FilesService, RatesService, NotifyService];

@Global()
@Module({ controllers: [FilesController], providers, exports: providers })
export class SharedModule {}
