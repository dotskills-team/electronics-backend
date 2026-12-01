import { Injectable } from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { dailySalesSource } from './daily-sales.sql';
import { LocationAccessService } from '../../common/services/location-access.service';
import type { CompanyContext } from '../../common/types/company-context.type';
import { DateRangeReportQueryDto } from './dto/report-query.dto';
import { parseReportDateRange } from './report-date-range.util';
import { createCsvStream } from './csv-stream.util';

interface DayRow {
  day: Date;
  sale_count: number;
  revenue: unknown;
  cogs: unknown;
}

interface SummaryRow {
  sale_count: number;
  revenue: unknown;
  cogs: unknown;
}

interface ProfitReportCsvRow {
  date: string;
  saleCount: number;
  revenue: Prisma.Decimal;
  cogs: Prisma.Decimal;
  grossProfit: Prisma.Decimal;
}

/**
 * COGS is read from Sale.cogsAmount — SUM(SaleItem.quantity * unitCost),
 * written once when the sale is created — so the report never joins the sale
 * lines and is answered from the sales_report_cover_idx index alone. The
 * history below explains why the line's unitCost (not Product.costPrice):
 *
 * COGS is read from SaleItem.unitCost, not Product.costPrice — decision #1.
 * SaleItem.unitCost holds the exact same historical snapshot as
 * StockMovement.unitCost for the same line (both are the one
 * Product.costPrice read inside SaleService.create()'s transaction), but
 * SaleItem is used because it's directly, indexedly joined to Sale, while
 * StockMovement.referenceId carries no formal FK relation.
 *
 * "Revenue" = Sale.totalAmount - Sale.taxAmount (tax collected is a
 * pass-through liability, not business income — see Phase 6 plan,
 * decision A). Returns are not netted out this phase (decision B) — a
 * SaleReturn has no per-line price breakdown to net correctly.
 *
 * The day-bucketed GROUP BY (utcDayStart) needs raw SQL — Prisma's query
 * builder has no date-bucketing capability — but the WHERE clause is
 * built with Prisma.sql/parameterized values throughout, never string
 * concatenation, so this carries no injection risk.
 */
@Injectable()
export class ProfitReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locationAccessService: LocationAccessService,
  ) {}

  /**
   * Same explicit-vs-implicit rule as the other reports, expressed as a raw
   * SQL fragment since this service's WHERE clause is already raw SQL
   * (date-bucketing has no Prisma query-builder equivalent). An actor
   * assigned to zero Locations must match zero rows — `locationId IN ()`
   * is invalid SQL, so that case is a literal `AND FALSE`
   * rather than an empty IN-list.
   */
  private async resolveLocationSql(
    context: CompanyContext,
    explicitLocationId?: string,
  ): Promise<Prisma.Sql> {
    if (explicitLocationId) {
      await this.locationAccessService.assertHasLocationAccess(
        context,
        explicitLocationId,
      );
      return Prisma.sql`AND s."locationId" = ${explicitLocationId}`;
    }
    const assigned =
      await this.locationAccessService.getAssignedLocationIds(context);
    if (assigned === 'ALL') return Prisma.empty;
    if (assigned.length === 0) return Prisma.sql`AND FALSE`;
    return Prisma.sql`AND s."locationId" IN (${Prisma.join(
      assigned.map((id) => Prisma.sql`${id}`),
    )})`;
  }

  /**
   * Day rows of the range, from the daily summary (see daily-sales.sql.ts):
   * a 1-year report reads ~365 rows per branch instead of every sale.
   */
  private async buildSource(
    context: CompanyContext,
    query: Pick<DateRangeReportQueryDto, 'dateFrom' | 'dateTo' | 'locationId'>,
  ): Promise<Prisma.Sql> {
    const { from, to } = parseReportDateRange(query.dateFrom, query.dateTo);
    const locationFilter = await this.resolveLocationSql(
      context,
      query.locationId,
    );
    return dailySalesSource(context, from, to, locationFilter);
  }

  private dayRowsSql(
    source: Prisma.Sql,
    page?: { limit: number; skip: number },
  ) {
    return Prisma.sql`
      SELECT
        CAST(x.day AS DATETIME) AS day,
        CAST(SUM(x.sale_count) AS DOUBLE) AS sale_count,
        CAST(COALESCE(SUM(x.total_amount - x.tax_amount), 0) AS DECIMAL(20,4)) AS revenue,
        CAST(COALESCE(SUM(x.cogs_amount), 0) AS DECIMAL(20,4)) AS cogs
      FROM ${source} x
      GROUP BY x.day
      HAVING SUM(x.sale_count) > 0
      ORDER BY x.day ASC
      ${page ? Prisma.sql`LIMIT ${page.limit} OFFSET ${page.skip}` : Prisma.empty}
    `;
  }

  async getProfitReport(
    context: CompanyContext,
    query: DateRangeReportQueryDto,
  ) {
    const source = await this.buildSource(context, query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const [dayRows, totalDaysRows, summaryRows] = await Promise.all([
      this.prisma.$queryRaw<DayRow[]>(this.dayRowsSql(source, { limit, skip })),
      this.prisma.$queryRaw<{ count: number }[]>(Prisma.sql`
        SELECT CAST(COUNT(*) AS DOUBLE) AS count FROM (
          SELECT x.day FROM ${source} x GROUP BY x.day HAVING SUM(x.sale_count) > 0
        ) days
      `),
      this.prisma.$queryRaw<SummaryRow[]>(Prisma.sql`
        SELECT
          CAST(COALESCE(SUM(x.sale_count), 0) AS DOUBLE) AS sale_count,
          CAST(COALESCE(SUM(x.total_amount - x.tax_amount), 0) AS DECIMAL(20,4)) AS revenue,
          CAST(COALESCE(SUM(x.cogs_amount), 0) AS DECIMAL(20,4)) AS cogs
        FROM ${source} x
      `),
    ]);

    const total = totalDaysRows[0]?.count ?? 0;
    const summary = summaryRows[0];
    const summaryRevenue = toDecimal(summary?.revenue);
    const summaryCogs = toDecimal(summary?.cogs);

    return {
      success: true,
      data: dayRows.map((row) => {
        const revenue = toDecimal(row.revenue);
        const cogs = toDecimal(row.cogs);
        return {
          date: row.day.toISOString().slice(0, 10),
          saleCount: row.sale_count,
          revenue,
          cogs,
          grossProfit: revenue.minus(cogs),
        };
      }),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      summary: {
        saleCount: summary?.sale_count ?? 0,
        revenue: summaryRevenue,
        cogs: summaryCogs,
        grossProfit: summaryRevenue.minus(summaryCogs),
      },
    };
  }

  /** All day-buckets for the range in one query — inherently small (at most a few thousand rows even across years), so no batching is needed beyond the util's own single-shot contract. */
  async streamProfitReportCsv(
    context: CompanyContext,
    query: DateRangeReportQueryDto,
  ) {
    const source = await this.buildSource(context, query);
    let served = false;

    return createCsvStream<ProfitReportCsvRow>(
      [
        { header: 'Date', value: (r) => r.date },
        { header: 'Sale Count', value: (r) => r.saleCount },
        { header: 'Revenue', value: (r) => r.revenue.toString() },
        { header: 'COGS', value: (r) => r.cogs.toString() },
        { header: 'Gross Profit', value: (r) => r.grossProfit.toString() },
      ],
      async () => {
        if (served) return [];
        served = true;
        const rows = await this.prisma.$queryRaw<DayRow[]>(
          this.dayRowsSql(source),
        );
        return rows.map((row) => {
          const revenue = toDecimal(row.revenue);
          const cogs = toDecimal(row.cogs);
          return {
            date: row.day.toISOString().slice(0, 10),
            saleCount: row.sale_count,
            revenue,
            cogs,
            grossProfit: revenue.minus(cogs),
          };
        });
      },
    );
  }
}

function toDecimal(value: unknown): Prisma.Decimal {
  if (value === null || value === undefined) return new Prisma.Decimal(0);
  return new Prisma.Decimal(String(value));
}
