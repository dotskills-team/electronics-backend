import { Prisma } from 'src/generated/phase-1-prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';

/**
 * Keeps `sales_daily_summary` / `sales_daily_payment_summary` in step with the
 * COMPLETED sales: +1 sale when one is created, -1 when one is voided. Both
 * changes run inside the same transaction as the sale itself, so the totals
 * can never drift from the sales table.
 *
 * Why the rows are created first, OUTSIDE the transaction: concurrent
 * `INSERT ... ON DUPLICATE KEY UPDATE` on a key that does not exist yet
 * deadlocks in InnoDB (the same problem the sale-number sequence had). So
 * ensureDailySummaryRows() inserts the (empty) rows with INSERT IGNORE on its
 * own autocommitted statement, and the transaction only UPDATEs them.
 */

const PAYMENT_METHODS = ['CASH', 'CARD', 'BKASH', 'NAGAD', 'DUE'] as const;

/** UTC calendar day, the same bucket DATE(saleDate) gives inside MySQL. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function ensureDailySummaryRows(
  prisma: PrismaService,
  key: { tenantId: string; companyId: string; locationId: string },
  day: string,
): Promise<void> {
  await prisma.$executeRaw`
    INSERT IGNORE INTO sales_daily_summary ("tenantId", "companyId", day, "locationId")
    VALUES (${key.tenantId}, ${key.companyId}, ${day}, ${key.locationId})
  `;
  await prisma.$executeRaw`
    INSERT IGNORE INTO sales_daily_payment_summary ("tenantId", "companyId", day, "locationId", method)
    VALUES ${Prisma.join(
      PAYMENT_METHODS.map(
        (method) =>
          Prisma.sql`(${key.tenantId}, ${key.companyId}, ${day}, ${key.locationId}, ${method})`,
      ),
    )}
  `;
}

/**
 * Adds (sign = 1) or removes (sign = -1) one sale's totals from its day.
 * Reads the amounts from the sale row and its payments, so callers can't pass
 * figures that disagree with what was stored.
 */
export async function applySaleToDailySummary(
  tx: Prisma.TransactionClient,
  saleId: string,
  sign: 1 | -1,
): Promise<void> {
  const updated = await tx.$executeRaw`
    UPDATE sales_daily_summary d
    JOIN sales s ON s.id = ${saleId}
      AND d."tenantId" = s."tenantId"
      AND d."companyId" = s."companyId"
      AND d."locationId" = s."locationId"
      AND d.day = DATE(s."saleDate")
    SET d."saleCount" = d."saleCount" + ${sign},
        d."totalAmount" = d."totalAmount" + ${sign} * s."totalAmount",
        d."taxAmount" = d."taxAmount" + ${sign} * s."taxAmount",
        d."cogsAmount" = d."cogsAmount" + ${sign} * s."cogsAmount"
  `;
  if (updated === 0) {
    // The row should exist (ensureDailySummaryRows / the backfill); this only
    // runs if the sale's day differs from the one ensured, e.g. at midnight.
    await tx.$executeRaw`
      INSERT INTO sales_daily_summary ("tenantId", "companyId", day, "locationId", "saleCount", "totalAmount", "taxAmount", "cogsAmount")
      SELECT s."tenantId", s."companyId", DATE(s."saleDate"), s."locationId",
             ${sign}, ${sign} * s."totalAmount", ${sign} * s."taxAmount", ${sign} * s."cogsAmount"
      FROM sales s WHERE s.id = ${saleId}
      ON DUPLICATE KEY UPDATE
        "saleCount" = "saleCount" + VALUES("saleCount"),
        "totalAmount" = "totalAmount" + VALUES("totalAmount"),
        "taxAmount" = "taxAmount" + VALUES("taxAmount"),
        "cogsAmount" = "cogsAmount" + VALUES("cogsAmount")
    `;
  }

  const methods = await tx.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(DISTINCT method) AS n FROM sale_payments WHERE "saleId" = ${saleId}
  `;
  const paymentRows = await tx.$executeRaw`
    UPDATE sales_daily_payment_summary d
    JOIN sales s ON s.id = ${saleId}
    JOIN (
      SELECT method, SUM(amount) AS amount FROM sale_payments
      WHERE "saleId" = ${saleId} GROUP BY method
    ) p ON p.method = d.method
    SET d.amount = d.amount + ${sign} * p.amount
    WHERE d."tenantId" = s."tenantId"
      AND d."companyId" = s."companyId"
      AND d."locationId" = s."locationId"
      AND d.day = DATE(s."saleDate")
  `;
  if (paymentRows < Number(methods[0]?.n ?? 0)) {
    // Same midnight fallback as above, for the payment rows.
    await tx.$executeRaw`
      INSERT INTO sales_daily_payment_summary ("tenantId", "companyId", day, "locationId", method, amount)
      SELECT s."tenantId", s."companyId", DATE(s."saleDate"), s."locationId", p.method, ${sign} * SUM(p.amount)
      FROM sales s JOIN sale_payments p ON p."saleId" = s.id
      WHERE s.id = ${saleId}
        AND NOT EXISTS (
          SELECT 1 FROM sales_daily_payment_summary d
          WHERE d."tenantId" = s."tenantId" AND d."companyId" = s."companyId"
            AND d."locationId" = s."locationId" AND d.day = DATE(s."saleDate")
            AND d.method = p.method
        )
      GROUP BY s."tenantId", s."companyId", DATE(s."saleDate"), s."locationId", p.method
      ON DUPLICATE KEY UPDATE amount = amount + VALUES(amount)
    `;
  }
}
