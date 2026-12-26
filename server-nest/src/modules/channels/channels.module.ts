import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { PropertiesModule } from '../properties/properties.module';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';

@Module({ imports: [BookingsModule, PropertiesModule], controllers: [ChannelsController], providers: [ChannelsService] })
export class ChannelsModule {}
