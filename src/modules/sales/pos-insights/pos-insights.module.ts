import { Module } from '@nestjs/common';
import { USE_REPORTING_PRISMA } from '../../../prisma/reporting-prisma.service';

import { PosInsightsController } from './pos-insights.controller';
import { PosInsightsService } from './pos-insights.service';

@Module({
  controllers: [PosInsightsController],
  providers: [USE_REPORTING_PRISMA, PosInsightsService],
})
export class PosInsightsModule {}
