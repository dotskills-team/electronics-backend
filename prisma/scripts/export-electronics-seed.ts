/**
 * Exports one company's business data as the seed snapshot used by
 * `prisma/seeds/seed-electronics-company.ts`.
 *
 *   npm run db:export-electronics-seed
 *   SOURCE_COMPANY_CODE=PHARMALINE-01 npm run db:export-electronics-seed
 *
 * Read-only against the database. Writes `prisma/seeds/data/electronics-company.json`.
 *
 * What it does on top of a plain dump:
 *  - leaves out developer test artifacts (the "probe" returns used while testing
 *    over-return validation, and the stock corrections that cancelled them);
 *  - rewrites test-flavoured notes ("part payment (test)") into plain business wording;
 *  - replaces ids that belong to the source company/tenant/users with placeholders;
 *  - FAILS (writes nothing) if any reference would dangle or any "test"/"probe"
 *    text is left behind.
 */
import 'dotenv/config';

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { createMySqlAdapter } from '../../src/prisma/mysql-adapter';

import { PrismaClient } from '../../src/generated/phase-1-prisma/client';
import {
  compareRows,
  ISO_RE,
  PLACEHOLDER,
  SNAPSHOT_TABLES,
  SNAPSHOT_VERSION,
  UUID_RE,
  type Row,
  type Snapshot,
} from '../seeds/lib/electronics-snapshot';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is missing in .env');

const SOURCE_COMPANY_CODE = process.env.SOURCE_COMPANY_CODE ?? 'PHARMALINE-01';
const OUT_FILE = resolve(__dirname, '../seeds/data/electronics-company.json');

const prisma = new PrismaClient({
  adapter: createMySqlAdapter(databaseUrl),
});

/** Plain-wording replacements for notes typed while testing. Anything not listed only loses a "(test)" suffix. */
const TEXT_REWRITES: Record<string, string> = {
  'defective charger (test)': 'Defective charger',
  'wrong set (test)': 'Wrong set delivered',
  'second charger faulty (test)': 'Second charger faulty',
  'damaged on arrival (test)': 'Damaged on arrival',
  'part payment (test)': 'Part payment',
  'part payment B (test)': 'Part payment',
  'settle in full (test)': 'Settled in full',
  'customer cancelled (test)': 'Customer cancelled the order',
  'wrong items entered (test)': 'Wrong items entered at the counter',
  'drawer void test': 'Cashier entry error',
  'test close': 'End of shift',
  'test COUNT_MISMATCH': 'Stock count mismatch',
  'test DAMAGE': 'Damaged goods',
  'test OTHER': 'Manual stock correction',
  'test THEFT_SHRINKAGE': 'Shrinkage',
  'PO1 mixed': 'Opening purchase — accessories and lighting',
  'PO2 cables+chem': 'Opening purchase — cables and consumables',
  'PO3 partial': 'Charger restock (delivered in two parts)',
  'PO4 grams': 'Solder wire (bought by the gram)',
  'PO5 ml': 'Flux liquid (bought by the millilitre)',
  'PO6 feet': 'Copper cable (bought by the foot)',
  'to cancel': 'Cancelled before delivery',
};

/** Free-text columns that may carry test wording. (`stock_movements.reason` is an enum — deliberately not listed.) */
function isFreeTextColumn(table: string, column: string): boolean {
  if (column === 'note' || column === 'voidReason') return true;
  return (
    column === 'reason' &&
    (table === 'sale_returns' || table === 'purchase_returns')
  );
}

function cleanText(value: string): string {
  const mapped = TEXT_REWRITES[value];
  if (mapped) return mapped;
  return value.replace(/\s*\(test\)\s*/gi, '').trim();
}

/**
 * MySQL stores booleans as TINYINT(1), and a raw `SELECT *` hands them back
 * as 0/1. Turn them back into true/false so the snapshot stays the same shape
 * as before (and as Prisma's own queries return).
 */
async function booleanColumns(table: string): Promise<Set<string>> {
  const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(
    `SELECT column_name AS name FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = ? AND column_type = 'tinyint(1)'`,
    table,
  );
  return new Set(rows.map((r) => r.name));
}

function withBooleans(row: Row, columns: Set<string>): Row {
  for (const c of columns)
    if (row[c] !== null && row[c] !== undefined) row[c] = Number(row[c]) === 1;
  return row;
}

async function main() {
  const company = await prisma.company.findFirst({
    where: { code: SOURCE_COMPANY_CODE },
    select: { id: true, tenantId: true, code: true },
  });
  if (!company)
    throw new Error(`Source company ${SOURCE_COMPANY_CODE} was not found.`);
  console.log(`Exporting ${company.code} …`);

  // ---- 1. read every table ---------------------------------------------------------------
  const tables: Record<string, Row[]> = {};
  for (const spec of SNAPSHOT_TABLES) {
    const sql =
      spec.scope.kind === 'company'
        ? `SELECT * FROM "${spec.table}" WHERE "companyId" = ?`
        : `SELECT c.* FROM "${spec.table}" c WHERE c."${spec.scope.fk}" IN (SELECT id FROM "${spec.scope.parentTable}" WHERE "companyId" = ?)`;
    const raw = await prisma.$queryRawUnsafe<Row[]>(sql, company.id);
    // JSON round-trip turns Decimal -> string and Date -> ISO string, exactly what the seed re-reads.
    const bools = await booleanColumns(spec.table);
    tables[spec.table] = (JSON.parse(JSON.stringify(raw)) as Row[])
      .map((r) => withBooleans(r, bools))
      .sort(compareRows);
  }

  // ---- 2. drop developer test artifacts ----------------------------------------------------
  const probeReturnIds = new Set(
    tables.sale_returns
      .filter((r) => /^probe:/i.test(String(r.reason)))
      .map((r) => String(r.id)),
  );
  const correctionMovements = tables.stock_movements.filter(
    (m) =>
      m.movementType === 'ADJUSTMENT' &&
      /^correction of test/i.test(String(m.note ?? '')),
  );
  const correctionAdjustmentIds = new Set(
    correctionMovements.map((m) => String(m.referenceId)),
  );
  const droppedMovementIds = new Set<string>([
    ...correctionMovements.map((m) => String(m.id)),
    ...tables.stock_movements
      .filter((m) => probeReturnIds.has(String(m.referenceId)))
      .map((m) => String(m.id)),
  ]);

  tables.sale_returns = tables.sale_returns.filter(
    (r) => !probeReturnIds.has(String(r.id)),
  );
  tables.stock_adjustments = tables.stock_adjustments.filter(
    (a) => !correctionAdjustmentIds.has(String(a.id)),
  );
  tables.stock_movements = tables.stock_movements.filter(
    (m) => !droppedMovementIds.has(String(m.id)),
  );
  console.log(
    `Left out test artifacts: ${probeReturnIds.size} probe returns, ${correctionAdjustmentIds.size} correction adjustments, ${droppedMovementIds.size} stock movements.`,
  );

  // ---- 3. plain business wording -------------------------------------------------------------
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        if (typeof value === 'string' && isFreeTextColumn(table, column))
          row[column] = cleanText(value);
      }
    }
  }

  // ---- 4. ids: source tenant/company/users -> placeholders; everything else must be inside the snapshot
  const users =
    await prisma.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM users`);
  const userIds = new Set(users.map((u) => u.id.toLowerCase()));
  const snapshotIds = new Set<string>();
  for (const rows of Object.values(tables)) {
    for (const row of rows)
      if (typeof row.id === 'string') snapshotIds.add(row.id.toLowerCase());
  }

  let maxTimestamp = 0;
  const problems: string[] = [];
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        if (typeof value !== 'string') continue;
        if (ISO_RE.test(value)) {
          // Only "when it was recorded" counts. Forward-looking dates (warranty expiry = sale date + N months)
          // must not set the baseline, or the seed would date everything a year in the past.
          if (column === 'createdAt')
            maxTimestamp = Math.max(maxTimestamp, Date.parse(value));
        } else if (UUID_RE.test(value)) {
          const v = value.toLowerCase();
          if (column === 'id') continue;
          if (v === company.tenantId.toLowerCase())
            row[column] = PLACEHOLDER.tenant;
          else if (v === company.id.toLowerCase())
            row[column] = PLACEHOLDER.company;
          else if (userIds.has(v)) row[column] = PLACEHOLDER.owner;
          else if (!snapshotIds.has(v))
            problems.push(`${table}.${column} -> ${value}`);
        }
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `Dangling references (would break the seed):\n  ${[...new Set(problems)].slice(0, 20).join('\n  ')}`,
    );
  }

  // ---- 5. nothing test-flavoured may remain -----------------------------------------------------
  const leaks: string[] = [];
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        if (typeof value === 'string' && /\btest\b|probe/i.test(value))
          leaks.push(`${table}.${column}: "${value}"`);
      }
    }
  }
  if (leaks.length > 0) {
    throw new Error(
      `Test wording is still present:\n  ${[...new Set(leaks)].join('\n  ')}`,
    );
  }

  // ---- 6. settings + write ------------------------------------------------------------------------
  const [settingsRow] = await prisma.$queryRawUnsafe<Row[]>(
    `SELECT * FROM company_settings WHERE "companyId" = ?`,
    company.id,
  );
  if (!settingsRow)
    throw new Error('Source company has no company_settings row.');
  const settings = withBooleans(
    JSON.parse(JSON.stringify(settingsRow)) as Row,
    await booleanColumns('company_settings'),
  );
  for (const key of ['id', 'tenantId', 'companyId', 'createdAt', 'updatedAt'])
    delete settings[key];

  const counts: Record<string, number> = {};
  for (const [table, rows] of Object.entries(tables))
    counts[table] = rows.length;

  const snapshot: Snapshot = {
    version: SNAPSHOT_VERSION,
    source: { companyCode: company.code, exportedAt: new Date().toISOString() },
    maxTimestamp: new Date(maxTimestamp).toISOString(),
    counts,
    settings,
    tables,
  };

  mkdirSync(dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${OUT_FILE}`);
  console.log(
    Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([t, n]) => `${t}=${n}`)
      .join('  '),
  );
}

main()
  .catch((error: unknown) => {
    console.error('Export failed (nothing was written):', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
