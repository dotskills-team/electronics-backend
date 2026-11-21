/**
 * Shared, dependency-free helpers for the Electronics demo company seed.
 *
 * The seed data is a SNAPSHOT of a real company's business data (units,
 * locations, products, purchases, transfers, sales, returns, payments, ledgers…)
 * exported once to `prisma/seeds/data/electronics-company.json` by
 * `prisma/scripts/export-electronics-seed.ts`, and replayed into a fresh company
 * by `prisma/seeds/seed-electronics-company.ts`.
 *
 * Nothing here touches the database, so it is safe to import from both scripts.
 */
import { createHash } from 'node:crypto';

export const SNAPSHOT_VERSION = 1;

/** Placeholders the exporter writes in place of ids that belong to the SOURCE company. */
export const PLACEHOLDER = {
  tenant: '$TENANT',
  company: '$COMPANY',
  owner: '$OWNER',
} as const;

export interface SnapshotTable {
  /** SQL table name. */
  table: string;
  /** Prisma delegate name (`prisma[model]`). */
  model: string;
  /** `company` rows carry `companyId`; `child` rows are reached through a parent table. */
  scope:
    | { kind: 'company' }
    | { kind: 'child'; fk: string; parentTable: string };
}

/**
 * Insert order == foreign-key order (parents before children). The exporter
 * walks the same list, so export order and insert order can never drift apart.
 */
export const SNAPSHOT_TABLES: SnapshotTable[] = [
  { table: 'units', model: 'unit', scope: { kind: 'company' } },
  { table: 'locations', model: 'location', scope: { kind: 'company' } },
  { table: 'categories', model: 'category', scope: { kind: 'company' } },
  { table: 'suppliers', model: 'supplier', scope: { kind: 'company' } },
  { table: 'customers', model: 'customer', scope: { kind: 'company' } },
  { table: 'variant_attributes', model: 'variantAttribute', scope: { kind: 'company' } },
  {
    table: 'variant_attribute_values',
    model: 'variantAttributeValue',
    scope: { kind: 'child', fk: 'attributeId', parentTable: 'variant_attributes' },
  },
  { table: 'products', model: 'product', scope: { kind: 'company' } },
  { table: 'product_variants', model: 'productVariant', scope: { kind: 'company' } },
  {
    table: 'product_variant_attribute_values',
    model: 'productVariantAttributeValue',
    scope: { kind: 'child', fk: 'variantId', parentTable: 'product_variants' },
  },
  { table: 'purchase_orders', model: 'purchaseOrder', scope: { kind: 'company' } },
  {
    table: 'purchase_order_items',
    model: 'purchaseOrderItem',
    scope: { kind: 'child', fk: 'purchaseOrderId', parentTable: 'purchase_orders' },
  },
  { table: 'goods_receipts', model: 'goodsReceipt', scope: { kind: 'company' } },
  { table: 'purchase_returns', model: 'purchaseReturn', scope: { kind: 'company' } },
  { table: 'stock_transfers', model: 'stockTransfer', scope: { kind: 'company' } },
  { table: 'stock_adjustments', model: 'stockAdjustment', scope: { kind: 'company' } },
  { table: 'inventory', model: 'inventory', scope: { kind: 'company' } },
  { table: 'cash_drawer_sessions', model: 'cashDrawerSession', scope: { kind: 'company' } },
  { table: 'sales', model: 'sale', scope: { kind: 'company' } },
  {
    table: 'sale_items',
    model: 'saleItem',
    scope: { kind: 'child', fk: 'saleId', parentTable: 'sales' },
  },
  {
    table: 'sale_payments',
    model: 'salePayment',
    scope: { kind: 'child', fk: 'saleId', parentTable: 'sales' },
  },
  { table: 'sale_returns', model: 'saleReturn', scope: { kind: 'company' } },
  { table: 'stock_movements', model: 'stockMovement', scope: { kind: 'company' } },
  { table: 'customer_due_ledger', model: 'customerDueLedger', scope: { kind: 'company' } },
  { table: 'supplier_payable_ledger', model: 'supplierPayableLedger', scope: { kind: 'company' } },
  { table: 'sale_sequences', model: 'saleSequence', scope: { kind: 'company' } },
  { table: 'purchase_order_sequences', model: 'purchaseOrderSequence', scope: { kind: 'company' } },
];

export type Row = Record<string, unknown>;

export interface Snapshot {
  version: number;
  source: { companyCode: string; exportedAt: string };
  /** Newest timestamp in the data — the seed shifts every date so this lands just before "now". */
  maxTimestamp: string;
  /** Row counts per table, re-checked by the seed after inserting. */
  counts: Record<string, number>;
  /** CompanySettings flags (feature toggles, tax) of the source company. */
  settings: Row;
  tables: Record<string, Row[]>;
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/** RFC 4122 version-5 (name-based, SHA-1) UUID — same input always gives the same id. */
export function uuidV5(name: string, namespace: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  const hash = createHash('sha1').update(ns).update(name).digest();
  const b = Buffer.from(hash.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** Fixed namespace for the demo-seed ids. Never change it: ids derived from it must stay stable. */
export const DEMO_ID_NAMESPACE = '6f3a0c1e-5c52-4d9e-9a60-3f0b8f0f7a11';

export interface RemapContext {
  tenantId: string;
  companyId: string;
  ownerUserId: string;
  /** Added to every timestamp, in milliseconds. */
  shiftMs: number;
  /** Mixed into every derived id so two companies seeded from one snapshot never collide. */
  idSalt: string;
}

/**
 * Turns the snapshot's rows into rows for the NEW company:
 *  - `$TENANT` / `$COMPANY` / `$OWNER` placeholders -> the new ids,
 *  - every other id -> a stable id derived from (idSalt + old id), so re-running
 *    the seed is deterministic and cross-references (incl. the un-FK'd
 *    `stock_movements.referenceId`) stay consistent,
 *  - every ISO timestamp shifted by `shiftMs`.
 * Throws on any UUID it cannot account for, instead of leaving a dangling reference.
 */
export function remapSnapshot(
  snapshot: Snapshot,
  ctx: RemapContext,
): Record<string, Row[]> {
  const known = new Set<string>();
  for (const rows of Object.values(snapshot.tables)) {
    for (const row of rows) {
      if (typeof row.id === 'string') known.add(row.id.toLowerCase());
    }
  }
  const newId = (old: string) =>
    uuidV5(`${ctx.idSalt}:${old.toLowerCase()}`, DEMO_ID_NAMESPACE);

  const out: Record<string, Row[]> = {};
  for (const { table } of SNAPSHOT_TABLES) {
    out[table] = (snapshot.tables[table] ?? []).map((row) => {
      const next: Row = {};
      for (const [column, value] of Object.entries(row)) {
        if (typeof value === 'string') {
          if (value === PLACEHOLDER.tenant) next[column] = ctx.tenantId;
          else if (value === PLACEHOLDER.company) next[column] = ctx.companyId;
          else if (value === PLACEHOLDER.owner) next[column] = ctx.ownerUserId;
          else if (UUID_RE.test(value)) {
            if (!known.has(value.toLowerCase())) {
              throw new Error(
                `Snapshot error: ${table}.${column} references ${value}, which is not part of the snapshot.`,
              );
            }
            next[column] = newId(value);
          } else if (ISO_RE.test(value)) {
            next[column] = new Date(Date.parse(value) + ctx.shiftMs).toISOString();
          } else next[column] = value;
        } else if (value !== null && typeof value === 'object') {
          throw new Error(
            `Snapshot error: ${table}.${column} holds an object/array; the seed only supports scalar columns here.`,
          );
        } else next[column] = value;
      }
      return next;
    });
  }
  return out;
}

/** Sort key used so exported rows come out in a stable, diff-friendly order. */
export function compareRows(a: Row, b: Row): number {
  const ka = `${String(a.createdAt ?? a.year ?? '')}|${String(a.id ?? '')}`;
  const kb = `${String(b.createdAt ?? b.year ?? '')}|${String(b.id ?? '')}`;
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}
