import { Module } from '@nestjs/common';
import { AssembliesController } from './assemblies.controller';
import { AssembliesService } from './assemblies.service';
import { PickerService } from './picker.service';
import { OrderSubmitterService } from './order-submitter.service';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [SettingsModule],
  controllers: [AssembliesController],
  providers: [AssembliesService, PickerService, OrderSubmitterService],
  exports: [AssembliesService, OrderSubmitterService],
})
export class AssembliesModule {}
