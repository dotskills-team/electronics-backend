import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import { Prisma } from '../../../generated/phase-1-prisma/client';
import {
  SalePaymentMethod,
  SaleStatus,
  StockMovementType,
} from '../../../generated/phase-1-prisma/enums';
import { PrismaService } from '../../../prisma/prisma.service';
import { InventoryService } from '../../master-data/inventory/inventory.service';
import { UnitConversionService } from '../../master-data/unit/unit-conversion.service';
import { LocationAccessService } from '../../../common/services/location-access.service';
import { NotificationService } from '../../notification/notification.service';
import { SaleService } from './sale.service';

/**
 * Unit-Conversion made every line-item value into a `Prisma.Decimal` by
 * the time it reaches `inventoryService` (even at factor 1, the
 * no-conversion case) — this asymmetric matcher compares via
 * `.toString()` instead of `toHaveBeenCalledWith`'s default deep-equal,
 * which would otherwise fail a Decimal against a plain number even when
 * the represented value is identical.
 */
function decimalMatch(expected: string) {
  return {
    asymmetricMatch: (actual: { toString(): string }) =>
      actual?.toString?.() === expected,
    toString: () => `Decimal(${expected})`,
  };
}

describe('SaleService', () => {
  let service: SaleService;

  const mockTx = {
    sale: {
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    customerDueLedger: { create: jest.fn() },
    customer: { update: jest.fn() },
    cashDrawerSession: { findFirst: jest.fn() },
    auditLog: { create: jest.fn() },
    $queryRaw: jest.fn(),
    // the sequence counter is bumped with an upsert, then read back
    $executeRaw: jest.fn().mockResolvedValue(1),
  };

  const mockPrisma = {
    companySettings: { findUniqueOrThrow: jest.fn() },
    product: { findMany: jest.fn() },
    productVariant: { findMany: jest.fn() },
    unit: { findFirst: jest.fn() },
    productUnit: { findFirst: jest.fn() },
    customer: { findFirst: jest.fn() },
    sale: { findFirst: jest.fn(), findMany: jest.fn() },
    saleReturn: { findMany: jest.fn() },
    $executeRaw: jest.fn().mockResolvedValue(1), // ensure*Sequence() INSERT IGNORE
    $transaction: jest.fn((arg: any) =>
      typeof arg === 'function' ? arg(mockTx) : Promise.all(arg),
    ),
  };

  const mockInventoryService = {
    increaseStock: jest.fn(),
    decreaseStock: jest.fn(),
    getBalance: jest.fn(),
  };

  /** Unrestricted by default — Location-scoping is exercised in its own dedicated describe block below. */
  const mockLocationAccessService = {
    assertHasLocationAccess: jest.fn().mockResolvedValue(undefined),
  };

  const mockNotificationService = {
    create: jest.fn(),
  };

  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;
  const actor = { userId: 'user-1' } as any;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SaleService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: InventoryService, useValue: mockInventoryService },
        UnitConversionService,
        { provide: LocationAccessService, useValue: mockLocationAccessService },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compile();

    service = module.get(SaleService);

    mockPrisma.companySettings.findUniqueOrThrow.mockResolvedValue({
      allowNegativeStock: false,
      enableTax: false,
      defaultTaxRate: 0,
      maxCustomerDueLimit: null,
    });
    mockPrisma.product.findMany.mockResolvedValue([
      {
        id: 'product-1',
        name: 'Rice',
        salePrice: new Prisma.Decimal(100),
        costPrice: new Prisma.Decimal(60),
        baseUnitId: 'base-unit-1',
      },
    ]);
    mockTx.$queryRaw.mockResolvedValue([{ lastNumber: 1 }]);
    mockTx.sale.create.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'sale-1', ...data, items: [], payments: [] }),
    );
    mockInventoryService.decreaseStock.mockResolvedValue({});
    mockInventoryService.getBalance.mockResolvedValue({
      success: true,
      data: { quantity: new Prisma.Decimal(1000) },
    });
    mockTx.cashDrawerSession.findFirst.mockResolvedValue(null);
    mockPrisma.productUnit.findFirst.mockResolvedValue(null);
  });

  describe('create — product units and wholesale prices', () => {
    // Screws: piece ৳2 (wholesale ৳1.6); this product's "Packet" = 100 pieces, ৳170 / ৳150.
    beforeEach(() => {
      mockPrisma.product.findMany.mockResolvedValue([
        {
          id: 'product-1',
          name: 'Screw',
          salePrice: new Prisma.Decimal(2),
          wholesalePrice: new Prisma.Decimal(1.6),
          costPrice: new Prisma.Decimal(1),
          baseUnitId: 'piece',
        },
      ]);
      mockPrisma.productUnit.findFirst.mockResolvedValue({
        conversionFactor: new Prisma.Decimal(100),
        salePrice: new Prisma.Decimal(170),
        wholesalePrice: new Prisma.Decimal(150),
      });
    });

    it("sells the product's own unit at its own price, moves stock in base units, and freezes the rate on the line", async () => {
      await service.create(
        context,
        {
          locationId: 'loc-1',
          items: [{ productId: 'product-1', unitId: 'packet', quantity: 2 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 340 }],
        },
        actor,
      );

      const line = mockTx.sale.create.mock.calls[0][0].data.items.create[0];
      expect(line.unitPrice).toEqual(decimalMatch('170'));
      expect(line.conversionFactor).toEqual(decimalMatch('100'));
      expect(line.unitCost).toEqual(decimalMatch('100')); // 1 per piece x 100
      expect(mockInventoryService.decreaseStock).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({ quantity: decimalMatch('200') }),
      );
    });

    it('charges a WHOLESALE customer the wholesale price of that unit', async () => {
      mockPrisma.customer.findFirst.mockResolvedValue({
        id: 'customer-1',
        name: 'Mistri',
        dueBalance: new Prisma.Decimal(0),
        customerType: 'WHOLESALE',
      });

      await service.create(
        context,
        {
          locationId: 'loc-1',
          customerId: 'customer-1',
          items: [
            { productId: 'product-1', unitId: 'packet', quantity: 1 },
            { productId: 'product-1', quantity: 10 },
          ],
          payments: [{ method: SalePaymentMethod.CASH, amount: 166 }],
        },
        actor,
      );

      const lines = mockTx.sale.create.mock.calls[0][0].data.items.create;
      expect(lines[0].unitPrice).toEqual(decimalMatch('150'));
      expect(lines[1].unitPrice).toEqual(decimalMatch('1.6'));
    });

    it('a RETAIL customer pays retail', async () => {
      mockPrisma.customer.findFirst.mockResolvedValue({
        id: 'customer-2',
        name: 'Walk-in',
        dueBalance: new Prisma.Decimal(0),
        customerType: 'RETAIL',
      });

      await service.create(
        context,
        {
          locationId: 'loc-1',
          customerId: 'customer-2',
          items: [{ productId: 'product-1', quantity: 10 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 20 }],
        },
        actor,
      );

      const line = mockTx.sale.create.mock.calls[0][0].data.items.create[0];
      expect(line.unitPrice).toEqual(decimalMatch('2'));
    });

    it('voiding puts back stock at the FROZEN rate, even after the product unit changed', async () => {
      // The packet now holds 50, but this sale was made when it held 100.
      mockPrisma.productUnit.findFirst.mockResolvedValue({
        conversionFactor: new Prisma.Decimal(50),
        salePrice: null,
        wholesalePrice: null,
      });
      mockPrisma.sale.findFirst.mockResolvedValue({
        id: 'sale-1',
        locationId: 'loc-1',
        customerId: null,
        status: SaleStatus.COMPLETED,
        items: [
          {
            productId: 'product-1',
            unitId: 'packet',
            conversionFactor: new Prisma.Decimal(100),
            quantity: new Prisma.Decimal(2),
            unitCost: new Prisma.Decimal(100),
          },
        ],
        payments: [
          { method: SalePaymentMethod.CASH, amount: new Prisma.Decimal(340) },
        ],
      });
      mockTx.sale.updateMany.mockResolvedValue({ count: 1 });
      mockTx.sale.findUniqueOrThrow.mockResolvedValue({ id: 'sale-1' });

      await service.void(context, 'sale-1', { reason: 'wrong item' }, actor);

      expect(mockInventoryService.increaseStock).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({ quantity: decimalMatch('200') }),
      );
      expect(mockPrisma.productUnit.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('create — cash drawer session attribution', () => {
    it('stamps cashDrawerSessionId when an OPEN session exists for this cashier at this location', async () => {
      mockTx.cashDrawerSession.findFirst.mockResolvedValue({ id: 'session-1' });

      await service.create(
        context,
        {
          locationId: 'loc-1',
          items: [{ productId: 'product-1', quantity: 1 }],
          payments: [{ method: 'CASH', amount: 100 }],
        } as any,
        actor,
      );

      expect(mockTx.cashDrawerSession.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            locationId: 'loc-1',
            cashierId: 'user-1',
            status: 'OPEN',
          }),
        }),
      );
      const createCall = mockTx.sale.create.mock.calls[0][0];
      expect(createCall.data.cashDrawerSessionId).toBe('session-1');
    });

    it('leaves cashDrawerSessionId null (sale still succeeds) when no session is open for this cashier/location', async () => {
      const result = await service.create(
        context,
        {
          locationId: 'loc-1',
          items: [{ productId: 'product-1', quantity: 1 }],
          payments: [{ method: 'CASH', amount: 100 }],
        } as any,
        actor,
      );

      const createCall = mockTx.sale.create.mock.calls[0][0];
      expect(createCall.data.cashDrawerSessionId).toBeNull();
      expect(result.success).toBe(true);
    });
  });

  describe('create — Location-Based Access Control', () => {
    it('checks Location access for dto.locationId before doing anything else', async () => {
      await service.create(
        context,
        {
          locationId: 'loc-1',
          items: [{ productId: 'product-1', quantity: 1 }],
          payments: [{ method: 'CASH', amount: 100 }],
        } as any,
        actor,
      );

      expect(
        mockLocationAccessService.assertHasLocationAccess,
      ).toHaveBeenCalledWith(context, 'loc-1');
    });

    it('propagates ForbiddenException from LocationAccessService and never writes a Sale', async () => {
      mockLocationAccessService.assertHasLocationAccess.mockRejectedValueOnce(
        new ForbiddenException('You do not have access to this location'),
      );

      await expect(
        service.create(
          context,
          {
            locationId: 'unassigned-loc',
            items: [{ productId: 'product-1', quantity: 1 }],
            payments: [{ method: 'CASH', amount: 100 }],
          } as any,
          actor,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockTx.sale.create).not.toHaveBeenCalled();
    });
  });

  describe('create — money math', () => {
    it('computes item discount -> sale discount -> tax (on post-discount value) -> round, in that order', async () => {
      mockPrisma.companySettings.findUniqueOrThrow.mockResolvedValue({
        allowNegativeStock: false,
        enableTax: true,
        defaultTaxRate: 10, // 10%
        maxCustomerDueLimit: null,
      });

      // 2 units @ 100 = 200, item discount 20 -> 180. Sale discount 10 -> 170. Tax 10% of 170 = 17. Total = 187.
      await service.create(
        context,
        {
          locationId: 'loc-1',
          items: [{ productId: 'product-1', quantity: 2, discountAmount: 20 }],
          saleDiscountAmount: 10,
          payments: [{ method: SalePaymentMethod.CASH, amount: 187 }],
        },
        actor,
      );

      const createCall = mockTx.sale.create.mock.calls[0][0];
      expect(createCall.data.subtotal).toEqual(decimalMatch('200'));
      expect(createCall.data.itemDiscountTotal).toEqual(decimalMatch('20'));
      expect(createCall.data.saleDiscountAmount).toEqual(decimalMatch('10'));
      expect(createCall.data.taxAmount).toEqual(decimalMatch('17'));
      expect(createCall.data.totalAmount).toEqual(decimalMatch('187'));
    });

    it('rejects when the sum of payments does not equal the computed total', async () => {
      await expect(
        service.create(
          context,
          {
            locationId: 'loc-1',
            items: [{ productId: 'product-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.CASH, amount: 50 }], // total should be 100
          } as any,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockTx.sale.create).not.toHaveBeenCalled();
    });

    it('defaults unitPrice to the Product current salePrice when not overridden', async () => {
      await service.create(
        context,
        {
          locationId: 'loc-1',
          items: [{ productId: 'product-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 100 }],
        },
        actor,
      );

      const createCall = mockTx.sale.create.mock.calls[0][0];
      expect(createCall.data.items.create[0].unitPrice).toEqual(
        decimalMatch('100'),
      );
    });
  });

  describe('create — stock, due, and rejection propagation', () => {
    it('calls decreaseStock with allowNegative read from CompanySettings (not hardcoded), and stamps unitCost from the Product snapshot', async () => {
      await service.create(
        context,
        {
          locationId: 'loc-1',
          items: [{ productId: 'product-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 100 }],
        },
        actor,
      );

      expect(mockInventoryService.decreaseStock).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({
          productId: 'product-1',
          quantity: decimalMatch('1'),
          movementType: StockMovementType.SALE,
          unitCost: decimalMatch('60'),
          allowNegative: false,
        }),
      );
    });

    it('translates an INSUFFICIENT_STOCK ConflictException from decreaseStock into a BadRequestException', async () => {
      mockInventoryService.decreaseStock.mockRejectedValue(
        new ConflictException('INSUFFICIENT_STOCK'),
      );

      await expect(
        service.create(
          context,
          {
            locationId: 'loc-1',
            items: [{ productId: 'product-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.CASH, amount: 100 }],
          } as any,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('requires a customerId when any payment uses the DUE method', async () => {
      await expect(
        service.create(
          context,
          {
            locationId: 'loc-1',
            items: [{ productId: 'product-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.DUE, amount: 100 }],
          } as any,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('writes a CustomerDueLedger DUE entry and increments Customer.dueBalance for the DUE portion', async () => {
      mockPrisma.customer.findFirst.mockResolvedValue({
        id: 'customer-1',
        dueBalance: new Prisma.Decimal(0),
      });

      await service.create(
        context,
        {
          locationId: 'loc-1',
          customerId: 'customer-1',
          items: [{ productId: 'product-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.DUE, amount: 100 }],
        },
        actor,
      );

      expect(mockTx.customerDueLedger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            entryType: 'DUE',
            amount: decimalMatch('100'),
            customerId: 'customer-1',
          }),
        }),
      );
      expect(mockTx.customer.update).toHaveBeenCalledWith({
        where: { id: 'customer-1' },
        data: { dueBalance: { increment: decimalMatch('100') } },
      });
    });

    it('does NOT block the sale when the due limit is exceeded — returns a non-blocking warning instead (decision #5)', async () => {
      mockPrisma.companySettings.findUniqueOrThrow.mockResolvedValue({
        allowNegativeStock: false,
        enableTax: false,
        defaultTaxRate: 0,
        maxCustomerDueLimit: 50,
      });
      mockPrisma.customer.findFirst.mockResolvedValue({
        id: 'customer-1',
        dueBalance: new Prisma.Decimal(0),
      });

      const result = await service.create(
        context,
        {
          locationId: 'loc-1',
          customerId: 'customer-1',
          items: [{ productId: 'product-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.DUE, amount: 100 }], // exceeds the 50 limit
        },
        actor,
      );

      expect(result.success).toBe(true);
      expect(result.warnings).toContain('DUE_LIMIT_EXCEEDED');
      expect(mockTx.sale.create).toHaveBeenCalled();
    });

    describe('CUSTOMER_DUE_OVERDUE notification (edge-triggered, distinct from the `warnings` field above)', () => {
      it('fires when this sale crosses the customer from at-or-under the limit to over it', async () => {
        mockPrisma.companySettings.findUniqueOrThrow.mockResolvedValue({
          allowNegativeStock: false,
          enableTax: false,
          defaultTaxRate: 0,
          maxCustomerDueLimit: 50,
        });
        mockPrisma.customer.findFirst.mockResolvedValue({
          id: 'customer-1',
          name: 'Customer One',
          dueBalance: new Prisma.Decimal(0), // before = 0 <= 50
        });

        await service.create(
          context,
          {
            locationId: 'loc-1',
            customerId: 'customer-1',
            items: [{ productId: 'product-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.DUE, amount: 100 }], // after = 100 > 50
          },
          actor,
        );

        expect(mockNotificationService.create).toHaveBeenCalledWith(
          mockTx,
          context,
          expect.objectContaining({
            type: 'CUSTOMER_DUE_OVERDUE',
            relatedEntityType: 'CUSTOMER',
            relatedEntityId: 'customer-1',
            metadata: expect.objectContaining({
              customerName: 'Customer One',
              dueBalance: '100',
              limit: '50',
            }),
          }),
        );
      });

      it('does NOT re-fire when the customer was already over their due limit before this sale (duplicate-prevention)', async () => {
        mockPrisma.companySettings.findUniqueOrThrow.mockResolvedValue({
          allowNegativeStock: false,
          enableTax: false,
          defaultTaxRate: 0,
          maxCustomerDueLimit: 50,
        });
        mockPrisma.customer.findFirst.mockResolvedValue({
          id: 'customer-1',
          name: 'Customer One',
          dueBalance: new Prisma.Decimal(200), // already over the 50 limit before this sale
        });

        await service.create(
          context,
          {
            locationId: 'loc-1',
            customerId: 'customer-1',
            items: [{ productId: 'product-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.DUE, amount: 100 }],
          },
          actor,
        );

        expect(mockNotificationService.create).not.toHaveBeenCalled();
      });

      it('does not fire when the company has no configured due limit', async () => {
        mockPrisma.customer.findFirst.mockResolvedValue({
          id: 'customer-1',
          name: 'Customer One',
          dueBalance: new Prisma.Decimal(0),
        });

        await service.create(
          context,
          {
            locationId: 'loc-1',
            customerId: 'customer-1',
            items: [{ productId: 'product-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.DUE, amount: 100 }],
          },
          actor,
        );

        expect(mockNotificationService.create).not.toHaveBeenCalled();
      });
    });
  });

  describe('void', () => {
    const completedSale = {
      id: 'sale-1',
      locationId: 'loc-1',
      customerId: 'customer-1',
      status: SaleStatus.COMPLETED,
      items: [
        {
          productId: 'product-1',
          quantity: new Prisma.Decimal(2),
          unitCost: new Prisma.Decimal(60),
        },
      ],
      payments: [
        { method: SalePaymentMethod.DUE, amount: new Prisma.Decimal(200) },
      ],
    };

    it('rejects voiding a sale that is not COMPLETED', async () => {
      mockPrisma.sale.findFirst.mockResolvedValue({
        ...completedSale,
        status: SaleStatus.VOIDED,
      });

      await expect(
        service.void(context, 'sale-1', { reason: 'x' } as any, actor),
      ).rejects.toThrow(BadRequestException);
    });

    it('restores stock via SALE_VOID_IN (a distinct type from SALE_RETURN_IN) for every line item', async () => {
      mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
      mockTx.sale.updateMany.mockResolvedValue({ count: 1 });
      mockTx.sale.findUniqueOrThrow.mockResolvedValue({
        id: 'sale-1',
        status: SaleStatus.VOIDED,
      });

      await service.void(
        context,
        'sale-1',
        { reason: 'wrong quantity entered' },
        actor,
      );

      expect(mockInventoryService.increaseStock).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({
          productId: 'product-1',
          quantity: decimalMatch('2'),
          movementType: StockMovementType.SALE_VOID_IN,
        }),
      );
    });

    it('reverses the DUE portion of Customer.dueBalance', async () => {
      mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
      mockTx.sale.updateMany.mockResolvedValue({ count: 1 });
      mockTx.sale.findUniqueOrThrow.mockResolvedValue({
        id: 'sale-1',
        status: SaleStatus.VOIDED,
      });

      await service.void(
        context,
        'sale-1',
        { reason: 'wrong quantity entered' },
        actor,
      );

      expect(mockTx.customer.update).toHaveBeenCalledWith({
        where: { id: 'customer-1' },
        data: { dueBalance: { decrement: decimalMatch('200') } },
      });
    });

    it('claims the sale with a conditional update (only from COMPLETED), so a concurrent second void changes nothing', async () => {
      mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
      // The other request already moved it to VOIDED.
      mockTx.sale.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.void(context, 'sale-1', { reason: 'double click' }, actor),
      ).rejects.toThrow(BadRequestException);
      expect(mockTx.sale.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'sale-1',
            status: SaleStatus.COMPLETED,
          }),
        }),
      );
      expect(mockInventoryService.increaseStock).not.toHaveBeenCalled();
    });
  });

  describe('createReturn', () => {
    // 5 x Rice @ 100 = 500, no discount, no tax -> total 500.
    const completedSale = {
      id: 'sale-1',
      locationId: 'loc-1',
      customerId: null,
      status: SaleStatus.COMPLETED,
      subtotal: new Prisma.Decimal(500),
      itemDiscountTotal: new Prisma.Decimal(0),
      saleDiscountAmount: new Prisma.Decimal(0),
      taxAmount: new Prisma.Decimal(0),
      totalAmount: new Prisma.Decimal(500),
      items: [
        {
          id: 'item-1',
          productId: 'product-1',
          variantId: null,
          unitId: null,
          quantity: new Prisma.Decimal(5),
          unitCost: new Prisma.Decimal(60),
          subtotal: new Prisma.Decimal(500),
        },
      ],
      payments: [],
    };

    /** The transaction-side models the return limits read from. */
    function mockReturnTx(
      opts: {
        priorReturns?: { id: string; refundAmount: Prisma.Decimal }[];
        priorMovements?: {
          productId: string;
          variantId: string | null;
          changeQty: Prisma.Decimal;
        }[];
        customerDue?: Prisma.Decimal;
      } = {},
    ) {
      (mockTx as any).saleReturn = {
        create: jest.fn().mockResolvedValue({ id: 'return-1' }),
        findMany: jest.fn().mockResolvedValue(opts.priorReturns ?? []),
      };
      (mockTx as any).stockMovement = {
        findMany: jest.fn().mockResolvedValue(opts.priorMovements ?? []),
      };
      (mockTx as any).customer = {
        update: jest.fn(),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          dueBalance: opts.customerDue ?? new Prisma.Decimal(0),
        }),
      };
      (mockTx as any).customerDueLedger = { create: jest.fn() };
    }

    const returnOf = (quantity: number, refundAmount?: number) =>
      ({
        reason: 'damaged',
        refundAmount,
        items: [{ productId: 'product-1', quantity }],
      }) as any;

    it('rejects returning items against a sale that is not COMPLETED', async () => {
      mockPrisma.sale.findFirst.mockResolvedValue({
        ...completedSale,
        status: SaleStatus.VOIDED,
      });

      await expect(
        service.createReturn(
          context,
          'sale-1',
          {
            reason: 'damaged',
            items: [{ productId: 'product-1', quantity: 1 }],
          } as any,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('restores stock via SALE_RETURN_IN', async () => {
      mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
      mockReturnTx();

      await service.createReturn(
        context,
        'sale-1',
        {
          reason: 'damaged',
          items: [{ productId: 'product-1', quantity: 1 }],
        },
        actor,
      );

      expect(mockInventoryService.increaseStock).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({
          productId: 'product-1',
          quantity: decimalMatch('1'),
          movementType: StockMovementType.SALE_RETURN_IN,
        }),
      );
    });

    describe('limits', () => {
      it('rejects returning more than was sold, and writes nothing', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
        mockReturnTx();

        await expect(
          service.createReturn(context, 'sale-1', returnOf(6), actor),
        ).rejects.toThrow(/RETURN_EXCEEDS_SOLD/);
        expect((mockTx as any).saleReturn.create).not.toHaveBeenCalled();
        expect(mockInventoryService.increaseStock).not.toHaveBeenCalled();
      });

      it('allows returning exactly what was sold', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
        mockReturnTx();

        await expect(
          service.createReturn(context, 'sale-1', returnOf(5, 500), actor),
        ).resolves.toMatchObject({ success: true });
      });

      it('counts earlier returns of the same sale (3 already back + 3 more > 5 sold)', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
        mockReturnTx({
          priorReturns: [
            { id: 'return-0', refundAmount: new Prisma.Decimal(0) },
          ],
          priorMovements: [
            {
              productId: 'product-1',
              variantId: null,
              changeQty: new Prisma.Decimal(3),
            },
          ],
        });

        await expect(
          service.createReturn(context, 'sale-1', returnOf(3), actor),
        ).rejects.toThrow(/RETURN_EXCEEDS_SOLD.*already returned 3/);
      });

      it('still allows the remaining quantity after an earlier partial return', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
        mockReturnTx({
          priorReturns: [
            { id: 'return-0', refundAmount: new Prisma.Decimal(0) },
          ],
          priorMovements: [
            {
              productId: 'product-1',
              variantId: null,
              changeQty: new Prisma.Decimal(3),
            },
          ],
        });

        await expect(
          service.createReturn(context, 'sale-1', returnOf(2), actor),
        ).resolves.toMatchObject({ success: true });
      });

      it('compares in base units: a line sold as 2 dozen (24 base) cannot return 25 base-unit-equivalents', async () => {
        const dozenSale = {
          ...completedSale,
          items: [
            {
              ...completedSale.items[0],
              unitId: 'dozen',
              quantity: new Prisma.Decimal(2),
              subtotal: new Prisma.Decimal(500),
            },
          ],
        };
        mockPrisma.sale.findFirst.mockResolvedValue(dozenSale);
        mockPrisma.unit.findFirst.mockResolvedValue({
          id: 'dozen',
          baseUnitId: 'base-unit-1',
          conversionFactor: new Prisma.Decimal(12),
        });
        mockReturnTx();

        // quantity is in the LINE's unit (dozens): 2 dozen sold -> 3 dozen is too many
        await expect(
          service.createReturn(context, 'sale-1', returnOf(3), actor),
        ).rejects.toThrow(/RETURN_EXCEEDS_SOLD/);
        await expect(
          service.createReturn(context, 'sale-1', returnOf(2, 500), actor),
        ).resolves.toMatchObject({ success: true });
      });

      describe('the same product sold on two lines (Packet + Piece)', () => {
        // 2 packets of 100 (৳340) and 15 loose pieces (৳30) of one screw.
        const twoLineSale = {
          ...completedSale,
          items: [
            {
              ...completedSale.items[0],
              id: 'line-packet',
              unitId: 'packet',
              conversionFactor: new Prisma.Decimal(100),
              quantity: new Prisma.Decimal(2),
              subtotal: new Prisma.Decimal(340),
            },
            {
              ...completedSale.items[0],
              id: 'line-piece',
              unitId: null,
              conversionFactor: new Prisma.Decimal(1),
              quantity: new Prisma.Decimal(15),
              subtotal: new Prisma.Decimal(30),
            },
          ],
        };

        it('refuses a return that does not say which line (instead of guessing)', async () => {
          mockPrisma.sale.findFirst.mockResolvedValue(twoLineSale);
          mockReturnTx();
          await expect(
            service.createReturn(context, 'sale-1', returnOf(1, 170), actor),
          ).rejects.toThrow(/saleItemId/);
          expect((mockTx as any).saleReturn.create).not.toHaveBeenCalled();
        });

        it('returns 1 packet = 100 pieces when the packet line is named', async () => {
          mockPrisma.sale.findFirst.mockResolvedValue(twoLineSale);
          mockReturnTx();
          const dto = returnOf(1, 170);
          (dto.items[0] as any).saleItemId = 'line-packet';

          await service.createReturn(context, 'sale-1', dto, actor);

          expect(mockInventoryService.increaseStock).toHaveBeenCalledWith(
            mockTx,
            expect.objectContaining({ quantity: decimalMatch('100') }),
          );
        });

        it('rejects a saleItemId that is not a line of that product in this sale', async () => {
          mockPrisma.sale.findFirst.mockResolvedValue(twoLineSale);
          mockReturnTx();
          const dto = returnOf(1);
          (dto.items[0] as any).saleItemId = 'some-other-line';
          await expect(
            service.createReturn(context, 'sale-1', dto, actor),
          ).rejects.toThrow(BadRequestException);
        });
      });

      it('rejects a refund above the value of the items returned (1 x 100 returned, refund 99999)', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
        mockReturnTx();

        await expect(
          service.createReturn(context, 'sale-1', returnOf(1, 99999), actor),
        ).rejects.toThrow(/REFUND_EXCEEDS_VALUE/);
        expect((mockTx as any).saleReturn.create).not.toHaveBeenCalled();
      });

      it('allows a refund equal to the returned value', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
        mockReturnTx();

        await expect(
          service.createReturn(context, 'sale-1', returnOf(2, 200), actor),
        ).resolves.toMatchObject({ success: true });
      });

      it('scales the refund limit by what was really paid (sale discount + tax): 5x100, 50 sale discount, 5% tax -> total 472.5 -> 1 item worth ~95', async () => {
        const discounted = {
          ...completedSale,
          subtotal: new Prisma.Decimal(500),
          saleDiscountAmount: new Prisma.Decimal(50),
          taxAmount: new Prisma.Decimal(22.5),
          totalAmount: new Prisma.Decimal(473), // 450 + 22.5 rounded to a whole taka
        };
        mockPrisma.sale.findFirst.mockResolvedValue(discounted);
        mockReturnTx();

        await expect(
          service.createReturn(context, 'sale-1', returnOf(1, 100), actor),
        ).rejects.toThrow(/REFUND_EXCEEDS_VALUE/); // full price 100 > what was paid for 1 item (94.6 -> 95)
        await expect(
          service.createReturn(context, 'sale-1', returnOf(1, 95), actor),
        ).resolves.toMatchObject({ success: true });
      });

      it('rejects when cumulative refunds would exceed the sale total', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(completedSale);
        mockReturnTx({
          priorReturns: [
            { id: 'return-0', refundAmount: new Prisma.Decimal(450) },
          ],
          priorMovements: [
            {
              productId: 'product-1',
              variantId: null,
              changeQty: new Prisma.Decimal(1),
            },
          ],
        });

        await expect(
          service.createReturn(context, 'sale-1', returnOf(1, 100), actor),
        ).rejects.toThrow(/REFUND_EXCEEDS_SALE_TOTAL/);
      });
    });

    describe('customer due on refund', () => {
      const customerSale = { ...completedSale, customerId: 'customer-1' };

      it('applies only what the customer still owes — never drives the due negative', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(customerSale);
        mockReturnTx({ customerDue: new Prisma.Decimal(30) });

        await service.createReturn(context, 'sale-1', returnOf(1, 100), actor);

        expect((mockTx as any).customer.update).toHaveBeenCalledWith({
          where: { id: 'customer-1' },
          data: { dueBalance: { decrement: decimalMatch('30') } },
        });
        expect((mockTx as any).customerDueLedger.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ amount: decimalMatch('30') }),
        });
      });

      it('touches neither the due balance nor the ledger when the customer owes nothing', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(customerSale);
        mockReturnTx({ customerDue: new Prisma.Decimal(0) });

        await service.createReturn(context, 'sale-1', returnOf(1, 100), actor);

        expect((mockTx as any).customer.update).not.toHaveBeenCalled();
        expect((mockTx as any).customerDueLedger.create).not.toHaveBeenCalled();
      });

      it('reduces the due by the full refund when the customer owes more than the refund', async () => {
        mockPrisma.sale.findFirst.mockResolvedValue(customerSale);
        mockReturnTx({ customerDue: new Prisma.Decimal(1000) });

        await service.createReturn(context, 'sale-1', returnOf(1, 100), actor);

        expect((mockTx as any).customer.update).toHaveBeenCalledWith({
          where: { id: 'customer-1' },
          data: { dueBalance: { decrement: decimalMatch('100') } },
        });
      });
    });
  });
});
