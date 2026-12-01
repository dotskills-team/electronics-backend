/**
 * Seeds a complete Electronics company: its owner login, roles, a complimentary
 * subscription and a full set of business data (units, locations, products,
 * purchases, transfers, sales, returns, payments, ledgers, cash-drawer session).
 *
 * Runs inside ONE database transaction and ends with an integrity check, so it
 * either leaves a fully consistent company or leaves nothing at all. It is also
 * idempotent: if the company already exists it does nothing.
 *
 * Configuration (environment variables)
 *   SEED_ELECTRONICS_COMPANY    "true" | "false". Default: true outside production,
 *                               false in production (must be opted into).
 *   ELECTRONICS_OWNER_EMAIL     default electronics@dotskills.com
 *   ELECTRONICS_OWNER_PASSWORD  default Electro@2026 outside production; REQUIRED in production.
 *   ELECTRONICS_COMPANY_NAME    default "ElectroHub Electronics Ltd"
 *
 * Data comes from prisma/seeds/data/electronics-company.json
 * (regenerate with `npm run db:export-electronics-seed`).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { Prisma, type PrismaClient } from '../../src/generated/phase-1-prisma/client';
import { hashPassword } from '../../src/common/utils/password.util';
import {
  COMPANY_PERMISSION_CODES,
  DEFAULT_COMPANY_ROLES,
} from '../../src/common/constants/default-company-roles';
import {
  remapSnapshot,
  SNAPSHOT_TABLES,
  SNAPSHOT_VERSION,
  type Row,
  type Snapshot,
} from './lib/electronics-snapshot';

export const ELECTRONICS_COMPANY_CODE = 'ELECTROHUB-01';
const TENANT_CODE = 'ELECTROHUB';
const TENANT_SLUG = 'electrohub-electronics';
const INDUSTRY_CODE = 'ELECTRONICS';
const SNAPSHOT_FILE = resolve(__dirname, 'data/electronics-company.json');

/** Document-line tables with a `position` column, and the parent each position counts within. */
const LINE_POSITION_PARENT: Record<string, string> = {
  sale_items: 'saleId',
  sale_payments: 'saleId',
  purchase_order_items: 'purchaseOrderId',
};

type Tx = Prisma.TransactionClient;

export interface ElectronicsSeedConfig {
  enabled: boolean;
  ownerEmail: string;
  ownerPassword: string;
  companyName: string;
}

/** Reads and validates the environment. Throws a clear error for an unsafe production setup. */
export function readElectronicsSeedConfig(
  env: NodeJS.ProcessEnv = process.env,
): ElectronicsSeedConfig {
  const production = env.NODE_ENV === 'production';
  const flag = env.SEED_ELECTRONICS_COMPANY?.trim().toLowerCase();
  const enabled = flag ? flag === 'true' : !production;

  const ownerEmail = (env.ELECTRONICS_OWNER_EMAIL ?? 'electronics@dotskills.com')
    .trim()
    .toLowerCase();
  const ownerPassword =
    env.ELECTRONICS_OWNER_PASSWORD ?? (production ? '' : 'Electro@2026');
  const companyName = (env.ELECTRONICS_COMPANY_NAME ?? 'ElectroHub Electronics Ltd').trim();

  if (enabled) {
    if (!ownerPassword) {
      throw new Error(
        'ELECTRONICS_OWNER_PASSWORD must be set when seeding the Electronics company in production.',
      );
    }
    if (
      ownerPassword.length < 12 ||
      !/[a-z]/.test(ownerPassword) ||
      !/[A-Z]/.test(ownerPassword) ||
      !/\d/.test(ownerPassword) ||
      !/[^A-Za-z0-9]/.test(ownerPassword)
    ) {
      throw new Error(
        'ELECTRONICS_OWNER_PASSWORD must be at least 12 characters with upper-case, lower-case, a digit and a symbol.',
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      throw new Error(`ELECTRONICS_OWNER_EMAIL "${ownerEmail}" is not a valid email address.`);
    }
  }
  return { enabled, ownerEmail, ownerPassword, companyName };
}

export interface ElectronicsSeedResult {
  created: boolean;
  companyId: string;
  ownerEmail: string;
  summary: string;
}

export function loadSnapshot(): Snapshot {
  const snapshot = JSON.parse(readFileSync(SNAPSHOT_FILE, 'utf8')) as Snapshot;
  if (snapshot.version !== SNAPSHOT_VERSION) {
    throw new Error(
      `Seed snapshot version ${snapshot.version} is not supported (expected ${SNAPSHOT_VERSION}). Re-export it.`,
    );
  }
  return snapshot;
}

export async function seedElectronicsCompany(
  prisma: PrismaClient,
  options: { config: ElectronicsSeedConfig; actorUserId?: string },
): Promise<ElectronicsSeedResult> {
  const { config } = options;

  const existing = await prisma.company.findFirst({
    where: { code: ELECTRONICS_COMPANY_CODE },
    select: { id: true },
  });
  if (existing) {
    return {
      created: false,
      companyId: existing.id,
      ownerEmail: config.ownerEmail,
      summary: `Company ${ELECTRONICS_COMPANY_CODE} already exists — nothing to do.`,
    };
  }

  const snapshot = loadSnapshot();
  // Hashing is deliberately slow (argon2) — do it before opening the transaction.
  const passwordHash = await hashPassword(config.ownerPassword);
  const now = new Date();

  const result = await prisma.$transaction(
    async (tx) => {
      // ---- prerequisites (permissions and plans come from the main seed) ------------------------
      // The main seed does not create an Electronics industry, so make sure it exists.
      // An existing one (e.g. created from the admin panel) is left exactly as it is.
      const industry = await tx.industry.upsert({
        where: { code: INDUSTRY_CODE },
        update: {},
        create: {
          code: INDUSTRY_CODE,
          name: 'Electronics & Appliances',
          description: 'Electronics, mobile accessories and home appliances retail business',
          status: 'ACTIVE',
        },
      });
      const permissions = await tx.permission.findMany({
        where: { code: { in: COMPANY_PERMISSION_CODES }, status: 'ACTIVE' },
        select: { id: true, code: true },
      });
      const permissionByCode = new Map(permissions.map((p) => [p.code, p.id]));
      const missing = COMPANY_PERMISSION_CODES.filter((code) => !permissionByCode.has(code));
      if (missing.length > 0) {
        throw new Error(
          `${missing.length} company permissions are missing (e.g. ${missing[0]}). Run the main seed first.`,
        );
      }
      const { plan, price } = await findSubscriptionPlan(tx);

      // ---- tenant, owner, company -------------------------------------------------------------------
      const tenant = await tx.tenant.upsert({
        where: { code: TENANT_CODE },
        update: {},
        create: {
          code: TENANT_CODE,
          name: 'ElectroHub Electronics',
          slug: TENANT_SLUG,
          status: 'ACTIVE',
          activatedAt: now,
        },
      });

      let owner = await tx.user.findUnique({ where: { email: config.ownerEmail } });
      if (owner && owner.status !== 'ACTIVE') {
        throw new Error(`User ${config.ownerEmail} exists but is ${owner.status}; refusing to use it as owner.`);
      }
      // An existing account keeps its own password — the seed never overwrites a login.
      owner ??= await tx.user.create({
        data: {
          email: config.ownerEmail,
          fullName: 'ElectroHub Owner',
          passwordHash,
          passwordChangedAt: now,
          status: 'ACTIVE',
        },
      });
      const actorUserId = options.actorUserId ?? owner.id;

      const company = await tx.company.create({
        data: {
          tenantId: tenant.id,
          industryId: industry.id,
          createdByUserId: actorUserId,
          code: ELECTRONICS_COMPANY_CODE,
          legalName: config.companyName,
          tradeName: config.companyName.replace(/\s+(Ltd\.?|Limited)$/i, ''),
          email: config.ownerEmail,
          baseCurrencyCode: 'BDT',
          timezone: 'Asia/Dhaka',
        },
      });
      await tx.companySettings.create({
        data: {
          ...(snapshot.settings as Omit<
            Prisma.CompanySettingsUncheckedCreateInput,
            'tenantId' | 'companyId'
          >),
          tenantId: tenant.id,
          companyId: company.id,
        },
      });

      // ---- roles, owner membership (same steps as CompanyRbacService.bootstrap) ----------------------
      const roleIds = new Map<string, string>();
      for (const definition of DEFAULT_COMPANY_ROLES) {
        const role = await tx.companyRole.create({
          data: {
            tenantId: tenant.id,
            companyId: company.id,
            code: definition.code,
            name: definition.name,
            isSystem: true,
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        roleIds.set(definition.code, role.id);
        await tx.companyRolePermission.createMany({
          data: definition.permissions.map((code) => ({
            companyRoleId: role.id,
            permissionId: permissionByCode.get(code)!,
            effect: 'ALLOW' as const,
            assignedByUserId: actorUserId,
          })),
        });
      }

      const member = await tx.companyMember.create({
        data: {
          tenantId: tenant.id,
          companyId: company.id,
          userId: owner.id,
          designation: 'Company Owner',
          status: 'ACTIVE',
          invitedAt: now,
          joinedAt: now,
          activatedAt: now,
        },
        select: { id: true },
      });
      await tx.companyMemberRole.create({
        data: {
          companyMemberId: member.id,
          companyRoleId: roleIds.get('COMPANY_OWNER')!,
          assignedByUserId: actorUserId,
        },
      });
      await tx.companyMemberScope.create({
        data: {
          tenantId: tenant.id,
          companyId: company.id,
          companyMemberId: member.id,
          scopeType: 'COMPANY',
          scopeKey: '*',
          assignedByUserId: actorUserId,
        },
      });
      await tx.companyOwnership.create({
        data: {
          tenantId: tenant.id,
          companyId: company.id,
          companyMemberId: member.id,
          isPrimary: true,
          assignedByUserId: actorUserId,
        },
      });

      // ---- complimentary subscription -> company goes LIVE (same effect as SubscriptionService) ------------
      const subscription = await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          companyId: company.id,
          planId: plan.id,
          status: 'ACTIVE',
          billingCycle: price.billingCycle,
          startsAt: now,
          currentPeriodStart: now,
          // Far-future end: schedulers never look at isComplimentary, so a short period would still be acted on.
          currentPeriodEnd: new Date(now.getTime() + 3650 * 24 * 60 * 60 * 1000),
          autoRenew: false,
          isComplimentary: true,
          priceSnapshot: {
            planId: plan.id,
            planCode: plan.code,
            planName: plan.name,
            billingCycle: price.billingCycle,
            currencyCode: price.currencyCode,
            amount: price.amount.toString(),
            capturedAt: now.toISOString(),
            note: 'complimentary — created by prisma/seeds/seed-electronics-company.ts',
          } as Prisma.InputJsonValue,
        },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: subscription.id,
          tenantId: tenant.id,
          companyId: company.id,
          fromStatus: null,
          toStatus: 'ACTIVE',
          reason: 'Complimentary subscription granted by database seed',
          source: 'SEED',
          actorUserId,
        },
      });
      await tx.company.update({
        where: { id: company.id },
        data: { status: 'LIVE', goLiveAt: now },
      });

      // ---- business data ------------------------------------------------------------------------------------
      const shiftMs = now.getTime() - 60_000 - Date.parse(snapshot.maxTimestamp);
      const rows = remapSnapshot(snapshot, {
        tenantId: tenant.id,
        companyId: company.id,
        ownerUserId: owner.id,
        shiftMs,
        idSalt: ELECTRONICS_COMPANY_CODE,
      });
      for (const { table, model } of SNAPSHOT_TABLES) {
        const tableRows = rows[table];
        if (!tableRows || tableRows.length === 0) continue;
        // Document lines keep their order on the receipt / purchase order: a
        // snapshot that predates the `position` column gets it from the
        // order the lines appear in the snapshot.
        const positionParent = LINE_POSITION_PARENT[table];
        if (positionParent) {
          const next = new Map<unknown, number>();
          for (const row of tableRows) {
            const n = next.get(row[positionParent]) ?? 0;
            next.set(row[positionParent], n + 1);
            if (row.position == null) row.position = n;
          }
        }
        const delegate = (tx as unknown as Record<string, { createMany: (a: { data: Row[] }) => Promise<unknown> }>)[model];
        if (table === 'units') {
          // Derived units (Dozen, Gram…) point at their base unit — insert base units first.
          await delegate.createMany({ data: tableRows.filter((r) => r.baseUnitId == null) });
          await delegate.createMany({ data: tableRows.filter((r) => r.baseUnitId != null) });
        } else {
          await delegate.createMany({ data: tableRows });
        }
      }

      // Each sale stores its cost (Sale.cogsAmount = SUM of line quantity * unitCost);
      // the snapshot may predate that column, so it is always derived from the lines here.
      await tx.$executeRaw`
        UPDATE sales s
        JOIN (SELECT "saleId", SUM(quantity * "unitCost") AS cogs FROM sale_items GROUP BY "saleId") x
          ON x."saleId" = s.id
        SET s."cogsAmount" = x.cogs
        WHERE s."companyId" = ${company.id}
      `;
      // Daily report totals (normally kept up to date by every sale/void) are
      // built here from the inserted sales.
      await tx.$executeRaw`
        INSERT INTO sales_daily_summary ("tenantId", "companyId", day, "locationId", "saleCount", "totalAmount", "taxAmount", "cogsAmount")
        SELECT "tenantId", "companyId", DATE("saleDate"), "locationId", COUNT(*), SUM("totalAmount"), SUM("taxAmount"), SUM("cogsAmount")
        FROM sales WHERE "companyId" = ${company.id} AND status = 'COMPLETED'
        GROUP BY "tenantId", "companyId", DATE("saleDate"), "locationId"
      `;
      await tx.$executeRaw`
        INSERT INTO sales_daily_payment_summary ("tenantId", "companyId", day, "locationId", method, amount)
        SELECT s."tenantId", s."companyId", DATE(s."saleDate"), s."locationId", p.method, SUM(p.amount)
        FROM sales s JOIN sale_payments p ON p."saleId" = s.id
        WHERE s."companyId" = ${company.id} AND s.status = 'COMPLETED'
        GROUP BY s."tenantId", s."companyId", DATE(s."saleDate"), s."locationId", p.method
      `;

      // ---- integrity: refuse to commit anything inconsistent ----------------------------------------------------
      const problems = await verifyCompanyData(tx, company.id, snapshot.counts);
      if (problems.length > 0) {
        throw new Error(`Electronics seed integrity check failed:\n  - ${problems.join('\n  - ')}`);
      }

      return { companyId: company.id };
    },
    { timeout: 180_000, maxWait: 30_000 },
  );

  const c = snapshot.counts;
  return {
    created: true,
    companyId: result.companyId,
    ownerEmail: config.ownerEmail,
    summary:
      `Seeded ${config.companyName} (${ELECTRONICS_COMPANY_CODE}): ${c.products} products, ${c.units} units, ` +
      `${c.locations} locations, ${c.purchase_orders} purchase orders, ${c.stock_transfers} transfers, ` +
      `${c.sales} sales, ${c.sale_returns} sale returns.`,
  };
}

/** Prefers the default-trial plan, then any ACTIVE plan with an active price (mirrors backfill-complimentary-subscriptions.ts). */
async function findSubscriptionPlan(tx: Tx) {
  const candidates = await tx.plan.findMany({
    where: { status: 'ACTIVE' },
    orderBy: [{ isDefaultTrial: 'desc' }, { createdAt: 'asc' }],
  });
  for (const plan of candidates) {
    const price = await tx.planPrice.findFirst({
      where: { planId: plan.id, isActive: true, currencyCode: 'BDT' },
      orderBy: [{ billingCycle: 'asc' }, { effectiveFrom: 'desc' }],
    });
    if (price) return { plan, price };
  }
  throw new Error('No ACTIVE plan with an active BDT price exists. Run the main seed first.');
}

/**
 * Cross-checks the freshly inserted company. Returns a list of problems (empty = consistent).
 * These are the same invariants the live application maintains, so a pass means the
 * seeded books balance exactly like a company created through the app.
 */
export async function verifyCompanyData(
  tx: Tx,
  companyId: string,
  expectedCounts: Record<string, number>,
): Promise<string[]> {
  const problems: string[] = [];
  const num = (v: unknown) => Number(v);

  // 1. row counts
  for (const spec of SNAPSHOT_TABLES) {
    const sql =
      spec.scope.kind === 'company'
        ? `SELECT count(*) AS n FROM "${spec.table}" WHERE "companyId" = ?`
        : `SELECT count(*) AS n FROM "${spec.table}" c WHERE c."${spec.scope.fk}" IN (SELECT id FROM "${spec.scope.parentTable}" WHERE "companyId" = ?)`;
    const [row] = await tx.$queryRawUnsafe<{ n: number }[]>(sql, companyId);
    const expected = expectedCounts[spec.table] ?? 0;
    if (num(row.n) !== expected) problems.push(`${spec.table}: ${row.n} rows, expected ${expected}`);
  }

  const one = async (query: Prisma.Sql) => num((await tx.$queryRaw<{ n: number }[]>(query))[0]?.n ?? 0);

  // 2. every stock balance == sum of its movements (both directions).
  // MySQL has no FULL JOIN, so: stock rows vs. their movements, plus
  // movements that have no stock row at all.
  const movementSums = Prisma.sql`(SELECT "productId", "variantId", "locationId", SUM("changeQty") s
                 FROM stock_movements WHERE "companyId" = ${companyId} GROUP BY 1, 2, 3)`;
  const stockOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM (
      SELECT i.quantity AS q, COALESCE(m.s, 0) AS s
      FROM inventory i
      LEFT JOIN ${movementSums} m
        ON m."productId" = i."productId" AND m."locationId" = i."locationId"
       AND m."variantId" <=> i."variantId"
      WHERE i."companyId" = ${companyId}
      UNION ALL
      SELECT 0 AS q, m.s AS s
      FROM ${movementSums} m
      WHERE NOT EXISTS (SELECT 1 FROM inventory i
                        WHERE i."companyId" = ${companyId}
                          AND i."productId" = m."productId" AND i."locationId" = m."locationId"
                          AND i."variantId" <=> m."variantId")
    ) x WHERE ABS(x.q - x.s) > 0.0005`);
  if (stockOff > 0) problems.push(`${stockOff} stock balances differ from the sum of their movements`);

  // 3. the latest movement of every stock row reports the current balance
  const balanceOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM inventory i
    WHERE i."companyId" = ${companyId} AND NOT EXISTS (
      SELECT 1 FROM stock_movements m
      WHERE m."productId" = i."productId" AND m."locationId" = i."locationId"
        AND m."variantId" <=> i."variantId"
        AND m."createdAt" = (SELECT MAX(m2."createdAt") FROM stock_movements m2
                             WHERE m2."productId" = i."productId" AND m2."locationId" = i."locationId"
                               AND m2."variantId" <=> i."variantId")
        AND ABS(m."balanceAfter" - i.quantity) <= 0.0005)`);
  if (balanceOff > 0) problems.push(`${balanceOff} stock rows whose latest movement balance differs`);

  // 4. customer due / supplier payable balances == their ledgers
  const dueOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM customers c WHERE c."companyId" = ${companyId}
      AND ABS(c."dueBalance" - COALESCE((SELECT SUM(CASE WHEN l."entryType" = 'DUE' THEN l.amount ELSE -l.amount END)
                                         FROM customer_due_ledger l WHERE l."customerId" = c.id), 0)) > 0.01`);
  if (dueOff > 0) problems.push(`${dueOff} customers whose due balance differs from their ledger`);
  const payableOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM suppliers s WHERE s."companyId" = ${companyId}
      AND ABS(s."payableBalance" - COALESCE((SELECT SUM(CASE WHEN l."entryType" = 'PAYABLE' THEN l.amount ELSE -l.amount END)
                                             FROM supplier_payable_ledger l WHERE l."supplierId" = s.id), 0)) > 0.01`);
  if (payableOff > 0) problems.push(`${payableOff} suppliers whose payable balance differs from their ledger`);

  // 5. sales add up: payments == total, items == subtotal
  const salePayOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM sales s WHERE s."companyId" = ${companyId}
      AND ABS(s."totalAmount" - COALESCE((SELECT SUM(p.amount) FROM sale_payments p WHERE p."saleId" = s.id), 0)) > 0.01`);
  if (salePayOff > 0) problems.push(`${salePayOff} sales whose payments differ from their total`);
  const saleSubOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM sales s WHERE s."companyId" = ${companyId}
      AND ABS(s.subtotal - COALESCE((SELECT SUM(i.quantity * i."unitPrice") FROM sale_items i WHERE i."saleId" = s.id), 0)) > 0.01`);
  if (saleSubOff > 0) problems.push(`${saleSubOff} sales whose subtotal differs from their items`);
  const saleCogsOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM sales s WHERE s."companyId" = ${companyId}
      AND ABS(s."cogsAmount" - COALESCE((SELECT SUM(i.quantity * i."unitCost") FROM sale_items i WHERE i."saleId" = s.id), 0)) > 0.0001`);
  if (saleCogsOff > 0) problems.push(`${saleCogsOff} sales whose cogsAmount differs from their items`);
  const summaryOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM (
      SELECT DATE(s."saleDate") AS day, s."locationId", COUNT(*) AS c, SUM(s."totalAmount") AS t, SUM(s."cogsAmount") AS g
      FROM sales s WHERE s."companyId" = ${companyId} AND s.status = 'COMPLETED'
      GROUP BY DATE(s."saleDate"), s."locationId"
    ) x
    LEFT JOIN sales_daily_summary d ON d."companyId" = ${companyId} AND d.day = x.day AND d."locationId" = x."locationId"
    WHERE d.day IS NULL OR d."saleCount" <> x.c OR ABS(d."totalAmount" - x.t) > 0.0001 OR ABS(d."cogsAmount" - x.g) > 0.0001`);
  if (summaryOff > 0) problems.push(`${summaryOff} branch-days whose daily summary differs from their sales`);
  const poOff = await one(Prisma.sql`
    SELECT count(*) AS n FROM purchase_orders o WHERE o."companyId" = ${companyId}
      AND ABS(o."totalAmount" - COALESCE((SELECT SUM(i."orderedQty" * i."unitCost") FROM purchase_order_items i WHERE i."purchaseOrderId" = o.id), 0)) > 0.01`);
  if (poOff > 0) problems.push(`${poOff} purchase orders whose total differs from their items`);

  // 6. nothing negative
  const negative = await one(Prisma.sql`
    SELECT ((SELECT count(*) FROM inventory WHERE "companyId" = ${companyId} AND quantity < 0)
          + (SELECT count(*) FROM customers WHERE "companyId" = ${companyId} AND "dueBalance" < 0)
          + (SELECT count(*) FROM suppliers WHERE "companyId" = ${companyId} AND "payableBalance" < 0)) AS n`);
  if (negative > 0) problems.push(`${negative} negative stock / due / payable balances`);

  return problems;
}
