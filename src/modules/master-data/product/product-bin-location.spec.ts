import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import { ProductService } from './product.service';

/** Shelf codes (RACK-SHELF-BIN) on product create/update and the live bin check. */
describe('ProductService shelf codes', () => {
  let service: ProductService;

  const BR1 = '11111111-1111-1111-1111-111111111111';
  const BR2 = '22222222-2222-2222-2222-222222222222';
  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;
  const actor = { userId: 'user-1' } as any;

  const tx = {
    product: { create: jest.fn(), update: jest.fn() },
    productBinLocation: { upsert: jest.fn(), deleteMany: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const mockPrisma: any = {
    unit: { findFirst: jest.fn().mockResolvedValue({ id: 'unit-1' }) },
    category: { findFirst: jest.fn() },
    location: { findMany: jest.fn() },
    product: { findFirst: jest.fn() },
    productBinLocation: { findMany: jest.fn(), count: jest.fn() },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };

  const branches = (...ids: string[]) =>
    ids.map((id, i) => ({ id, name: `Branch ${i + 1}` }));
  const baseDto = { sku: 'SKU-1', name: 'LED Bulb', baseUnitId: 'unit-1' };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.unit.findFirst.mockResolvedValue({ id: 'unit-1' });
    mockPrisma.productBinLocation.findMany.mockResolvedValue([]);
    tx.product.create.mockResolvedValue({ id: 'p-1', name: 'LED Bulb' });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(ProductService);
  });

  it('stores each branch code in canonical form', async () => {
    mockPrisma.location.findMany.mockResolvedValue(branches(BR1, BR2));

    await service.create(
      context,
      {
        ...baseDto,
        binLocations: [
          { locationId: BR1, binCode: 'a-01-1' },
          { locationId: BR2, binCode: ' B - 2 - 3 ' },
        ],
      },
      actor,
    );

    const saved = tx.productBinLocation.upsert.mock.calls.map(
      (c) => c[0].create.binCode,
    );
    expect(saved).toEqual(['A-1-1', 'B-2-3']);
  });

  it('rejects a wrong code before writing anything, naming the branch', async () => {
    mockPrisma.location.findMany.mockResolvedValue(branches(BR1));

    const attempt = service.create(
      context,
      { ...baseDto, binLocations: [{ locationId: BR1, binCode: 'A1-1' }] },
      actor,
    );

    await expect(attempt).rejects.toThrow(BadRequestException);
    await attempt.catch((e: BadRequestException) => {
      expect(JSON.stringify(e.getResponse())).toContain('Branch 1');
    });
    expect(tx.product.create).not.toHaveBeenCalled();
  });

  it('rejects a branch of another company', async () => {
    mockPrisma.location.findMany.mockResolvedValue([]); // not in this company

    await expect(
      service.create(
        context,
        { ...baseDto, binLocations: [{ locationId: BR1, binCode: 'A-1-1' }] },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(tx.product.create).not.toHaveBeenCalled();
  });

  it('rejects the same branch listed twice', async () => {
    await expect(
      service.create(
        context,
        {
          ...baseDto,
          binLocations: [
            { locationId: BR1, binCode: 'A-1-1' },
            { locationId: BR1, binCode: 'A-1-2' },
          ],
        },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('an empty code removes that branch code', async () => {
    mockPrisma.location.findMany.mockResolvedValue(branches(BR1));

    await service.create(
      context,
      { ...baseDto, binLocations: [{ locationId: BR1, binCode: '' }] },
      actor,
    );

    expect(tx.productBinLocation.upsert).not.toHaveBeenCalled();
    expect(tx.productBinLocation.deleteMany).toHaveBeenCalledWith({
      where: { productId: 'p-1', locationId: BR1 },
    });
  });

  it('saves a code shared with another product, and reports it as a warning', async () => {
    mockPrisma.location.findMany.mockResolvedValue(branches(BR1));
    mockPrisma.productBinLocation.findMany
      // other products in A-1-1 at BR1
      .mockResolvedValueOnce([
        { product: { id: 'p-9', name: 'Fan', sku: 'FAN-1' } },
      ])
      // this product's own codes
      .mockResolvedValueOnce([{ locationId: BR1, binCode: 'A-1-1' }]);

    const result = await service.create(
      context,
      { ...baseDto, binLocations: [{ locationId: BR1, binCode: 'A-1-1' }] },
      actor,
    );

    expect(tx.productBinLocation.upsert).toHaveBeenCalled();
    expect(result.data.binWarnings).toEqual([
      {
        locationId: BR1,
        binCode: 'A-1-1',
        sharedWith: [{ id: 'p-9', name: 'Fan', sku: 'FAN-1' }],
      },
    ]);
  });

  describe('checkBinCode', () => {
    beforeEach(() => {
      mockPrisma.location.findMany.mockResolvedValue(branches(BR1));
    });

    it('answers invalid for a wrong code, without a database lookup of the bin', async () => {
      const result = await service.checkBinCode(context, {
        locationId: BR1,
        code: 'A-1',
      });
      expect(result.data.valid).toBe(false);
      expect(mockPrisma.productBinLocation.count).not.toHaveBeenCalled();
    });

    it('returns the canonical code and who else is there (excluding the product being edited)', async () => {
      mockPrisma.productBinLocation.findMany.mockResolvedValue([
        { product: { id: 'p-9', name: 'Fan', sku: 'FAN-1' } },
      ]);
      mockPrisma.productBinLocation.count.mockResolvedValue(1);

      const result = await service.checkBinCode(context, {
        locationId: BR1,
        code: 'a-2-03',
        excludeProductId: '33333333-3333-3333-3333-333333333333',
      });

      expect(result.data).toEqual(
        expect.objectContaining({
          valid: true,
          code: 'A-2-3',
          occupiedCount: 1,
        }),
      );
      expect(mockPrisma.productBinLocation.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          locationId: BR1,
          binCode: 'A-2-3',
          productId: { not: '33333333-3333-3333-3333-333333333333' },
        }),
      });
    });
  });
});
