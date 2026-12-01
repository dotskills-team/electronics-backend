import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createMySqlAdapter } from './mysql-adapter';
import { PrismaClient } from '../generated/phase-1-prisma/client';
import { PrismaService } from './prisma.service';

/**
 * A second, small connection pool used only by read-heavy screens: reports,
 * the dashboard and the POS insight panels.
 *
 * Why: one dashboard request runs ~12 queries at once. On the shared pool a
 * couple of owners opening the dashboard over a large history took every
 * connection, and cashiers' sales then failed with "pool timeout" (measured:
 * POS sale and search returned 500 after 10 s while two dashboards loaded).
 * With its own pool, the worst a slow report can do is make other reports
 * wait — selling never waits on a report.
 *
 * Every SELECT on this pool is also capped by MySQL (max_execution_time), so
 * a runaway report is stopped by the database instead of holding a
 * connection for minutes.
 *
 *   REPORT_DB_CONNECTION_LIMIT    pool size (default 5)
 *   REPORT_QUERY_TIMEOUT_MS       per-SELECT limit (default 60000)
 */
@Injectable()
export class ReportingPrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is missing in .env');
    }
    const url = new URL(databaseUrl);
    url.searchParams.set(
      'connection_limit',
      String(positiveInt(process.env.REPORT_DB_CONNECTION_LIMIT, 5)),
    );
    const timeoutMs = positiveInt(process.env.REPORT_QUERY_TIMEOUT_MS, 60_000);

    super({
      adapter: createMySqlAdapter(url.toString(), {
        extraInitSql: [`SET SESSION max_execution_time = ${timeoutMs}`],
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/**
 * Put this in a module's `providers` to make every service of that module
 * (and only that module) receive ReportingPrismaService wherever it injects
 * PrismaService. Used by the reporting, dashboard and POS-insights modules,
 * whose services only read.
 */
export const USE_REPORTING_PRISMA = {
  provide: PrismaService,
  useExisting: ReportingPrismaService,
};
