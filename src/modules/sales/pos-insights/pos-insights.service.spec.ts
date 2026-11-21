import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import { LocationAccessService } from '../../../common/services/location-access.service';
import { PosInsightsService } from './pos-insights.service';

describe('PosInsightsService', () => {
  let service: PosInsightsService;

  const mockPrisma = { $queryRaw: jest.fn() };
  const mockLocationAccess = { assertHasLocationAccess: jest.fn() };

  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;
  const LOCATION = '11111111-1111-1111-1111-111111111111';

  beforeEach(async () => {
    jest.clearAllMocks();
    mockLocationAccess.assertHasLocationAccess.mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PosInsightsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LocationAccessService, useValue: mockLocationAccess },
      ],
    }).compile();
    service = module.get(PosInsightsService);
  });

  describe('location access (a cashier only sees their own Locations)', () => {
    it.each([
      ['getStockSummary', () => service.getStockSummary(context, LOCATION)],
      ['listStock', () => service.listStock(context, { locationId: LOCATION })],
      [
        'getTopSelling',
        () =>
          service.getTopSelling(context, {
            locationId: LOCATION,
            dateFrom: '2026-11-19',
            dateTo: '2026-11-19',
          }),
      ],
    ])('%s is refused — and runs NO query — when the location is not accessible', async (_name, call) => {
      mockLocationAccess.assertHasLocationAccess.mockRejectedValue(
        new ForbiddenException('no access'),
      );

      await expect(call()).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    });
  });

  describe('getStockSummary', () => {
    it('maps the aggregate row to the three badge counts', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([{ total: 13, low: 5, out: 2 }]);

      await expect(service.getStockSummary(context, LOCATION)).resolves.toEqual({
        success: true,
        data: { totalItems: 13, lowStockCount: 5, outOfStockCount: 2 },
      });
    });

    it('returns zeros (not a crash) when the company has no products', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([]);

      const result = await service.getStockSummary(context, LOCATION);
      expect(result.data).toEqual({
        totalItems: 0,
        lowStockCount: 0,
        outOfStockCount: 0,
      });
    });
  });

  describe('listStock', () => {
    const row = (over: Record<string, unknown> = {}) => ({
      productId: 'p1',
      variantId: null,
      name: 'Phone Charger',
      sku: 'CHG-001',
      variantLabel: null,
      quantity: '3',
      reorderLevel: '5',
      unitCode: 'PCS',
      unitName: 'Piece',
      ...over,
    });

    it('flags low and out-of-stock rows and shapes the pagination', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([
          row({ quantity: '0' }),
          row({ productId: 'p2', quantity: '3' }),
          row({ productId: 'p3', quantity: '9' }),
        ])
        .mockResolvedValueOnce([{ count: 65 }]);

      const result = await service.listStock(context, {
        locationId: LOCATION,
        page: 2,
        limit: 30,
      });

      expect(result.data.map((r) => [r.isLow, r.isOutOfStock])).toEqual([
        [true, true],
        [true, false],
        [false, false],
      ]);
      expect(result.pagination).toEqual({
        page: 2,
        limit: 30,
        total: 65,
        totalPages: 3,
      });
    });

    it('labels a variant row as "Name — Red / S"', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([row({ name: 'T-Shirt', variantLabel: 'Red / S' })])
        .mockResolvedValueOnce([{ count: 1 }]);

      const result = await service.listStock(context, { locationId: LOCATION });
      expect(result.data[0].name).toBe('T-Shirt — Red / S');
    });

    it('exposes no cost, price or revenue field on a stock row', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([row()])
        .mockResolvedValueOnce([{ count: 1 }]);

      const result = await service.listStock(context, { locationId: LOCATION });
      expect(Object.keys(result.data[0]).sort()).toEqual(
        [
          'isLow',
          'isOutOfStock',
          'name',
          'productId',
          'quantity',
          'reorderLevel',
          'sku',
          'unitCode',
          'unitName',
          'variantId',
        ].sort(),
      );
    });

    it('escapes LIKE wildcards so a typed "50%" or "a_b" matches literally', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: 0 }]);

      await service.listStock(context, { locationId: LOCATION, search: '50%_x' });

      const sqlValues = (mockPrisma.$queryRaw.mock.calls[0][0] as { values: unknown[] }).values;
      expect(sqlValues).toContain('%50\\%\\_x%');
    });

    it('reports totalPages 0 for an empty result', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: 0 }]);

      const result = await service.listStock(context, { locationId: LOCATION });
      expect(result.pagination.totalPages).toBe(0);
    });
  });

  describe('getTopSelling', () => {
    it('ranks rows from 1 and keeps the quantity in the base unit', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([
        { productId: 'p1', variantId: null, name: 'LED Bulb', sku: 'BLB-001', variantLabel: null, soldQuantity: '24', saleCount: 1, unitCode: 'PCS', unitName: 'Piece' },
        { productId: 'p2', variantId: null, name: 'Charger', sku: 'CHG-001', variantLabel: null, soldQuantity: '8', saleCount: 5, unitCode: 'PCS', unitName: 'Piece' },
      ]);

      const result = await service.getTopSelling(context, {
        locationId: LOCATION,
        dateFrom: '2026-11-19',
        dateTo: '2026-11-19',
      });

      expect(result.data.map((r) => [r.rank, r.name, r.soldQuantity.toString()])).toEqual([
        [1, 'LED Bulb', '24'],
        [2, 'Charger', '8'],
      ]);
    });

    it('exposes no money field', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([
        { productId: 'p1', variantId: null, name: 'X', sku: 'X', variantLabel: null, soldQuantity: '1', saleCount: 1, unitCode: 'PCS', unitName: 'Piece' },
      ]);

      const result = await service.getTopSelling(context, {
        locationId: LOCATION,
        dateFrom: '2026-11-19',
        dateTo: '2026-11-19',
      });
      expect(JSON.stringify(result)).not.toMatch(/revenue|cost|profit|amount|price/i);
    });

    it('rejects a range longer than 366 days before querying', async () => {
      await expect(
        service.getTopSelling(context, {
          locationId: LOCATION,
          dateFrom: '2024-01-01',
          dateTo: '2026-11-19',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    });

    it('rejects dateFrom after dateTo', async () => {
      await expect(
        service.getTopSelling(context, {
          locationId: LOCATION,
          dateFrom: '2026-11-20',
          dateTo: '2026-11-19',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('returns an empty list when nothing sold', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([]);

      const result = await service.getTopSelling(context, {
        locationId: LOCATION,
        dateFrom: '2026-11-19',
        dateTo: '2026-11-19',
      });
      expect(result.data).toEqual([]);
    });
  });
});
