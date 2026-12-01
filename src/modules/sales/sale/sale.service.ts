import { randomUUID } from 'crypto';
import { runTransaction } from '../../../prisma/transaction-retry';
import { unitPrice as priceOfUnit } from '../../master-data/unit/unit-pricing.util';
import {
  applySaleToDailySummary,
  ensureDailySummaryRows,
  utcDay,
} from './sales-daily-summary';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import {
  CashDrawerSessionStatus,
  CustomerLedgerEntryType,
  CustomerType,
  SalePaymentMethod,
  SaleStatus,
  StockMovementType,
  NotificationType,
  NotificationRelatedEntityType,
  WarrantyType,
} from 'src/generated/phase-1-prisma/enums';
import { PrismaService } from '../../../prisma/prisma.service';
import { LocationAccessService } from '../../../common/services/location-access.service';
import type { CompanyContext } from '../../../common/types/company-context.type';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.type';
import { InventoryService } from '../../master-data/inventory/inventory.service';
import { UnitConversionService } from '../../master-data/unit/unit-conversion.service';
import { NotificationService } from '../../notification/notification.service';
import {
  CreateSaleDto,
  CreateSaleReturnDto,
  ListSalesQueryDto,
  VoidSaleDto,
} from './dto/sale.dto';

/** Sale history stops counting here (see list()). */
const SALE_LIST_COUNT_CAP = 10_000;

const SALE_SELECT = {
  id: true,
  locationId: true,
  customerId: true,
  // Name comes with the sale so lists never need the whole customer list.
  customer: { select: { id: true, name: true, phone: true } },
  processedByUserId: true,
  saleNumber: true,
  status: true,
  idempotencyKey: true,
  saleDate: true,
  subtotal: true,
  itemDiscountTotal: true,
  saleDiscountAmount: true,
  taxAmount: true,
  totalAmount: true,
  voidedAt: true,
  voidReason: true,
  note: true,
  createdAt: true,
  items: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      productId: true,
      variantId: true,
      unitId: true,
      conversionFactor: true,
      productName: true,
      quantity: true,
      unitPrice: true,
      unitCost: true,
      discountAmount: true,
      subtotal: true,
      serialNote: true,
      warrantyType: true,
      warrantyMonths: true,
      warrantyExpiresAt: true,
    },
  },
  payments: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, method: true, amount: true },
  },
} satisfies Prisma.SaleSelect;

function roundToNearestUnit(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(0);
}

/**
 * Snapshot of the warranty/guarantee that applies to one sale line: the
 * line's own override wins, otherwise the Product's default. Months <= 0
 * (or none) means no warranty — all three columns stay null. The expiry is
 * computed once here from the sale time and stored, never recomputed, so a
 * later Product edit cannot change a past sale's cover.
 */
export function resolveLineWarranty(
  item: { warrantyMonths?: number; warrantyType?: WarrantyType },
  product: {
    warrantyMonths: number | null;
    warrantyType: WarrantyType | null;
  },
  soldAt: Date,
): {
  warrantyMonths: number | null;
  warrantyType: WarrantyType | null;
  warrantyExpiresAt: Date | null;
} {
  const months =
    item.warrantyMonths !== undefined
      ? item.warrantyMonths
      : product.warrantyMonths;
  if (!months || months <= 0) {
    return {
      warrantyMonths: null,
      warrantyType: null,
      warrantyExpiresAt: null,
    };
  }
  const expiresAt = new Date(soldAt);
  expiresAt.setMonth(expiresAt.getMonth() + months);
  return {
    warrantyMonths: months,
    warrantyType:
      item.warrantyType ?? product.warrantyType ?? WarrantyType.WARRANTY,
    warrantyExpiresAt: expiresAt,
  };
}

@Injectable()
export class SaleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly unitConversionService: UnitConversionService,
    private readonly locationAccessService: LocationAccessService,
    private readonly notificationService: NotificationService,
  ) {}

  async list(context: CompanyContext, query: ListSalesQueryDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const where: Prisma.SaleWhereInput = {
      tenantId: context.tenantId,
      companyId: context.companyId,
      ...(query.locationId ? { locationId: query.locationId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [sales, counted] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        select: SALE_SELECT,
        // sales_company_date_idx / sales_location_saledate_idx serve this
        // order directly; id breaks ties so pages never overlap.
        orderBy: [{ saleDate: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      // An exact COUNT(*) reads every matching row (4.9 s on 10 lakh sales),
      // so counting stops at SALE_LIST_COUNT_CAP: nobody pages past it, and
      // the UI shows "10,000+" instead.
      this.prisma.$queryRaw<{ n: number | bigint }[]>`
        SELECT COUNT(*) AS n FROM (
          SELECT 1 FROM sales
          WHERE "tenantId" = ${context.tenantId}
            AND "companyId" = ${context.companyId}
            ${query.locationId ? Prisma.sql`AND "locationId" = ${query.locationId}` : Prisma.empty}
            ${query.status ? Prisma.sql`AND status = ${query.status}` : Prisma.empty}
          LIMIT ${SALE_LIST_COUNT_CAP + 1}
        ) capped
      `,
    ]);
    const found = Number(counted[0]?.n ?? 0);
    const totalIsCapped = found > SALE_LIST_COUNT_CAP;
    const total = Math.min(found, SALE_LIST_COUNT_CAP);

    return {
      success: true,
      data: sales,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        totalIsCapped,
      },
    };
  }

  async findOne(context: CompanyContext, id: string) {
    const sale = await this.requireSale(context, id);
    return { success: true, data: sale };
  }

  /**
   * The one atomic checkout action — no DRAFT state, unlike PurchaseOrder.
   * Server computes subtotal/discount/tax/total itself (never trusts a
   * client-submitted total); decreaseStock() is called per line with
   * `allowNegative` read from CompanySettings — this, not a hardcoded
   * false, is the one place that setting is actually meant to apply.
   */
  async create(
    context: CompanyContext,
    dto: CreateSaleDto,
    actor: AuthenticatedUser,
  ) {
    await this.locationAccessService.assertHasLocationAccess(
      context,
      dto.locationId,
    );

    const settings = await this.prisma.companySettings.findUniqueOrThrow({
      where: { companyId: context.companyId },
      select: {
        allowNegativeStock: true,
        enableTax: true,
        defaultTaxRate: true,
        maxCustomerDueLimit: true,
      },
    });

    const productIds = [...new Set(dto.items.map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: {
        id: true,
        name: true,
        salePrice: true,
        wholesalePrice: true,
        costPrice: true,
        hasVariants: true,
        baseUnitId: true,
        warrantyType: true,
        warrantyMonths: true,
      },
    });
    const productsById = new Map(products.map((p) => [p.id, p]));
    // Resolved once here (fail-fast, before any DB write) and reused
    // below when building lineItems — Decimal(1) for every pre-existing,
    // non-conversion line (unitId omitted), so this is a no-op for every
    // sale that doesn't use it.
    const unitInfos: Awaited<
      ReturnType<UnitConversionService['resolveProductUnit']>
    >[] = [];
    for (const item of dto.items) {
      const product = productsById.get(item.productId);
      if (!product) {
        throw new BadRequestException(
          `productId ${item.productId} does not belong to this company`,
        );
      }
      if (product.hasVariants && !item.variantId) {
        throw new BadRequestException(
          `variantId is required for product ${item.productId} — it has variants`,
        );
      }
      if (!product.hasVariants && item.variantId) {
        throw new BadRequestException(
          `product ${item.productId} has no variants — omit variantId`,
        );
      }
      // The product's own unit (e.g. "Packet" = 100) wins over a
      // company-wide one; it may also carry its own prices.
      unitInfos.push(
        await this.unitConversionService.resolveProductUnit(
          context,
          product.baseUnitId,
          item.unitId,
          product.id,
        ),
      );
    }

    const variantIds = dto.items
      .map((item) => item.variantId)
      .filter((v): v is string => !!v);
    const variantsById = new Map<
      string,
      {
        id: string;
        productId: string;
        salePrice: Prisma.Decimal;
        costPrice: Prisma.Decimal;
      }
    >();
    if (variantIds.length > 0) {
      const variants = await this.prisma.productVariant.findMany({
        where: {
          id: { in: [...new Set(variantIds)] },
          tenantId: context.tenantId,
          companyId: context.companyId,
        },
        select: { id: true, productId: true, salePrice: true, costPrice: true },
      });
      for (const v of variants) variantsById.set(v.id, v);
      for (const item of dto.items) {
        if (!item.variantId) continue;
        const variant = variantsById.get(item.variantId);
        if (!variant || variant.productId !== item.productId) {
          throw new BadRequestException(
            `variantId ${item.variantId} does not belong to product ${item.productId} in this company`,
          );
        }
      }
    }

    const duePayments = dto.payments.filter(
      (p) => p.method === SalePaymentMethod.DUE,
    );
    if (duePayments.length > 0 && !dto.customerId) {
      throw new BadRequestException(
        'A customerId is required when any payment uses the DUE method',
      );
    }
    let customer: {
      id: string;
      name: string;
      dueBalance: Prisma.Decimal;
      customerType: CustomerType;
    } | null = null;
    if (dto.customerId) {
      const found = await this.prisma.customer.findFirst({
        where: {
          id: dto.customerId,
          tenantId: context.tenantId,
          companyId: context.companyId,
        },
        select: { id: true, name: true, dueBalance: true, customerType: true },
      });
      if (!found)
        throw new BadRequestException(
          'customerId does not belong to this company',
        );
      customer = found;
    }

    // --- server-computed money math: item discount -> sale discount -> tax -> round ---
    // `unitCost`/the default `unitPrice` are scaled to the LINE'S OWN
    // entered unit (factor 1 = unchanged from today) — quantity * unitPrice
    // must stay internally consistent for revenue/COGS math (a Carton's
    // price is the whole carton's price, not one piece's), exactly
    // mirroring how PurchaseOrderItem.unitCost stays in its own entered
    // unit rather than being pre-converted to the base unit.
    const lineItems = dto.items.map((item, index) => {
      const product = productsById.get(item.productId)!;
      const variant = item.variantId
        ? variantsById.get(item.variantId)
        : undefined;
      const unitInfo = unitInfos[index];
      const factor = unitInfo.factor;
      const baseSalePrice = variant ? variant.salePrice : product.salePrice;
      const baseCostPrice = variant ? variant.costPrice : product.costPrice;
      const enteredUnitCost = baseCostPrice.times(factor);
      // Same rule as the POS cart (unit-pricing.util.ts): the unit's own
      // retail/wholesale price, else the base price x factor.
      const defaultUnitPrice = priceOfUnit({
        baseSalePrice,
        baseWholesalePrice: product.wholesalePrice ?? null,
        factor,
        isBaseUnit: unitInfo.isBaseUnit,
        unitSalePrice: unitInfo.salePrice,
        unitWholesalePrice: unitInfo.wholesalePrice,
        isVariant: Boolean(variant),
        wholesale: customer?.customerType === CustomerType.WHOLESALE,
      });
      const unitPrice =
        item.unitPrice != null
          ? new Prisma.Decimal(item.unitPrice)
          : defaultUnitPrice;
      const discountAmount = new Prisma.Decimal(item.discountAmount ?? 0);
      const quantity = new Prisma.Decimal(item.quantity);
      const lineSubtotal = quantity.times(unitPrice).minus(discountAmount);
      return {
        item,
        product,
        variantId: item.variantId,
        factor,
        baseCostPrice,
        unitCost: enteredUnitCost,
        quantity,
        unitPrice,
        discountAmount,
        lineSubtotal,
      };
    });

    const subtotal = lineItems.reduce(
      (sum, l) => sum.plus(l.quantity.times(l.unitPrice)),
      new Prisma.Decimal(0),
    );
    const itemDiscountTotal = lineItems.reduce(
      (sum, l) => sum.plus(l.discountAmount),
      new Prisma.Decimal(0),
    );
    const afterItemDiscounts = subtotal.minus(itemDiscountTotal);
    const saleDiscountAmount = new Prisma.Decimal(dto.saleDiscountAmount ?? 0);
    const afterSaleDiscount = afterItemDiscounts.minus(saleDiscountAmount);
    const taxAmount = settings.enableTax
      ? afterSaleDiscount.times(settings.defaultTaxRate).dividedBy(100)
      : new Prisma.Decimal(0);
    const totalAmount = roundToNearestUnit(afterSaleDiscount.plus(taxAmount));
    // Same figure the reports used to compute by joining sale_items:
    // SUM(quantity * unitCost) over the stored (4-decimal) line values.
    const cogsAmount = lineItems.reduce(
      (sum, l) =>
        sum.plus(
          l.quantity.toDecimalPlaces(4).times(l.unitCost.toDecimalPlaces(4)),
        ),
      new Prisma.Decimal(0),
    );

    const paymentsTotal = dto.payments.reduce(
      (sum, p) => sum.plus(p.amount),
      new Prisma.Decimal(0),
    );
    if (paymentsTotal.minus(totalAmount).abs().greaterThan(0.01)) {
      throw new BadRequestException(
        `Sum of payments (${paymentsTotal.toString()}) must equal the computed total (${totalAmount.toString()})`,
      );
    }

    const dueAmountThisSale = duePayments.reduce(
      (sum, p) => sum.plus(p.amount),
      new Prisma.Decimal(0),
    );
    const warnings: string[] = [];
    if (
      customer &&
      settings.maxCustomerDueLimit != null &&
      dueAmountThisSale.greaterThan(0)
    ) {
      const projectedDue = customer.dueBalance.plus(dueAmountThisSale);
      if (projectedDue.greaterThan(settings.maxCustomerDueLimit)) {
        warnings.push('DUE_LIMIT_EXCEEDED');
      }
    }

    // One timestamp for the whole sale, used as the warranty start for
    // every line so all lines of one receipt share the same start date.
    const soldAt = new Date();

    await this.ensureSaleSequence(context);
    await ensureDailySummaryRows(
      this.prisma,
      {
        tenantId: context.tenantId,
        companyId: context.companyId,
        locationId: dto.locationId,
      },
      utcDay(soldAt),
    );

    let sale;
    try {
      sale = await runTransaction(this.prisma, async (tx) => {
        // The real number is reserved at the very END of this transaction
        // (see below), so the company-wide sequence row is locked for a few
        // milliseconds instead of for the whole sale. Reserving it first
        // made every sale of every branch wait in one queue, and under load
        // transactions ran past their timeout. Until then the row carries a
        // unique placeholder (exactly 40 chars, the column width).
        const placeholderNumber = `PENDING-${randomUUID().replace(/-/g, '')}`;

        // Attribute this sale to the cashier's currently OPEN cash-drawer
        // session at this exact Location, if one exists — stamped once
        // here rather than reconstructed later from a timestamp window
        // (see Phase 5 plan). Cash-drawer tracking is purely observational:
        // no open session never blocks a sale, it's just left untracked.
        const openSession = await tx.cashDrawerSession.findFirst({
          where: {
            tenantId: context.tenantId,
            companyId: context.companyId,
            locationId: dto.locationId,
            cashierId: actor.userId,
            status: CashDrawerSessionStatus.OPEN,
          },
          select: { id: true },
        });

        const created = await tx.sale.create({
          data: {
            tenantId: context.tenantId,
            companyId: context.companyId,
            locationId: dto.locationId,
            customerId: dto.customerId,
            processedByUserId: actor.userId,
            cashDrawerSessionId: openSession?.id ?? null,
            saleNumber: placeholderNumber,
            subtotal,
            itemDiscountTotal,
            saleDiscountAmount,
            taxAmount,
            totalAmount,
            cogsAmount,
            note: dto.note?.trim(),
            items: {
              create: lineItems.map((l, position) => ({
                position,
                productId: l.product.id,
                variantId: l.variantId,
                unitId: l.item.unitId,
                conversionFactor: l.factor,
                productName: l.product.name,
                quantity: l.quantity,
                unitPrice: l.unitPrice,
                unitCost: l.unitCost,
                discountAmount: l.discountAmount,
                subtotal: l.lineSubtotal,
                serialNote: l.item.serialNote?.trim() || undefined,
                ...resolveLineWarranty(l.item, l.product, soldAt),
              })),
            },
            payments: {
              create: dto.payments.map((p, position) => ({
                position,
                method: p.method,
                amount: p.amount,
              })),
            },
          },
          select: SALE_SELECT,
        });

        for (const l of lineItems) {
          // Conversion boundary — Inventory always operates in the
          // Product's base unit, regardless of which unit this line was
          // actually sold in. `baseCostPrice` (not `l.unitCost`, which is
          // scaled to the line's own entered unit) is the correct
          // per-base-unit cost for StockMovement.
          await this.inventoryService.decreaseStock(tx, {
            tenantId: context.tenantId,
            companyId: context.companyId,
            productId: l.product.id,
            variantId: l.variantId,
            locationId: dto.locationId,
            quantity: l.quantity.times(l.factor),
            movementType: StockMovementType.SALE,
            referenceId: created.id,
            actorUserId: actor.userId,
            unitCost: l.baseCostPrice,
            allowNegative: settings.allowNegativeStock,
          });
        }

        if (dueAmountThisSale.greaterThan(0) && customer) {
          await tx.customerDueLedger.create({
            data: {
              tenantId: context.tenantId,
              companyId: context.companyId,
              customerId: customer.id,
              entryType: CustomerLedgerEntryType.DUE,
              amount: dueAmountThisSale,
              referenceId: created.id,
              actorUserId: actor.userId,
            },
          });
          await tx.customer.update({
            where: { id: customer.id },
            data: { dueBalance: { increment: dueAmountThisSale } },
          });

          // Edge-triggered, not the `warnings` field above (that fires on
          // every over-limit sale, by design, for immediate checkout
          // feedback) — this only fires the *first* time the customer
          // crosses into over-limit, never again while they stay over it,
          // per the plan's Q5 duplicate-prevention design. Resets only
          // once a payment brings them back under the limit.
          if (settings.maxCustomerDueLimit != null) {
            const beforeDue = customer.dueBalance;
            const afterDue = beforeDue.plus(dueAmountThisSale);
            const limit = settings.maxCustomerDueLimit;
            if (
              beforeDue.lessThanOrEqualTo(limit) &&
              afterDue.greaterThan(limit)
            ) {
              await this.notificationService.create(tx, context, {
                type: NotificationType.CUSTOMER_DUE_OVERDUE,
                relatedEntityType: NotificationRelatedEntityType.CUSTOMER,
                relatedEntityId: customer.id,
                metadata: {
                  customerName: customer.name,
                  dueBalance: afterDue.toString(),
                  limit: limit.toString(),
                },
              });
            }
          }
        }

        const saleNumber = await this.reserveSaleNumber(tx, context);
        await tx.sale.update({
          where: { id: created.id },
          data: { saleNumber },
        });
        const numbered = { ...created, saleNumber };
        // Kept at the end with the sale number: the day's summary row is
        // shared by every sale of the branch, so it is locked only briefly.
        await applySaleToDailySummary(tx, created.id, 1);

        await this.createAudit(
          tx,
          context,
          actor.userId,
          'SALE_CREATED',
          created.id,
          null,
          numbered,
        );
        return numbered;
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        throw new BadRequestException(
          'INSUFFICIENT_STOCK: not enough stock for one or more items in this sale',
        );
      }
      throw error;
    }

    return { success: true, data: sale, warnings };
  }

  /**
   * Owner/Manager-only (SALE_VOID, kept separate from SALE_CREATE at the
   * permission layer). Restores every line's stock via SALE_VOID_IN (a
   * distinct movement type from SALE_RETURN_IN — see Phase 4 plan for
   * why) and reverses any DUE portion's Customer.dueBalance. Does not
   * model an explicit cash-refund transaction — that belongs to the
   * Cash Drawer phase.
   */
  async void(
    context: CompanyContext,
    id: string,
    dto: VoidSaleDto,
    actor: AuthenticatedUser,
  ) {
    const before = await this.requireSale(context, id);
    if (before.status !== SaleStatus.COMPLETED) {
      throw new BadRequestException(
        `Sale cannot be voided from ${before.status} state`,
      );
    }

    const dueAmount = before.payments
      .filter((p) => p.method === SalePaymentMethod.DUE)
      .reduce((sum, p) => sum.plus(p.amount), new Prisma.Decimal(0));

    // Same conversion boundary as create() — `item.quantity`/`item.unitCost`
    // are stored in each line's own entered unit, so restoring stock
    // needs that line's factor recomputed from its own `unitId`, never
    // assumed to already be in the Product's base unit.
    const productIds = [...new Set(before.items.map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true, baseUnitId: true },
    });
    const productsById = new Map(products.map((p) => [p.id, p]));

    const sale = await runTransaction(this.prisma, async (tx) => {
      // Claim the sale first, conditionally: two people voiding the same sale
      // at once used to both pass the status check above and both put the
      // stock back. Only one UPDATE can move it from COMPLETED to VOIDED.
      const claimed = await tx.sale.updateMany({
        where: {
          id,
          tenantId: context.tenantId,
          companyId: context.companyId,
          status: SaleStatus.COMPLETED,
        },
        data: {
          status: SaleStatus.VOIDED,
          voidedAt: new Date(),
          voidReason: dto.reason.trim(),
          voidedByUserId: actor.userId,
        },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Sale was already voided');
      }
      await applySaleToDailySummary(tx, id, -1);

      for (const item of before.items) {
        const product = productsById.get(item.productId)!;
        // The rate frozen on the line (never today's rate, which may have changed).
        const factor =
          item.conversionFactor ??
          (await this.unitConversionService.resolveFactor(
            context,
            product.baseUnitId,
            item.unitId,
            item.productId,
          ));
        await this.inventoryService.increaseStock(tx, {
          tenantId: context.tenantId,
          companyId: context.companyId,
          productId: item.productId,
          variantId: item.variantId ?? undefined,
          locationId: before.locationId,
          quantity: item.quantity.times(factor),
          movementType: StockMovementType.SALE_VOID_IN,
          referenceId: before.id,
          actorUserId: actor.userId,
          unitCost: item.unitCost.dividedBy(factor),
        });
      }

      await this.reverseDueLedgerIfAny(
        tx,
        context,
        before,
        dueAmount,
        actor.userId,
        'Sale voided — due reversed',
      );

      const updated = await tx.sale.findUniqueOrThrow({
        where: { id },
        select: SALE_SELECT,
      });

      await this.createAudit(
        tx,
        context,
        actor.userId,
        'SALE_VOIDED',
        updated.id,
        before,
        updated,
      );
      return updated;
    });

    return { success: true, data: sale };
  }

  /**
   * Mirrors PurchaseOrderService.createReturn(): restores stock
   * (SALE_RETURN_IN), and only touches Customer.dueBalance when a
   * customer is attached (same simplification already accepted for
   * Purchase Returns on cash purchases — a walk-in cash sale's return
   * doesn't touch any ledger).
   */
  async createReturn(
    context: CompanyContext,
    id: string,
    dto: CreateSaleReturnDto,
    actor: AuthenticatedUser,
  ) {
    const sale = await this.requireSale(context, id);
    if (sale.status !== SaleStatus.COMPLETED) {
      throw new BadRequestException(
        `Cannot return items for a sale in ${sale.status} state`,
      );
    }

    // Which ORIGINAL sale line each returned line refers to. A sale can hold
    // the same product on several lines — another variant (Red/S, Blue/S)
    // or another unit (2 Packets + 15 Pieces of the same screw) — so a
    // return line names its sale line with `saleItemId`. Without it, the
    // product (+variant) must match exactly one line; when it matches more
    // the request is ambiguous and refused, rather than guessing a line
    // (which would return a packet as if it were a piece).
    const resolvedLines = dto.items.map((line) => {
      if (line.saleItemId) {
        const item = sale.items.find((i) => i.id === line.saleItemId);
        if (
          !item ||
          item.productId !== line.productId ||
          (item.variantId ?? null) !== (line.variantId ?? null)
        ) {
          throw new BadRequestException(
            `saleItemId ${line.saleItemId} is not a line of product ${line.productId} in this sale`,
          );
        }
        return item;
      }
      const matches = sale.items.filter(
        (i) =>
          i.productId === line.productId &&
          (i.variantId ?? null) === (line.variantId ?? null),
      );
      if (matches.length === 0) {
        throw new BadRequestException(
          line.variantId
            ? `variantId ${line.variantId} of product ${line.productId} was not part of this sale`
            : `productId ${line.productId} was not part of this sale`,
        );
      }
      if (matches.length > 1) {
        throw new BadRequestException(
          `product ${line.productId} was sold on ${matches.length} lines (e.g. in different units) — send saleItemId to say which line is returned`,
        );
      }
      return matches[0];
    });

    // Same conversion boundary as void() — a return quantity is entered
    // in the ORIGINAL sale line's own unit (never re-specified by the
    // caller), so its factor is recomputed from that line's `unitId`.
    const productIds = [...new Set(sale.items.map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true, baseUnitId: true },
    });
    const productsById = new Map(products.map((p) => [p.id, p]));

    const refundAmount = new Prisma.Decimal(dto.refundAmount ?? 0);

    // Factor of every ORIGINAL sale line, so sold/returned quantities can be
    // compared in the Product's base unit (2 "Dozen" sold = 24 base units).
    const factorBySaleItemId = new Map<string, Prisma.Decimal>();
    for (const item of sale.items) {
      factorBySaleItemId.set(
        item.id,
        item.conversionFactor ??
          (await this.unitConversionService.resolveFactor(
            context,
            productsById.get(item.productId)!.baseUnitId,
            item.unitId,
            item.productId,
          )),
      );
    }

    const result = await runTransaction(this.prisma, async (tx) => {
      // Serialize concurrent returns of the SAME sale: without this two
      // requests could both read "nothing returned yet" and both pass the
      // limits below. The lock is released when this transaction ends.
      await tx.$queryRaw`SELECT id FROM sales WHERE id = ${id} FOR UPDATE`;

      await this.assertReturnWithinSale(
        tx,
        context,
        sale,
        dto,
        refundAmount,
        resolvedLines,
        factorBySaleItemId,
      );

      const saleReturn = await tx.saleReturn.create({
        data: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          saleId: id,
          reason: dto.reason.trim(),
          refundAmount,
          actorUserId: actor.userId,
        },
      });

      for (const [lineIndex, line] of dto.items.entries()) {
        const saleItem = resolvedLines[lineIndex];
        const product = productsById.get(line.productId)!;
        const factor =
          saleItem.conversionFactor ??
          (await this.unitConversionService.resolveFactor(
            context,
            product.baseUnitId,
            saleItem.unitId,
            line.productId,
          ));
        await this.inventoryService.increaseStock(tx, {
          tenantId: context.tenantId,
          companyId: context.companyId,
          productId: line.productId,
          variantId: line.variantId,
          locationId: sale.locationId,
          quantity: new Prisma.Decimal(line.quantity).times(factor),
          movementType: StockMovementType.SALE_RETURN_IN,
          referenceId: saleReturn.id,
          actorUserId: actor.userId,
          unitCost: saleItem.unitCost.dividedBy(factor),
        });
      }

      if (refundAmount.greaterThan(0) && sale.customerId) {
        // The refund settles what the customer still owes; it can never
        // push the balance below zero. Any part of the refund beyond the
        // outstanding due is handed back as cash and not tracked on the
        // customer's account. Row is locked so a concurrent sale/payment
        // can't change the balance between this read and the update.
        await tx.$queryRaw`SELECT id FROM customers WHERE id = ${sale.customerId} FOR UPDATE`;
        const customer = await tx.customer.findUniqueOrThrow({
          where: { id: sale.customerId },
          select: { dueBalance: true },
        });
        const appliedToDue = Prisma.Decimal.min(
          refundAmount,
          customer.dueBalance,
        );
        if (appliedToDue.greaterThan(0)) {
          await tx.customerDueLedger.create({
            data: {
              tenantId: context.tenantId,
              companyId: context.companyId,
              customerId: sale.customerId,
              entryType: CustomerLedgerEntryType.PAYMENT,
              amount: appliedToDue,
              referenceId: saleReturn.id,
              note: 'Sale return refund',
              actorUserId: actor.userId,
            },
          });
          await tx.customer.update({
            where: { id: sale.customerId },
            data: { dueBalance: { decrement: appliedToDue } },
          });
        }
      }

      await this.createAudit(
        tx,
        context,
        actor.userId,
        'SALE_RETURN_CREATED',
        saleReturn.id,
        null,
        saleReturn,
      );
      return saleReturn;
    });

    return { success: true, data: result };
  }

  /**
   * A return may never take back more than the sale actually contained, or
   * refund more than the returned items were worth. Runs inside the
   * transaction, after the sale row is locked.
   *
   * - Quantity: (already returned, rebuilt from this sale's SALE_RETURN_IN
   *   stock movements) + (this request) must not exceed what was sold, per
   *   product/variant, compared in the Product's base unit.
   * - Refund value: at most the net value of the returned lines (after the
   *   line discount) scaled by what the customer really paid for the sale
   *   (sale discount and tax share), rounded UP to a whole taka because sale
   *   totals themselves are rounded to a whole taka.
   * - Cumulative refunds across all returns never exceed the sale total.
   */
  private async assertReturnWithinSale(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
    sale: {
      id: string;
      subtotal: Prisma.Decimal;
      itemDiscountTotal: Prisma.Decimal;
      totalAmount: Prisma.Decimal;
      items: {
        id: string;
        productId: string;
        variantId: string | null;
        quantity: Prisma.Decimal;
        subtotal: Prisma.Decimal;
      }[];
    },
    dto: CreateSaleReturnDto,
    refundAmount: Prisma.Decimal,
    /** The original sale line of each dto.items entry (same order). */
    resolvedLines: {
      id: string;
      quantity: Prisma.Decimal;
      subtotal: Prisma.Decimal;
    }[],
    factorBySaleItemId: Map<string, Prisma.Decimal>,
  ) {
    const zero = new Prisma.Decimal(0);
    const keyOf = (productId: string, variantId?: string | null) =>
      `${productId}:${variantId ?? ''}`;
    const add = (
      map: Map<string, Prisma.Decimal>,
      key: string,
      value: Prisma.Decimal,
    ) => map.set(key, (map.get(key) ?? zero).plus(value));

    const soldBase = new Map<string, Prisma.Decimal>();
    for (const item of sale.items) {
      add(
        soldBase,
        keyOf(item.productId, item.variantId),
        item.quantity.times(factorBySaleItemId.get(item.id)!),
      );
    }

    const priorReturns = await tx.saleReturn.findMany({
      where: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        saleId: sale.id,
      },
      select: { id: true, refundAmount: true },
    });
    const returnedBase = new Map<string, Prisma.Decimal>();
    const priorRefunds = priorReturns.reduce(
      (sum, r) => sum.plus(r.refundAmount),
      zero,
    );
    if (priorReturns.length > 0) {
      const movements = await tx.stockMovement.findMany({
        where: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          movementType: StockMovementType.SALE_RETURN_IN,
          referenceId: { in: priorReturns.map((r) => r.id) },
        },
        select: { productId: true, variantId: true, changeQty: true },
      });
      for (const m of movements) {
        add(returnedBase, keyOf(m.productId, m.variantId), m.changeQty);
      }
    }

    const requestedBase = new Map<string, Prisma.Decimal>();
    let returnedValue = zero;
    for (const [lineIndex, line] of dto.items.entries()) {
      const key = keyOf(line.productId, line.variantId);
      const saleItem = resolvedLines[lineIndex];
      const qty = new Prisma.Decimal(line.quantity);
      add(requestedBase, key, qty.times(factorBySaleItemId.get(saleItem.id)!));
      returnedValue = returnedValue.plus(
        qty.times(saleItem.subtotal.dividedBy(saleItem.quantity)),
      );
    }

    for (const [key, requested] of requestedBase) {
      const sold = soldBase.get(key) ?? zero;
      const already = returnedBase.get(key) ?? zero;
      if (requested.plus(already).greaterThan(sold)) {
        throw new BadRequestException(
          `RETURN_EXCEEDS_SOLD: product ${key.split(':')[0]} — sold ${sold.toString()}, already returned ${already.toString()}, requested ${requested.toString()} (base units)`,
        );
      }
    }

    const afterItemDiscounts = sale.subtotal.minus(sale.itemDiscountTotal);
    const paidRatio = afterItemDiscounts.greaterThan(0)
      ? sale.totalAmount.dividedBy(afterItemDiscounts)
      : zero;
    const maxRefund = returnedValue
      .times(paidRatio)
      .toDecimalPlaces(0, Prisma.Decimal.ROUND_UP);
    if (refundAmount.greaterThan(maxRefund)) {
      throw new BadRequestException(
        `REFUND_EXCEEDS_VALUE: refund ${refundAmount.toString()} is more than the value of the items being returned (${maxRefund.toString()})`,
      );
    }
    if (priorRefunds.plus(refundAmount).greaterThan(sale.totalAmount)) {
      throw new BadRequestException(
        `REFUND_EXCEEDS_SALE_TOTAL: total refunds (${priorRefunds.plus(refundAmount).toString()}) would exceed the sale total (${sale.totalAmount.toString()})`,
      );
    }
  }

  async listReturns(context: CompanyContext, saleId?: string) {
    const returns = await this.prisma.saleReturn.findMany({
      where: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        ...(saleId ? { saleId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return { success: true, count: returns.length, data: returns };
  }

  private async requireSale(context: CompanyContext, id: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id, tenantId: context.tenantId, companyId: context.companyId },
      select: SALE_SELECT,
    });
    if (!sale) throw new NotFoundException('Sale was not found');
    return sale;
  }

  /**
   * Used by void() — "this sale is no
   * longer happening" outcomes that must reverse any DUE portion the same
   * way, differing only in whether Inventory also needs restoring (void()
   * does its own stock-restore loop first; a NEEDS_REVIEW sale never had
   * its stock decremented, so there was nothing to restore).
   */
  private async reverseDueLedgerIfAny(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
    sale: { id: string; customerId: string | null },
    dueAmount: Prisma.Decimal,
    actorUserId: string,
    note: string,
  ) {
    if (!dueAmount.greaterThan(0) || !sale.customerId) return;

    await tx.customerDueLedger.create({
      data: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        customerId: sale.customerId,
        entryType: CustomerLedgerEntryType.PAYMENT,
        amount: dueAmount,
        referenceId: sale.id,
        note,
        actorUserId,
      },
    });
    await tx.customer.update({
      where: { id: sale.customerId },
      data: { dueBalance: { decrement: dueAmount } },
    });
  }

  /**
   * Creates this year's sequence row (lastNumber 0) if it is missing, on its
   * own autocommitted statement BEFORE the sale transaction starts. Doing it
   * inside the transaction either deadlocks (concurrent upserts on a new key)
   * or starves the pool (a second connection while one is held).
   */
  private async ensureSaleSequence(context: CompanyContext): Promise<void> {
    // Runs for every sale (one cheap statement). It holds no other lock, so it
    // can wait behind an in-flight sale but can never be part of a deadlock.
    const yearKey = String(new Date().getFullYear());
    await this.prisma.$executeRaw`
      INSERT IGNORE INTO sale_sequences ("tenantId", "companyId", "yearKey", "lastNumber")
      VALUES (${context.tenantId}, ${context.companyId}, ${yearKey}, 0)
    `;
  }

  /** Company-scoped sequence, mirrors PurchaseOrderService.reserveOrderNumber() exactly. */
  private async reserveSaleNumber(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
  ): Promise<string> {
    const yearKey = String(new Date().getFullYear());

    // MySQL has no RETURNING: bump the counter (the UPDATE row-locks it
    // until this transaction ends), then read the value back in the same
    // transaction. An upsert is NOT used here: concurrent
    // INSERT ... ON DUPLICATE KEY UPDATE on a key that does not exist yet
    // deadlocks in InnoDB (gap locks), which failed every concurrent first
    // sale of a year. The row is created up front by ensureSaleSequence(),
    // outside the transaction.
    const bump = () => tx.$executeRaw`
      UPDATE sale_sequences SET "lastNumber" = "lastNumber" + 1
      WHERE "tenantId" = ${context.tenantId}
        AND "companyId" = ${context.companyId}
        AND "yearKey" = ${yearKey}
    `;
    if ((await bump()) === 0) {
      // Only reached if the row vanished after ensureSaleSequence() ran.
      await tx.$executeRaw`
        INSERT IGNORE INTO sale_sequences ("tenantId", "companyId", "yearKey", "lastNumber")
        VALUES (${context.tenantId}, ${context.companyId}, ${yearKey}, 0)
      `;
      await bump();
    }
    const rows = await tx.$queryRaw<{ lastNumber: number }[]>`
      SELECT "lastNumber" FROM sale_sequences
      WHERE "tenantId" = ${context.tenantId}
        AND "companyId" = ${context.companyId}
        AND "yearKey" = ${yearKey}
    `;

    const lastNumber = rows[0]?.lastNumber;
    if (typeof lastNumber !== 'number') {
      throw new BadRequestException('Failed to reserve sale number');
    }

    return `INV-${yearKey}-${String(lastNumber).padStart(6, '0')}`;
  }

  private createAudit(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
    actorUserId: string,
    action: string,
    entityId: string,
    beforeData: unknown,
    afterData: unknown,
  ) {
    return tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        actorUserId,
        actorType: 'COMPANY_MEMBER',
        action,
        entityType: 'Sale',
        entityId,
        ...(beforeData === null ? {} : { beforeData: beforeData }),
        ...(afterData === null ? {} : { afterData: afterData }),
      },
    });
  }
}
