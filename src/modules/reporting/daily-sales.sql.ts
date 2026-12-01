import { Prisma } from 'src/generated/phase-1-prisma/client';
import type { CompanyContext } from '../../common/types/company-context.type';

/**
 * Report sources over COMPLETED sales that stay fast at any history size.
 *
 * Whole UTC days come from `sales_daily_summary` / `sales_daily_payment_summary`
 * (one row per branch per day). Only a partial first day — when `from` is not
 * midnight — is read from `sales` itself (through sales_report_cover_idx). The
 * report end (`to`) is always the end of a day (parseReportDateRange), so
 * there is no partial last day. The result is exactly what summing the sales
 * row by row gives.
 *
 * `locationSql` is the caller's branch filter written against alias `s`
 * (e.g. `AND s."locationId" = ...`); both halves use that alias.
 */
interface Range {
  /** First day fully covered by the summary table (YYYY-MM-DD). */
  firstFullDay: string;
  /** Last day (YYYY-MM-DD). */
  lastDay: string;
  /** Raw-sales part: [from, headEnd). Empty when `from` is midnight. */
  from: Date;
  headEnd: Date;
}

function splitRange(from: Date, to: Date): Range {
  const fromMidnight = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
  );
  const firstFull =
    fromMidnight.getTime() === from.getTime()
      ? fromMidnight
      : new Date(fromMidnight.getTime() + 86_400_000);
  const headEnd = new Date(Math.min(firstFull.getTime(), to.getTime() + 1));
  return {
    firstFullDay: firstFull.toISOString().slice(0, 10),
    lastDay: to.toISOString().slice(0, 10),
    from,
    headEnd,
  };
}

/** Rows: day, locationId, sale_count, total_amount, tax_amount, cogs_amount. */
export function dailySalesSource(
  context: CompanyContext,
  from: Date,
  to: Date,
  locationSql: Prisma.Sql,
): Prisma.Sql {
  const r = splitRange(from, to);
  return Prisma.sql`(
    SELECT s.day AS day, s."locationId" AS "locationId", s."saleCount" AS sale_count,
           s."totalAmount" AS total_amount, s."taxAmount" AS tax_amount, s."cogsAmount" AS cogs_amount
    FROM sales_daily_summary s
    WHERE s."tenantId" = ${context.tenantId}
      AND s."companyId" = ${context.companyId}
      AND s.day >= ${r.firstFullDay}
      AND s.day <= ${r.lastDay}
      AND s."saleCount" <> 0
      ${locationSql}
    UNION ALL
    SELECT DATE(s."saleDate"), s."locationId", 1, s."totalAmount", s."taxAmount", s."cogsAmount"
    FROM sales s
    WHERE s."tenantId" = ${context.tenantId}
      AND s."companyId" = ${context.companyId}
      AND s.status = 'COMPLETED'
      AND s."saleDate" >= ${r.from}
      AND s."saleDate" < ${r.headEnd}
      ${locationSql}
  )`;
}

/** Rows: day, locationId, method, amount. */
export function dailyPaymentsSource(
  context: CompanyContext,
  from: Date,
  to: Date,
  locationSql: Prisma.Sql,
): Prisma.Sql {
  const r = splitRange(from, to);
  return Prisma.sql`(
    SELECT s.day AS day, s."locationId" AS "locationId", s.method AS method, s.amount AS amount
    FROM sales_daily_payment_summary s
    WHERE s."tenantId" = ${context.tenantId}
      AND s."companyId" = ${context.companyId}
      AND s.day >= ${r.firstFullDay}
      AND s.day <= ${r.lastDay}
      AND s.amount <> 0
      ${locationSql}
    UNION ALL
    SELECT DATE(s."saleDate"), s."locationId", p.method, p.amount
    FROM sales s JOIN sale_payments p ON p."saleId" = s.id
    WHERE s."tenantId" = ${context.tenantId}
      AND s."companyId" = ${context.companyId}
      AND s.status = 'COMPLETED'
      AND s."saleDate" >= ${r.from}
      AND s."saleDate" < ${r.headEnd}
      ${locationSql}
  )`;
}
