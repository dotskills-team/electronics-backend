import { BadRequestException, Injectable } from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import {
  SalePaymentMethod,
  SaleStatus,
} from 'src/generated/phase-1-prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { LocationAccessService } from '../../common/services/location-access.service';
import type { CompanyContext } from '../../common/types/company-context.type';
import { DateRangeReportQueryDto } from './dto/report-query.dto';
import { parseReportDateRange } from './report-date-range.util';
import { createCsvStream } from './csv-stream.util';
import { dailyPaymentsSource, dailySalesSource } from './daily-sales.sql';

const SALE_REGISTER_SELECT = {
  id: true,
  saleNumber: true,
  saleDate: true,
  locationId: true,
  customerId: true,
  // Name comes with the sale so lists never need the whole customer list.
  customer: { select: { id: true, name: true, phone: true } },
  processedByUserId: true,
  status: true,
  subtotal: true,
  itemDiscountTotal: true,
  saleDiscountAmount: true,
  taxAmount: true,
  totalAmount: true,
} satisfies Prisma.SaleSelect;

/**
 * Location-based when `locationId` is supplied, Consolidated (all
 * Locations) otherwise — a single query shape serves both modes from the
 * design doc's Section 10. Listing includes every status (a register is a
 * complete record); the summary/payment-breakdown counts COMPLETED sales
 * only, mirroring the same rule Phase 5's Cash Drawer close already uses.
 */
/** Prisma location filter -> the same filter as SQL on alias `s`. */
function toLocationSql(
  filter: Prisma.SaleWhereInput['locationId'],
): Prisma.Sql {
  if (filter === undefined) return Prisma.empty;
  if (typeof filter === 'string')
    return Prisma.sql`AND s."locationId" = ${filter}`;
  const ids = (filter as { in?: string[] }).in ?? [];
  if (ids.length === 0) return Prisma.sql`AND FALSE`;
  return Prisma.sql`AND s."locationId" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}`))})`;
}

@Injectable()
export class SaleRegisterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locationAccessService: LocationAccessService,
  ) {}

  /**
   * Explicit `locationId` -> a clear 403 if the actor isn't assigned to it
   * (never a silently-empty result misreadable as "no sales happened
   * here"). Omitted -> implicitly scoped to the actor's full assigned set,
   * so "show me everything" never means company-wide for a location-scoped
   * actor.
   */
  private async resolveLocationFilter(
    context: CompanyContext,
    explicitLocationId?: string,
  ): Promise<Pick<Prisma.SaleWhereInput, 'locationId'>> {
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
  ): Promise<Prisma.SaleWhereInput> {
    const { from, to } = parseReportDateRange(query.dateFrom, query.dateTo);
    const locationFilter = await this.resolveLocationFilter(
      context,
      query.locationId,
    );
    return {
      tenantId: context.tenantId,
      companyId: context.companyId,
      saleDate: { gte: from, lte: to },
      ...locationFilter,
    };
  }

  async getSaleRegister(
    context: CompanyContext,
    query: DateRangeReportQueryDto,
  ) {
    const where = await this.buildWhere(context, query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const { from, to } = parseReportDateRange(query.dateFrom, query.dateTo);
    const locationSql = toLocationSql(where.locationId);

    // Totals of COMPLETED sales come from the daily summary (see
    // daily-sales.sql.ts); only the few non-completed sales (voided / needs
    // review) are counted from the sales table, through the covering index
    // whose leading columns are (company, status, saleDate).
    const [items, completedRows, otherRows, paymentRows] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        select: SALE_REGISTER_SELECT,
        // id breaks ties so a sale is never on two pages.
        orderBy: [{ saleDate: 'asc' }, { id: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.$queryRaw<{ n: number; total: unknown }[]>(Prisma.sql`
        SELECT CAST(COALESCE(SUM(x.sale_count), 0) AS DOUBLE) AS n,
               CAST(COALESCE(SUM(x.total_amount), 0) AS DECIMAL(20,4)) AS total
        FROM ${dailySalesSource(context, from, to, locationSql)} x
      `),
      this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
        SELECT CAST(COUNT(*) AS DOUBLE) AS n FROM sales s
        WHERE s."tenantId" = ${context.tenantId}
          AND s."companyId" = ${context.companyId}
          AND s.status IN ('VOIDED', 'NEEDS_REVIEW')
          AND s."saleDate" >= ${from}
          AND s."saleDate" <= ${to}
          ${locationSql}
      `),
      this.prisma.$queryRaw<
        { method: SalePaymentMethod; amount: unknown }[]
      >(Prisma.sql`
        SELECT x.method AS method, CAST(SUM(x.amount) AS DECIMAL(20,4)) AS amount
        FROM ${dailyPaymentsSource(context, from, to, locationSql)} x
        GROUP BY x.method
        HAVING SUM(x.amount) <> 0
        ORDER BY x.method ASC
      `),
    ]);
    const completedSalesCount = Number(completedRows[0]?.n ?? 0);
    const total = completedSalesCount + Number(otherRows[0]?.n ?? 0);

    return {
      success: true,
      data: items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      summary: {
        completedSalesCount,
        totalRevenue: new Prisma.Decimal(String(completedRows[0]?.total ?? 0)),
        paymentBreakdown: paymentRows.map((p) => ({
          method: p.method,
          amount: new Prisma.Decimal(String(p.amount ?? 0)),
        })),
      },
    };
  }

  /** Streams the full date-range result (every status, matching the on-screen listing) — never paginated, never buffered in full. */
  async streamSaleRegisterCsv(
    context: CompanyContext,
    query: DateRangeReportQueryDto,
  ) {
    const where = await this.buildWhere(context, query);
    return createCsvStream(
      [
        { header: 'Sale Number', value: (r: any) => r.saleNumber },
        { header: 'Date', value: (r: any) => r.saleDate.toISOString() },
        { header: 'Location Id', value: (r: any) => r.locationId },
        { header: 'Customer Id', value: (r: any) => r.customerId ?? '' },
        { header: 'Status', value: (r: any) => r.status },
        { header: 'Subtotal', value: (r: any) => r.subtotal.toString() },
        {
          header: 'Item Discount',
          value: (r: any) => r.itemDiscountTotal.toString(),
        },
        {
          header: 'Sale Discount',
          value: (r: any) => r.saleDiscountAmount.toString(),
        },
        { header: 'Tax', value: (r: any) => r.taxAmount.toString() },
        { header: 'Total', value: (r: any) => r.totalAmount.toString() },
      ],
      // Keyset paging: continue after the last exported row (id breaks ties
      // between rows with the same saleDate, so none is repeated or skipped).
      (_skip, take, last) =>
        this.prisma.sale.findMany({
          where,
          select: SALE_REGISTER_SELECT,
          orderBy: [{ saleDate: 'asc' }, { id: 'asc' }],
          take,
          ...(last
            ? { cursor: { id: (last as { id: string }).id }, skip: 1 }
            : {}),
        }),
    );
  }
}
