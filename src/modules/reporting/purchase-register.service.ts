import { Injectable } from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import { PurchaseOrderStatus } from 'src/generated/phase-1-prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { LocationAccessService } from '../../common/services/location-access.service';
import type { CompanyContext } from '../../common/types/company-context.type';
import { DateRangeReportQueryDto } from './dto/report-query.dto';
import { parseReportDateRange } from './report-date-range.util';
import { createCsvStream } from './csv-stream.util';

const PURCHASE_REGISTER_SELECT = {
  id: true,
  orderNumber: true,
  orderDate: true,
  locationId: true,
  supplierId: true,
  status: true,
  totalAmount: true,
  _count: { select: { receipts: true, returns: true } },
} satisfies Prisma.PurchaseOrderSelect;

/**
 * Mirrors SaleRegisterService exactly. Listing includes every status; the
 * summary total excludes CANCELLED orders only — the purchase-side
 * equivalent of Sale Register excluding VOIDED sales from its summary.
 */
@Injectable()
export class PurchaseRegisterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locationAccessService: LocationAccessService,
  ) {}

  /** Same explicit-vs-implicit rule as SaleRegisterService.resolveLocationFilter(). */
  private async resolveLocationFilter(
    context: CompanyContext,
    explicitLocationId?: string,
  ): Promise<Pick<Prisma.PurchaseOrderWhereInput, 'locationId'>> {
    if (explicitLocationId) {
      await this.locationAccessService.assertHasLocationAccess(
        context,
        explicitLocationId,
      );
      return { locationId: explicitLocationId };
    }
    const assigned =
      await this.locationAccessService.getAssignedLocationIds(context);
    return assigned === 'ALL' ? {} : { locationId: { in: assigned } };
  }

  private async buildWhere(
    context: CompanyContext,
    query: Pick<DateRangeReportQueryDto, 'dateFrom' | 'dateTo' | 'locationId'>,
  ): Promise<Prisma.PurchaseOrderWhereInput> {
    const { from, to } = parseReportDateRange(query.dateFrom, query.dateTo);
    const locationFilter = await this.resolveLocationFilter(
      context,
      query.locationId,
    );
    return {
      tenantId: context.tenantId,
      companyId: context.companyId,
      orderDate: { gte: from, lte: to },
      ...locationFilter,
    };
  }

  async getPurchaseRegister(
    context: CompanyContext,
    query: DateRangeReportQueryDto,
  ) {
    const where = await this.buildWhere(context, query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where,
        select: PURCHASE_REGISTER_SELECT,
        orderBy: { orderDate: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    const notCancelledWhere: Prisma.PurchaseOrderWhereInput = {
      ...where,
      status: { not: PurchaseOrderStatus.CANCELLED },
    };
    const aggregate = await this.prisma.purchaseOrder.aggregate({
      where: notCancelledWhere,
      _sum: { totalAmount: true },
      _count: true,
    });

    return {
      success: true,
      data: items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      summary: {
        activeOrdersCount: aggregate._count,
        totalOrderedValue: aggregate._sum.totalAmount ?? new Prisma.Decimal(0),
      },
    };
  }

  async streamPurchaseRegisterCsv(
    context: CompanyContext,
    query: DateRangeReportQueryDto,
  ) {
    const where = await this.buildWhere(context, query);
    return createCsvStream(
      [
        { header: 'Order Number', value: (r: any) => r.orderNumber },
        { header: 'Order Date', value: (r: any) => r.orderDate.toISOString() },
        { header: 'Location Id', value: (r: any) => r.locationId },
        { header: 'Supplier Id', value: (r: any) => r.supplierId },
        { header: 'Status', value: (r: any) => r.status },
        { header: 'Total Amount', value: (r: any) => r.totalAmount.toString() },
        { header: 'Receipts', value: (r: any) => r._count.receipts },
        { header: 'Returns', value: (r: any) => r._count.returns },
      ],
      // Keyset paging: continue after the last exported row (id breaks ties
      // between rows with the same orderDate, so none is repeated or skipped).
      (_skip, take, last) =>
        this.prisma.purchaseOrder.findMany({
          where,
          select: PURCHASE_REGISTER_SELECT,
          orderBy: [{ orderDate: 'asc' }, { id: 'asc' }],
          take,
          ...(last
            ? { cursor: { id: (last as { id: string }).id }, skip: 1 }
            : {}),
        }),
    );
  }
}
