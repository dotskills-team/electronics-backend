import { Prisma } from '../generated/phase-1-prisma/client';

/**
 * SQL for "the start of the calendar day" a DATETIME column falls in — the
 * MySQL equivalent of the DATE_TRUNC('day', column) the PostgreSQL version
 * used. Timestamps are stored and compared in UTC (see createMySqlAdapter),
 * so days are cut at UTC midnight, exactly as the PostgreSQL version's
 * results came out. The result is a DATETIME at midnight, which the client
 * reads back as a Date.
 *
 * `column` must be a trusted, hard-coded column reference such as
 * `s."saleDate"`, never user input. It is inlined as raw SQL (not a bound
 * parameter) on purpose: MySQL's ONLY_FULL_GROUP_BY only accepts
 * `GROUP BY <expr>` when it is textually identical to the selected
 * expression.
 */
export function utcDayStart(column: string): Prisma.Sql {
  if (
    !/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_"][A-Za-z0-9_"]*)?$|^"[A-Za-z0-9_]+"$/.test(
      column,
    )
  ) {
    throw new Error(`utcDayStart: unexpected column reference ${column}`);
  }
  return Prisma.raw(`CAST(DATE(${column}) AS DATETIME)`);
}
