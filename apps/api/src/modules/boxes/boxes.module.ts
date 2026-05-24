import { Module } from '@nestjs/common';
import { BoxesController } from './boxes.controller';
import { BoxesService } from './boxes.service';
import { BoxAvailabilityService } from './box-availability.service';

@Module({
  controllers: [BoxesController],
  providers: [BoxesService, BoxAvailabilityService],
  exports: [BoxesService, BoxAvailabilityService],
})
export class BoxesModule {}
