import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';
import { SyncScheduler } from './sync.scheduler';
import { SyncProcessor } from './sync.processor';
import { WebhookController } from './webhook.controller';
import { CategoriesModule } from '../categories/categories.module';
import { SettingsModule } from '../settings/settings.module';
import { AssembliesModule } from '../assemblies/assemblies.module';
import { SYNC_QUEUE } from './sync.constants';

@Module({
  imports: [
    BullModule.registerQueue({ name: SYNC_QUEUE }),
    CategoriesModule,
    SettingsModule,
    AssembliesModule,
  ],
  controllers: [SyncController, WebhookController],
  providers: [SyncService, SyncScheduler, SyncProcessor],
  exports: [SyncService],
})
export class SyncModule {}
