import { Module } from '@nestjs/common';
import { USE_REPORTING_PRISMA } from '../../prisma/reporting-prisma.service';

import { ReportingModule } from '../reporting/reporting.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [ReportingModule],
  controllers: [DashboardController],
  providers: [USE_REPORTING_PRISMA, DashboardService],
})
export class DashboardModule {}
