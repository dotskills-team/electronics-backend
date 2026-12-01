import { Controller, Get, Query, UseGuards } from '@nestjs/common';

import { COMPANY_PERMISSIONS } from '../../../common/constants/permission.constants';
import { CurrentCompany } from '../../../common/decorators/current-company.decorator';
import { RequireCompanyPermissions } from '../../../common/decorators/require-company-permissions.decorator';
import { CompanyContextGuard } from '../../../common/guards/company-context.guard';
import { CompanyPermissionsGuard } from '../../../common/guards/company-permissions.guard';
import { SubscriptionStatusGuard } from '../../../common/guards/subscription-status.guard';
import type { CompanyContext } from '../../../common/types/company-context.type';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  PosLocationQueryDto,
  PosQuickPicksQueryDto,
  PosStockQueryDto,
  PosTopSellingQueryDto,
} from './dto/pos-insights.dto';
import { PosInsightsService } from './pos-insights.service';

/**
 * POS-side stock and best-seller views. Gated by SALE_CREATE (whoever can ring
 * up a sale) rather than REPORT_READ — a Cashier has no report access, and
 * these endpoints return no revenue, cost or profit figures.
 */
@Controller('companies/:companyId/pos')
@UseGuards(
  JwtAuthGuard,
  CompanyContextGuard,
  SubscriptionStatusGuard,
  CompanyPermissionsGuard,
)
export class PosInsightsController {
  constructor(private readonly posInsightsService: PosInsightsService) {}

  @Get('stock-summary')
  @RequireCompanyPermissions(COMPANY_PERMISSIONS.SALE_CREATE)
  getStockSummary(
    @CurrentCompany() context: CompanyContext,
    @Query() query: PosLocationQueryDto,
  ) {
    return this.posInsightsService.getStockSummary(context, query.locationId);
  }

  @Get('stock')
  @RequireCompanyPermissions(COMPANY_PERMISSIONS.SALE_CREATE)
  listStock(
    @CurrentCompany() context: CompanyContext,
    @Query() query: PosStockQueryDto,
  ) {
    return this.posInsightsService.listStock(context, query);
  }

  @Get('quick-picks')
  @RequireCompanyPermissions(COMPANY_PERMISSIONS.SALE_CREATE)
  getQuickPicks(
    @CurrentCompany() context: CompanyContext,
    @Query() query: PosQuickPicksQueryDto,
  ) {
    return this.posInsightsService.getQuickPicks(context, query);
  }

  @Get('top-selling')
  @RequireCompanyPermissions(COMPANY_PERMISSIONS.SALE_CREATE)
  getTopSelling(
    @CurrentCompany() context: CompanyContext,
    @Query() query: PosTopSellingQueryDto,
  ) {
    return this.posInsightsService.getTopSelling(context, query);
  }
}
