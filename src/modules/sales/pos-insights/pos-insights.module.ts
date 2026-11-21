import { Module } from '@nestjs/common';

import { PosInsightsController } from './pos-insights.controller';
import { PosInsightsService } from './pos-insights.service';

@Module({
  controllers: [PosInsightsController],
  providers: [PosInsightsService],
})
export class PosInsightsModule {}
