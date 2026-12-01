import { BadRequestException, Injectable } from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { LocationAccessService } from '../../../common/services/location-access.service';
import type { CompanyContext } from '../../../common/types/company-context.type';
import { parseReportDateRange } from '../../reporting/report-date-range.util';
import {
  PosQuickPicksQueryDto,
  PosStockQueryDto,
  PosTopSellingQueryDto,
} from './dto/pos-insights.dto';
import { PRODUCT_SELECT } from '../../master-data/product/product.service';
import { parseBinCode } from '../../master-data/product/bin-code.util';

/** "Red / S" for one variant, built the same way the Stock Report builds it (attribute-name order). */
const VARIANT_LABEL_SQL = Prisma.sql`(
  SELECT GROUP_CONCAT(vav.value ORDER BY va.name SEPARATOR ' / ')
  FROM product_variant_attribute_values pvav
  JOIN variant_attribute_values vav ON vav.id = pvav."attributeValueId"
  JOIN variant_attributes va ON va.id = vav."attributeId"
  WHERE pvav."variantId" = v.id
)`;

const MAX_TOP_SELLING_DAYS = 366;

/** Quick picks rank the products of the last N days of the branch's sales. */
const QUICK_PICKS_DAYS = 30;
/** Ranking changes slowly; recomputing it on every POS load would be waste. */
const QUICK_PICKS_CACHE_MS = 5 * 60_000;
const quickPicksCache = new Map<
  string,
  { expiresAt: number; value: unknown[] }
>();

interface StockRow {
  binCode: string | null;
  productId: string;
  variantId: string | null;
  name: string;
  sku: string;
  variantLabel: string | null;
  quantity: unknown;
  reorderLevel: unknown;
  unitCode: string | null;
  unitName: string | null;
}

interface TopSellingRow {
  productId: string;
  variantId: string | null;
  name: string;
  sku: string;
  variantLabel: string | null;
  soldQuantity: unknown;
  saleCount: number;
  unitCode: string | null;
  unitName: string | null;
}

const dec = (value: unknown) => new Prisma.Decimal(String(value ?? 0));

/**
 * Read-only views for the POS screen, deliberately a narrow subset of the
 * Reports module: a Cashier (who has no `REPORT_READ`) needs to see "what is
 * low", "what do we have" and "what sells" while serving a customer, but must
 * not see revenue, cost or profit — so nothing here returns any money value,
 * and every query is pinned to ONE Location the actor is allowed to access.
 *
 * "Stock" is computed from the product list (LEFT JOIN Inventory), not from
 * Inventory alone, so an active product that has never been stocked at this
 * Location still shows up with quantity 0 instead of silently missing.
 */
@Injectable()
export class PosInsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locationAccessService: LocationAccessService,
  ) {}

  /**
   * Every sellable thing at this Location: a plain product, or one row per
   * variant of a variant-tracked product (the parent itself is never sold).
   */
  private itemsCte(context: CompanyContext, locationId: string) {
    return Prisma.sql`
      items AS (
        SELECT p.id AS product_id, CAST(NULL AS CHAR(36)) AS variant_id, p.name AS name,
               p.sku AS sku, CAST(NULL AS CHAR) AS variant_label, p.barcode AS barcode,
               p."reorderLevel" AS reorder_level, p."baseUnitId" AS base_unit_id
        FROM products p
        WHERE p."tenantId" = ${context.tenantId}
          AND p."companyId" = ${context.companyId}
          AND p."status" = 'ACTIVE'
          AND p."hasVariants" = false
        UNION ALL
        SELECT p.id, v.id, p.name, v.sku, ${VARIANT_LABEL_SQL}, v.barcode,
               p."reorderLevel", p."baseUnitId"
        FROM product_variants v
        JOIN products p ON p.id = v."productId"
        WHERE v."tenantId" = ${context.tenantId}
          AND v."companyId" = ${context.companyId}
          AND v."status" = 'ACTIVE'
          AND p."status" = 'ACTIVE'
      ),
      stock AS (
        SELECT it.*, COALESCE(inv.quantity, 0) AS quantity
        FROM items it
        LEFT JOIN inventory inv
          ON inv."productId" = it.product_id
         -- <=> is MySQL's NULL-safe equals (NULL <=> NULL is true).
         AND inv."variantId" <=> it.variant_id
         AND inv."locationId" = ${locationId}
         AND inv."tenantId" = ${context.tenantId}
         AND inv."companyId" = ${context.companyId}
      )`;
  }

  /** Counts for the POS buttons' badges — independent of any search/page. */
  async getStockSummary(context: CompanyContext, locationId: string) {
    await this.locationAccessService.assertHasLocationAccess(
      context,
      locationId,
    );
    const rows = await this.prisma.$queryRaw<
      { total: number; low: number; out: number }[]
    >(Prisma.sql`
      WITH ${this.itemsCte(context, locationId)}
      SELECT CAST(COUNT(*) AS DOUBLE) AS total,
             CAST(SUM(CASE WHEN quantity < reorder_level THEN 1 ELSE 0 END) AS DOUBLE) AS low,
             CAST(SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END) AS DOUBLE) AS "out"
      FROM stock
    `);
    const row = rows[0];
    return {
      success: true,
      data: {
        totalItems: row?.total ?? 0,
        lowStockCount: row?.low ?? 0,
        outOfStockCount: row?.out ?? 0,
      },
    };
  }

  /** Low-stock list (`lowOnly`) or the full stock list; name + quantity (+ reorder level) only. */
  async listStock(context: CompanyContext, query: PosStockQueryDto) {
    await this.locationAccessService.assertHasLocationAccess(
      context,
      query.locationId,
    );
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const skip = (page - 1) * limit;

    const search = query.search?.trim();
    // A search that is a shelf code ("A-1-1", "a-01-1") lists what is in that
    // bin at this branch; anything else matches name / SKU / barcode.
    const bin = search ? parseBinCode(search) : null;
    // Every column is qualified with `s.` — the page query also joins `units`
    // (which has its own `name`), so a bare `name` would be ambiguous.
    const searchFilter = bin
      ? Prisma.sql`AND b."binCode" = ${bin.code}`
      : search
        ? Prisma.sql`AND (s.name LIKE ${`%${escapeLike(search)}%`} OR s.sku LIKE ${`%${escapeLike(search)}%`} OR s.barcode LIKE ${`%${escapeLike(search)}%`})`
        : Prisma.empty;
    // The product's shelf code at this branch (one row per product+branch).
    const binJoin = Prisma.sql`
      LEFT JOIN product_bin_locations b
        ON b."productId" = s.product_id AND b."locationId" = ${query.locationId}`;
    const lowFilter = query.lowOnly
      ? Prisma.sql`AND s.quantity < s.reorder_level`
      : Prisma.empty;
    // Low list: most urgent first (biggest shortfall); full list: A-Z.
    // MySQL already sorts NULL first in ascending order, so a plain product
    // (no variant label) comes before its variants without NULLS FIRST.
    const order = query.lowOnly
      ? Prisma.sql`ORDER BY (s.reorder_level - s.quantity) DESC, s.name ASC, s.variant_label ASC`
      : Prisma.sql`ORDER BY s.name ASC, s.variant_label ASC`;

    const [rows, totals] = await Promise.all([
      this.prisma.$queryRaw<StockRow[]>(Prisma.sql`
        WITH ${this.itemsCte(context, query.locationId)}
        SELECT s.product_id AS "productId", s.variant_id AS "variantId",
               s.name AS name, s.sku AS sku, s.variant_label AS "variantLabel",
               s.quantity AS quantity, s.reorder_level AS "reorderLevel",
               u.code AS "unitCode", u.name AS "unitName",
               b."binCode" AS "binCode"
        FROM stock s
        LEFT JOIN units u ON u.id = s.base_unit_id
        ${binJoin}
        WHERE TRUE ${searchFilter} ${lowFilter}
        ${order}
        LIMIT ${limit} OFFSET ${skip}
      `),
      this.prisma.$queryRaw<{ count: number }[]>(Prisma.sql`
        WITH ${this.itemsCte(context, query.locationId)}
        SELECT CAST(COUNT(*) AS DOUBLE) AS count FROM stock s
        ${binJoin}
        WHERE TRUE ${searchFilter} ${lowFilter}
      `),
    ]);

    const total = totals[0]?.count ?? 0;
    return {
      success: true,
      data: rows.map((row) => {
        const quantity = dec(row.quantity);
        const reorderLevel = dec(row.reorderLevel);
        return {
          productId: row.productId,
          variantId: row.variantId,
          name: row.variantLabel
            ? `${row.name} — ${row.variantLabel}`
            : row.name,
          sku: row.sku,
          quantity,
          reorderLevel,
          unitCode: row.unitCode,
          unitName: row.unitName,
          binCode: row.binCode,
          isLow: quantity.lessThan(reorderLevel),
          isOutOfStock: quantity.lessThanOrEqualTo(0),
        };
      }),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Best sellers at this Location for a date range, ranked by quantity sold
   * (in the product's BASE unit, so 2 dozen + 5 pieces counts as 29, not 7).
   * COMPLETED sales only, so voided sales never count; returns are not
   * netted — same convention as every other sales report. No money values.
   */
  /**
   * The branch's best sellers of the last 30 days, as full product rows the
   * POS can add straight to the cart (shown under the search box).
   *
   * Ranked by how many sales a product was in (not quantity, which mixes
   * units like dozens and pieces). The query is answered from two covering
   * indexes — sales_location_saledate_status_idx (branch + date + status)
   * and sale_items_sale_product_idx (sale -> product) — so it never reads a
   * table row; measured ~0.35 s for a branch with 17k sales in the window
   * on a 10-lakh-sale database. The result is cached per branch for 5 min.
   */
  async getQuickPicks(context: CompanyContext, query: PosQuickPicksQueryDto) {
    await this.locationAccessService.assertHasLocationAccess(
      context,
      query.locationId,
    );
    const limit = query.limit ?? 12;
    const key = `${context.companyId}|${query.locationId}|${limit}`;
    const cached = quickPicksCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return { success: true, data: cached.value };
    }

    const from = new Date(Date.now() - QUICK_PICKS_DAYS * 86_400_000);
    // A few extra ids, so inactive products can be dropped and still fill the row.
    const ranked = await this.prisma.$queryRaw<{ productId: string }[]>`
      SELECT si."productId" AS "productId"
      FROM sales s
      JOIN sale_items si ON si."saleId" = s.id
      WHERE s."tenantId" = ${context.tenantId}
        AND s."companyId" = ${context.companyId}
        AND s."locationId" = ${query.locationId}
        AND s."saleDate" >= ${from}
        AND s.status = 'COMPLETED'
      GROUP BY si."productId"
      ORDER BY COUNT(*) DESC, si."productId" ASC
      LIMIT ${limit + 8}
    `;

    let value: unknown[] = [];
    if (ranked.length > 0) {
      const products = await this.prisma.product.findMany({
        where: {
          id: { in: ranked.map((r) => r.productId) },
          tenantId: context.tenantId,
          companyId: context.companyId,
          status: 'ACTIVE',
        },
        select: PRODUCT_SELECT,
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      value = ranked
        .map((r) => byId.get(r.productId))
        .filter((p) => p !== undefined)
        .slice(0, limit);
    }

    if (quickPicksCache.size > 1000) quickPicksCache.clear();
    quickPicksCache.set(key, {
      value,
      expiresAt: Date.now() + QUICK_PICKS_CACHE_MS,
    });
    return { success: true, data: value };
  }

  async getTopSelling(context: CompanyContext, query: PosTopSellingQueryDto) {
    await this.locationAccessService.assertHasLocationAccess(
      context,
      query.locationId,
    );
    const { from, to } = parseReportDateRange(query.dateFrom, query.dateTo);
    if ((to.getTime() - from.getTime()) / 86_400_000 > MAX_TOP_SELLING_DAYS) {
      throw new BadRequestException(
        `Date range cannot exceed ${MAX_TOP_SELLING_DAYS} days`,
      );
    }
    const limit = query.limit ?? 10;

    const rows = await this.prisma.$queryRaw<TopSellingRow[]>(Prisma.sql`
      SELECT si."productId" AS "productId", si."variantId" AS "variantId",
             p.name AS name,
             COALESCE(v.sku, p.sku) AS sku,
             CASE WHEN v.id IS NULL THEN NULL ELSE ${VARIANT_LABEL_SQL} END AS "variantLabel",
             SUM(si.quantity * COALESCE(su."conversionFactor", 1)) AS "soldQuantity",
             CAST(COUNT(DISTINCT si."saleId") AS DOUBLE) AS "saleCount",
             bu.code AS "unitCode", bu.name AS "unitName"
      FROM sale_items si
      JOIN sales s ON s.id = si."saleId"
      JOIN products p ON p.id = si."productId"
      LEFT JOIN product_variants v ON v.id = si."variantId"
      LEFT JOIN units su ON su.id = si."unitId"
      LEFT JOIN units bu ON bu.id = p."baseUnitId"
      WHERE s."tenantId" = ${context.tenantId}
        AND s."companyId" = ${context.companyId}
        AND s."locationId" = ${query.locationId}
        AND s."status" = 'COMPLETED'
        AND s."saleDate" >= ${from}
        AND s."saleDate" <= ${to}
      GROUP BY si."productId", si."variantId", p.name, p.sku, v.id, v.sku, bu.code, bu.name
      ORDER BY SUM(si.quantity * COALESCE(su."conversionFactor", 1)) DESC, p.name ASC
      LIMIT ${limit}
    `);

    return {
      success: true,
      data: rows.map((row, index) => ({
        rank: index + 1,
        productId: row.productId,
        variantId: row.variantId,
        name: row.variantLabel ? `${row.name} — ${row.variantLabel}` : row.name,
        sku: row.sku,
        soldQuantity: dec(row.soldQuantity),
        saleCount: row.saleCount,
        unitCode: row.unitCode,
        unitName: row.unitName,
      })),
    };
  }
}

/**
 * A user typing "50%" or "a_b" must match literally, not as LIKE wildcards.
 * LIKE ignores letter case here because the tables use the case-insensitive
 * utf8mb4_0900_as_ci collation (the PostgreSQL version used ILIKE).
 */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
