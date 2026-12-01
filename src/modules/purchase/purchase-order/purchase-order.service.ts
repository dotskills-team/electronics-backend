import { runTransaction } from '../../../prisma/transaction-retry';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import {
  PurchaseOrderStatus,
  StockMovementType,
  SupplierLedgerEntryType,
  NotificationType,
  NotificationRelatedEntityType,
} from 'src/generated/phase-1-prisma/enums';
import { PrismaService } from '../../../prisma/prisma.service';
import type { CompanyContext } from '../../../common/types/company-context.type';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.type';
import { InventoryService } from '../../master-data/inventory/inventory.service';
import { ProductCostingService } from '../../master-data/product/product-costing.service';
import { UnitConversionService } from '../../master-data/unit/unit-conversion.service';
import { LocationAccessService } from '../../../common/services/location-access.service';
import { NotificationService } from '../../notification/notification.service';
import {
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
  ReceiveGoodsDto,
  ReturnGoodsDto,
  UpdatePurchaseOrderDto,
} from './dto/purchase-order.dto';

const PO_SELECT = {
  id: true,
  supplierId: true,
  locationId: true,
  orderNumber: true,
  status: true,
  orderDate: true,
  totalAmount: true,
  note: true,
  createdAt: true,
  updatedAt: true,
  items: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      productId: true,
      variantId: true,
      unitId: true,
      conversionFactor: true,
      orderedQty: true,
      receivedQty: true,
      unitCost: true,
    },
  },
} satisfies Prisma.PurchaseOrderSelect;

@Injectable()
export class PurchaseOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly costingService: ProductCostingService,
    private readonly unitConversionService: UnitConversionService,
    private readonly locationAccessService: LocationAccessService,
    private readonly notificationService: NotificationService,
  ) {}

  async list(context: CompanyContext, query: ListPurchaseOrdersQueryDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const where: Prisma.PurchaseOrderWhereInput = {
      tenantId: context.tenantId,
      companyId: context.companyId,
    };

    const [orders, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        select: PO_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return {
      success: true,
      data: orders,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(context: CompanyContext, id: string) {
    const order = await this.requireOrder(context, id);
    return { success: true, data: order };
  }

  async create(
    context: CompanyContext,
    dto: CreatePurchaseOrderDto,
    actor: AuthenticatedUser,
  ) {
    await this.locationAccessService.assertHasLocationAccess(
      context,
      dto.locationId,
    );
    const factors = await this.requireVariantConsistency(context, dto.items);

    const totalAmount = dto.items.reduce(
      (sum, item) =>
        sum.plus(new Prisma.Decimal(item.orderedQty).times(item.unitCost)),
      new Prisma.Decimal(0),
    );

    await this.ensureOrderSequence(context);

    const order = await runTransaction(this.prisma, async (tx) => {
      const orderNumber = await this.reserveOrderNumber(tx, context);

      const created = await tx.purchaseOrder.create({
        data: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          supplierId: dto.supplierId,
          locationId: dto.locationId,
          orderNumber,
          orderDate: dto.orderDate ? new Date(dto.orderDate) : undefined,
          totalAmount,
          note: dto.note?.trim(),
          items: {
            create: dto.items.map((item, position) => ({
              position,
              productId: item.productId,
              variantId: item.variantId,
              unitId: item.unitId,
              conversionFactor: factors[position],
              orderedQty: item.orderedQty,
              unitCost: item.unitCost,
            })),
          },
        },
        select: PO_SELECT,
      });

      await this.createAudit(
        tx,
        context,
        actor.userId,
        'PURCHASE_ORDER_CREATED',
        created.id,
        null,
        created,
      );
      return created;
    });

    return { success: true, data: order };
  }

  async update(
    context: CompanyContext,
    id: string,
    dto: UpdatePurchaseOrderDto,
    actor: AuthenticatedUser,
  ) {
    const before = await this.requireOrder(context, id);
    if (before.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException(
        'Only a DRAFT purchase order can be edited — once any goods have been received it is immutable, correct it with a Purchase Return instead',
      );
    }

    const factors = dto.items
      ? await this.requireVariantConsistency(context, dto.items)
      : [];

    const totalAmount = dto.items
      ? dto.items.reduce(
          (sum, item) =>
            sum.plus(new Prisma.Decimal(item.orderedQty).times(item.unitCost)),
          new Prisma.Decimal(0),
        )
      : undefined;

    const order = await runTransaction(this.prisma, async (tx) => {
      if (dto.items) {
        await tx.purchaseOrderItem.deleteMany({
          where: { purchaseOrderId: id },
        });
      }

      const updated = await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.locationId !== undefined
            ? { locationId: dto.locationId }
            : {}),
          ...(dto.orderDate !== undefined
            ? { orderDate: new Date(dto.orderDate) }
            : {}),
          ...(dto.note !== undefined ? { note: dto.note.trim() || null } : {}),
          ...(totalAmount !== undefined ? { totalAmount } : {}),
          ...(dto.items
            ? {
                items: {
                  create: dto.items.map((item, position) => ({
                    position,
                    productId: item.productId,
                    variantId: item.variantId,
                    unitId: item.unitId,
                    conversionFactor: factors[position],
                    orderedQty: item.orderedQty,
                    unitCost: item.unitCost,
                  })),
                },
              }
            : {}),
        },
        select: PO_SELECT,
      });

      await this.createAudit(
        tx,
        context,
        actor.userId,
        'PURCHASE_ORDER_UPDATED',
        updated.id,
        before,
        updated,
      );
      return updated;
    });

    return { success: true, data: order };
  }

  async cancel(context: CompanyContext, id: string, actor: AuthenticatedUser) {
    const before = await this.requireOrder(context, id);
    if (before.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException(
        'Only a DRAFT purchase order can be cancelled — once any goods have been received it cannot be undone',
      );
    }

    const order = await runTransaction(this.prisma, async (tx) => {
      const updated = await tx.purchaseOrder.update({
        where: { id },
        data: { status: PurchaseOrderStatus.CANCELLED },
        select: PO_SELECT,
      });
      await this.createAudit(
        tx,
        context,
        actor.userId,
        'PURCHASE_ORDER_CANCELLED',
        updated.id,
        before,
        updated,
      );
      return updated;
    });

    return { success: true, data: order };
  }

  /**
   * The core receiving action — for each line, increases the destination
   * Location's Inventory, recomputes the Product's weighted-average cost,
   * and adds a SupplierPayableLedger PAYABLE entry, all in one transaction
   * so Inventory/StockMovement/Product.costPrice/PurchaseOrderItem.receivedQty/
   * Supplier.payableBalance never drift apart from each other.
   */
  async receive(
    context: CompanyContext,
    id: string,
    dto: ReceiveGoodsDto,
    actor: AuthenticatedUser,
  ) {
    const order = await this.requireOrder(context, id);
    await this.locationAccessService.assertHasLocationAccess(
      context,
      order.locationId,
    );
    if (order.status === PurchaseOrderStatus.CANCELLED) {
      throw new BadRequestException(
        'Cannot receive goods against a cancelled purchase order',
      );
    }

    const settings = await this.prisma.companySettings.findUniqueOrThrow({
      where: { companyId: context.companyId },
      select: { maxSupplierPayableLimit: true },
    });

    const itemsById = new Map(order.items.map((item) => [item.id, item]));
    for (const line of dto.items) {
      const orderItem = itemsById.get(line.purchaseOrderItemId);
      if (!orderItem) {
        throw new BadRequestException(
          `purchaseOrderItemId ${line.purchaseOrderItemId} does not belong to this purchase order`,
        );
      }
      const wouldBeReceived = orderItem.receivedQty.plus(line.receivedQty);
      if (wouldBeReceived.greaterThan(orderItem.orderedQty)) {
        throw new BadRequestException(
          `Cannot receive more than ordered for product ${orderItem.productId} (ordered ${orderItem.orderedQty.toString()}, already received ${orderItem.receivedQty.toString()})`,
        );
      }
    }

    const receiptTotal = dto.items.reduce((sum, line) => {
      const orderItem = itemsById.get(line.purchaseOrderItemId)!;
      return sum.plus(
        new Prisma.Decimal(line.receivedQty).times(orderItem.unitCost),
      );
    }, new Prisma.Decimal(0));

    // Base-unit products (baseUnitId) resolved once, up front — each
    // line's conversion factor is computed from its own product's base
    // unit vs. the PurchaseOrderItem's own `unitId` (set at create()
    // time, never re-derived from anything else).
    const productIds = [
      ...new Set(
        dto.items.map(
          (line) => itemsById.get(line.purchaseOrderItemId)!.productId,
        ),
      ),
    ];
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true, baseUnitId: true },
    });
    const productsById = new Map(products.map((p) => [p.id, p]));

    const result = await runTransaction(this.prisma, async (tx) => {
      // Lock order: take the supplier row FIRST. Creating a purchase order
      // locks supplier -> products (MySQL foreign-key checks); receiving
      // used to lock products (average cost) -> supplier (payable), and the
      // opposite order deadlocked under concurrent branches.
      await tx.supplier.update({
        where: { id: order.supplierId },
        data: { updatedAt: new Date() },
      });

      const receipt = await tx.goodsReceipt.create({
        data: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          purchaseOrderId: id,
          receivedDate: dto.receivedDate
            ? new Date(dto.receivedDate)
            : undefined,
          billImageUrl: dto.billImageUrl,
          actorUserId: actor.userId,
        },
      });

      for (const line of dto.items) {
        const orderItem = itemsById.get(line.purchaseOrderItemId)!;
        const product = productsById.get(orderItem.productId)!;

        // Conversion happens exactly here — the boundary between this
        // PurchaseOrderItem's own entered unit (orderItem.unitId, e.g.
        // "Carton") and the base unit Inventory/Costing always operate
        // in. `factor` is Decimal(1) for every pre-existing, non-
        // conversion line (unitId omitted), so this is a no-op change
        // for every order that doesn't use it.
        // The rate frozen when the line was ordered (never today's rate).
        const factor =
          orderItem.conversionFactor ??
          (await this.unitConversionService.resolveFactor(
            context,
            product.baseUnitId,
            orderItem.unitId,
            orderItem.productId,
          ));
        const baseQty = this.unitConversionService.toBaseQuantity(
          line.receivedQty,
          factor,
        );
        const baseUnitCost = this.unitConversionService.toBaseUnitCost(
          orderItem.unitCost,
          factor,
        );

        await this.costingService.applyPurchaseCost(
          tx,
          context,
          orderItem.productId,
          baseQty,
          baseUnitCost,
          orderItem.variantId ?? undefined,
        );

        await this.inventoryService.increaseStock(tx, {
          tenantId: context.tenantId,
          companyId: context.companyId,
          productId: orderItem.productId,
          variantId: orderItem.variantId ?? undefined,
          locationId: order.locationId,
          quantity: baseQty,
          movementType: StockMovementType.PURCHASE,
          referenceId: receipt.id,
          actorUserId: actor.userId,
          unitCost: baseUnitCost,
        });

        // receivedQty stays in the line's OWN entered unit (e.g. cartons
        // received against cartons ordered) — never the converted
        // base-unit figure, so the "cannot receive more than ordered"
        // check above keeps comparing like-for-like.
        await tx.purchaseOrderItem.update({
          where: { id: orderItem.id },
          data: { receivedQty: { increment: line.receivedQty } },
        });
      }

      if (receiptTotal.greaterThan(0)) {
        await tx.supplierPayableLedger.create({
          data: {
            tenantId: context.tenantId,
            companyId: context.companyId,
            supplierId: order.supplierId,
            entryType: SupplierLedgerEntryType.PAYABLE,
            amount: receiptTotal,
            referenceId: receipt.id,
            actorUserId: actor.userId,
          },
        });
        const supplier = await tx.supplier.findUnique({
          where: { id: order.supplierId },
          select: { name: true, payableBalance: true },
        });
        await tx.supplier.update({
          where: { id: order.supplierId },
          data: { payableBalance: { increment: receiptTotal } },
        });

        if (settings.maxSupplierPayableLimit != null && supplier) {
          const beforePayable = supplier.payableBalance;
          const afterPayable = beforePayable.plus(receiptTotal);
          const limit = settings.maxSupplierPayableLimit;
          if (
            beforePayable.lessThanOrEqualTo(limit) &&
            afterPayable.greaterThan(limit)
          ) {
            await this.notificationService.create(tx, context, {
              type: NotificationType.SUPPLIER_PAYABLE_OVERDUE,
              relatedEntityType: NotificationRelatedEntityType.SUPPLIER,
              relatedEntityId: order.supplierId,
              metadata: {
                supplierName: supplier.name,
                payableBalance: afterPayable.toString(),
                limit: limit.toString(),
              },
            });
          }
        }
      }

      const refreshedItems = await tx.purchaseOrderItem.findMany({
        where: { purchaseOrderId: id },
        select: { orderedQty: true, receivedQty: true },
      });
      const fullyReceived = refreshedItems.every((item) =>
        item.receivedQty.greaterThanOrEqualTo(item.orderedQty),
      );

      const updatedOrder = await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: fullyReceived
            ? PurchaseOrderStatus.FULLY_RECEIVED
            : PurchaseOrderStatus.PARTIALLY_RECEIVED,
        },
        select: PO_SELECT,
      });

      await this.createAudit(
        tx,
        context,
        actor.userId,
        'PURCHASE_ORDER_RECEIVED',
        receipt.id,
        null,
        { receiptId: receipt.id, purchaseOrderId: id, items: dto.items },
      );

      return { order: updatedOrder, receipt };
    });

    return { success: true, data: result };
  }

  /**
   * Returns goods to the supplier — decrements stock (never below zero;
   * a PurchaseReturn represents physically handing back goods you
   * currently hold, so it always requires the stock to actually be
   * there, same reasoning as StockTransfer). Does not re-run the
   * weighted-average calculation backward — matches standard accounting
   * practice of not "un-averaging" a cost after the fact.
   */
  async createReturn(
    context: CompanyContext,
    id: string,
    dto: ReturnGoodsDto,
    actor: AuthenticatedUser,
  ) {
    const order = await this.requireOrder(context, id);
    await this.locationAccessService.assertHasLocationAccess(
      context,
      order.locationId,
    );
    if (
      order.status === PurchaseOrderStatus.DRAFT ||
      order.status === PurchaseOrderStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Cannot return goods for a purchase order that has never been received',
      );
    }
    await this.requireVariantConsistency(context, dto.items);

    const refundAmount = new Prisma.Decimal(dto.refundAmount ?? 0);

    const result = await runTransaction(this.prisma, async (tx) => {
      const purchaseReturn = await tx.purchaseReturn.create({
        data: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          purchaseOrderId: id,
          reason: dto.reason.trim(),
          refundAmount,
          actorUserId: actor.userId,
        },
      });

      for (const line of dto.items) {
        try {
          await this.inventoryService.decreaseStock(tx, {
            tenantId: context.tenantId,
            companyId: context.companyId,
            productId: line.productId,
            variantId: line.variantId,
            locationId: order.locationId,
            quantity: line.quantity,
            movementType: StockMovementType.PURCHASE_RETURN_OUT,
            referenceId: purchaseReturn.id,
            actorUserId: actor.userId,
            allowNegative: false,
          });
        } catch (error) {
          if (error instanceof ConflictException) {
            throw new BadRequestException(
              `INSUFFICIENT_STOCK: not enough stock of product ${line.productId} at this location to return`,
            );
          }
          throw error;
        }
      }

      if (refundAmount.greaterThan(0)) {
        await tx.supplierPayableLedger.create({
          data: {
            tenantId: context.tenantId,
            companyId: context.companyId,
            supplierId: order.supplierId,
            entryType: SupplierLedgerEntryType.PAYMENT,
            amount: refundAmount,
            referenceId: purchaseReturn.id,
            note: 'Purchase return refund',
            actorUserId: actor.userId,
          },
        });
        await tx.supplier.update({
          where: { id: order.supplierId },
          data: { payableBalance: { decrement: refundAmount } },
        });
      }

      await this.createAudit(
        tx,
        context,
        actor.userId,
        'PURCHASE_RETURN_CREATED',
        purchaseReturn.id,
        null,
        purchaseReturn,
      );
      return purchaseReturn;
    });

    return { success: true, data: result };
  }

  async listReturns(context: CompanyContext, purchaseOrderId?: string) {
    const returns = await this.prisma.purchaseReturn.findMany({
      where: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        ...(purchaseOrderId ? { purchaseOrderId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return { success: true, count: returns.length, data: returns };
  }

  /**
   * A product with variants must be ordered/received/returned by variant,
   * never at the parent-product level (which variant would the stock even
   * land on?) — and a variant-less product must never carry a variantId
   * it has no variants to resolve. Also validates each line's `unitId`
   * (when given) resolves against that same product's own base unit —
   * checked once here rather than inside the transaction, so a bad line
   * fails the whole request up front instead of partially writing
   * purchase order items.
   */
  private async requireVariantConsistency(
    context: CompanyContext,
    items: { productId: string; variantId?: string; unitId?: string }[],
  ): Promise<Prisma.Decimal[]> {
    const factors: Prisma.Decimal[] = [];
    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true, hasVariants: true, baseUnitId: true },
    });
    const productsById = new Map(products.map((p) => [p.id, p]));

    for (const item of items) {
      const product = productsById.get(item.productId);
      if (!product) {
        throw new BadRequestException(
          `productId ${item.productId} does not refer to a product in this company`,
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
      // Resolved up front (a bad unit fails the whole request) and frozen
      // on the line, so receive() moves stock at the rate the order was
      // placed with — the product's own unit first, then a company unit.
      factors.push(
        await this.unitConversionService.resolveFactor(
          context,
          product.baseUnitId,
          item.unitId,
          product.id,
        ),
      );
    }

    const variantIds = items
      .map((i) => i.variantId)
      .filter((v): v is string => !!v);
    if (variantIds.length === 0) return factors;

    const variants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: variantIds },
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true, productId: true },
    });
    const variantsById = new Map(variants.map((v) => [v.id, v]));

    for (const item of items) {
      if (!item.variantId) continue;
      const variant = variantsById.get(item.variantId);
      if (!variant || variant.productId !== item.productId) {
        throw new BadRequestException(
          `variantId ${item.variantId} does not belong to product ${item.productId} in this company`,
        );
      }
    }
    return factors;
  }

  private async requireOrder(context: CompanyContext, id: string) {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId: context.tenantId, companyId: context.companyId },
      select: PO_SELECT,
    });
    if (!order) throw new NotFoundException('Purchase order was not found');
    return order;
  }

  /**
   * Company-scoped sequence — see PurchaseOrderSequence's own schema
   * comment for why this isn't the global InvoiceSequence pattern.
   */
  /**
   * Creates this year's sequence row (lastNumber 0) if it is missing, on its
   * own autocommitted statement BEFORE the order transaction starts. Doing it
   * inside the transaction either deadlocks (concurrent upserts on a new key)
   * or starves the pool (a second connection while one is held).
   */
  private async ensureOrderSequence(context: CompanyContext): Promise<void> {
    // Runs for every order (one cheap statement). It holds no other lock, so
    // it can wait behind an in-flight order but can never be part of a deadlock.
    const yearKey = String(new Date().getFullYear());
    await this.prisma.$executeRaw`
      INSERT IGNORE INTO purchase_order_sequences ("tenantId", "companyId", "yearKey", "lastNumber")
      VALUES (${context.tenantId}, ${context.companyId}, ${yearKey}, 0)
    `;
  }

  private async reserveOrderNumber(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
  ): Promise<string> {
    const yearKey = String(new Date().getFullYear());

    // MySQL has no RETURNING: bump the counter (the UPDATE row-locks it
    // until this transaction ends), then read the value back in the same
    // transaction. An upsert is NOT used here: concurrent
    // INSERT ... ON DUPLICATE KEY UPDATE on a key that does not exist yet
    // deadlocks in InnoDB (gap locks), which failed every concurrent first
    // purchase order of a year. The row is created up front by
    // ensureOrderSequence(), outside the transaction.
    const bump = () => tx.$executeRaw`
      UPDATE purchase_order_sequences SET "lastNumber" = "lastNumber" + 1
      WHERE "tenantId" = ${context.tenantId}
        AND "companyId" = ${context.companyId}
        AND "yearKey" = ${yearKey}
    `;
    if ((await bump()) === 0) {
      // Only reached if the row vanished after ensureOrderSequence() ran.
      await tx.$executeRaw`
        INSERT IGNORE INTO purchase_order_sequences ("tenantId", "companyId", "yearKey", "lastNumber")
        VALUES (${context.tenantId}, ${context.companyId}, ${yearKey}, 0)
      `;
      await bump();
    }
    const rows = await tx.$queryRaw<{ lastNumber: number }[]>`
      SELECT "lastNumber" FROM purchase_order_sequences
      WHERE "tenantId" = ${context.tenantId}
        AND "companyId" = ${context.companyId}
        AND "yearKey" = ${yearKey}
    `;

    const lastNumber = rows[0]?.lastNumber;
    if (typeof lastNumber !== 'number') {
      throw new BadRequestException('Failed to reserve purchase order number');
    }

    return `PO-${yearKey}-${String(lastNumber).padStart(6, '0')}`;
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
        entityType: 'PurchaseOrder',
        entityId,
        ...(beforeData === null ? {} : { beforeData: beforeData }),
        ...(afterData === null ? {} : { afterData: afterData }),
      },
    });
  }
}
