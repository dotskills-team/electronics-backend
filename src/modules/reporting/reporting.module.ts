import { Module } from '@nestjs/common';
import { USE_REPORTING_PRISMA } from '../../prisma/reporting-prisma.service';

import { ReportingController } from './reporting.controller';
import { SaleRegisterService } from './sale-register.service';
import { PurchaseRegisterService } from './purchase-register.service';
import { ProfitReportService } from './profit-report.service';
import { StockReportService } from './stock-report.service';
import { LedgerSummaryService } from './ledger-summary.service';

@Module({
  controllers: [ReportingController],
  providers: [
    USE_REPORTING_PRISMA,
    SaleRegisterService,
    PurchaseRegisterService,
    ProfitReportService,
    StockReportService,
    LedgerSummaryService,
  ],
  // Exported so `DashboardModule` can reuse the exact same profit/COGS
  // calculation instead of re-implementing it — no duplicate business logic.
  exports: [ProfitReportService],
})
export class ReportingModule {}
