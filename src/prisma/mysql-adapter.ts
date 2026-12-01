import { PrismaMariaDb } from '@prisma/adapter-mariadb';

/**
 * Builds the Prisma driver adapter for MySQL 8 from a `mysql://` URL.
 *
 * Every connection in the pool is set up the same way, so the app behaves
 * the same as it did on PostgreSQL:
 *  - `time_zone = '+00:00'`: every DATETIME is stored and compared in UTC.
 *  - `ANSI_QUOTES`: the hand-written SQL in the services quotes table and
 *    column names with double quotes ("tenantId"), as standard SQL does.
 *    String values always use single quotes, so nothing else changes.
 *  - `READ COMMITTED`: the isolation level PostgreSQL uses by default. MySQL
 *    defaults to REPEATABLE READ, which takes extra gap locks and would
 *    change how concurrent sales and stock updates wait on each other.
 *
 * Used by the app and by every seed / maintenance script, so they all run
 * against the database with identical settings.
 */
export interface MySqlAdapterOptions {
  /** Pool size when the URL has no connection_limit. */
  defaultConnectionLimit?: number;
  /** Extra statements run on every new connection (after the standard ones). */
  extraInitSql?: string[];
}

export function createMySqlAdapter(
  databaseUrl: string,
  options: MySqlAdapterOptions = {},
): PrismaMariaDb {
  const url = new URL(databaseUrl);
  if (url.protocol !== 'mysql:' && url.protocol !== 'mariadb:') {
    throw new Error(
      `DATABASE_URL must be a mysql:// URL (got "${url.protocol}//...")`,
    );
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database) {
    throw new Error(
      'DATABASE_URL must name a database, e.g. mysql://user:pass@host:3306/dotskills_sass',
    );
  }

  const connectionLimit = Number(
    url.searchParams.get('connection_limit') ??
      options.defaultConnectionLimit ??
      20,
  );

  return new PrismaMariaDb(
    {
      host: url.hostname,
      port: url.port ? Number(url.port) : 3306,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database,
      connectionLimit,
      // MySQL 8's default login method (caching_sha2_password) needs this when
      // the connection is not over TLS.
      allowPublicKeyRetrieval: true,
      ssl: url.searchParams.get('ssl') === 'true' ? true : undefined,
      initSql: [
        // Same collation as the tables (see the init migration), so comparing a
        // column with a computed string never fails with "Illegal mix of
        // collations". utf8mb4_0900_as_ci ignores letter case (searches behave
        // like PostgreSQL's ILIKE) but keeps every Bangla letter and sign
        // distinct — utf8mb4_unicode_ci would treat e.g. "মাংস" and "মাস" as
        // the same word.
        'SET NAMES utf8mb4 COLLATE utf8mb4_0900_as_ci',
        "SET time_zone = '+00:00'",
        "SET SESSION sql_mode = CONCAT(@@SESSION.sql_mode, ',ANSI_QUOTES')",
        'SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED',
        ...(options.extraInitSql ?? []),
      ],
    },
    {
      // Send queries as text (values escaped by the driver) instead of as
      // server-side prepared statements. Measured on 10 lakh sales: with
      // prepared statements MySQL plans `WHERE companyId = ? AND saleDate >= ?`
      // without seeing the values and walked ~9 lakh index entries (3.9 s)
      // for a 50-row page that takes 3 ms as text. Text is also one round
      // trip per query (prepared = prepare + execute + close, as the adapter
      // disables the prepare cache). DB_TEXT_PROTOCOL=false switches back.
      useTextProtocol: process.env.DB_TEXT_PROTOCOL !== 'false',
    },
  );
}
