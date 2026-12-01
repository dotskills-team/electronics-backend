import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import { ProductService } from './product.service';

/** A product's own units (e.g. screws "Packet" = 100 pieces) on create/update. */
describe('ProductService product units', () => {
  let service: ProductService;
  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;
  const actor = { userId: 'user-1' } as any;
  const PIECE = '11111111-1111-1111-1111-111111111111';
  const PACKET = '22222222-2222-2222-2222-222222222222';
  const BOX = '33333333-3333-3333-3333-333333333333';

  const tx = {
    product: {
      create: jest.fn(),
      update: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    productUnit: { deleteMany: jest.fn(), upsert: jest.fn() },
    productBinLocation: { upsert: jest.fn(), deleteMany: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const mockPrisma: any = {
    unit: { findFirst: jest.fn(), count: jest.fn() },
    category: { findFirst: jest.fn() },
    location: { findMany: jest.fn() },
    product: { findFirst: jest.fn() },
    productBinLocation: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const dto = { sku: 'SCREW', name: 'Screw', baseUnitId: PIECE };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.unit.findFirst.mockResolvedValue({ id: PIECE });
    mockPrisma.productBinLocation.findMany.mockResolvedValue([]);
    tx.product.create.mockResolvedValue({ id: 'p-1' });
    tx.product.update.mockResolvedValue({ id: 'p-1' });
    tx.product.findUniqueOrThrow.mockResolvedValue({ id: 'p-1' });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(ProductService);
  });

  it('creates the product with its units, rates and prices, plus a wholesale price', async () => {
    mockPrisma.unit.count.mockResolvedValue(2);

    await service.create(
      context,
      {
        ...dto,
        salePrice: 2,
        wholesalePrice: 1.6,
        units: [
          {
            unitId: PACKET,
            conversionFactor: 100,
            salePrice: 170,
            wholesalePrice: 150,
          },
          { unitId: BOX, conversionFactor: 1000 },
        ],
      },
      actor,
    );

    expect(tx.product.create.mock.calls[0][0].data.wholesalePrice).toBe(1.6);
    const saved = tx.productUnit.upsert.mock.calls.map((c) => c[0].create);
    expect(saved).toEqual([
      expect.objectContaining({
        unitId: PACKET,
        conversionFactor: 100,
        salePrice: 170,
        wholesalePrice: 150,
      }),
      expect.objectContaining({
        unitId: BOX,
        conversionFactor: 1000,
        salePrice: null,
        wholesalePrice: null,
      }),
    ]);
  });

  it('rejects the base unit inside units (it is always 1)', async () => {
    await expect(
      service.create(
        context,
        { ...dto, units: [{ unitId: PIECE, conversionFactor: 1 }] },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(tx.product.create).not.toHaveBeenCalled();
  });

  it('rejects the same unit twice', async () => {
    await expect(
      service.create(
        context,
        {
          ...dto,
          units: [
            { unitId: PACKET, conversionFactor: 100 },
            { unitId: PACKET, conversionFactor: 50 },
          ],
        },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects another company's unit", async () => {
    mockPrisma.unit.count.mockResolvedValue(0);
    await expect(
      service.create(
        context,
        { ...dto, units: [{ unitId: PACKET, conversionFactor: 100 }] },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('update replaces the list: units left out are removed', async () => {
    mockPrisma.product.findFirst.mockResolvedValue({
      id: 'p-1',
      baseUnitId: PIECE,
      warrantyMonths: null,
      warrantyType: null,
      productUnits: [{ unitId: PACKET }, { unitId: BOX }],
    });
    mockPrisma.unit.count.mockResolvedValue(1);

    await service.update(
      context,
      'p-1',
      { units: [{ unitId: PACKET, conversionFactor: 120 }] },
      actor,
    );

    expect(tx.productUnit.deleteMany).toHaveBeenCalledWith({
      where: { productId: 'p-1', unitId: { notIn: [PACKET] } },
    });
    expect(tx.productUnit.upsert).toHaveBeenCalledTimes(1);
  });

  it('an update that does not mention units leaves them alone', async () => {
    mockPrisma.product.findFirst.mockResolvedValue({
      id: 'p-1',
      baseUnitId: PIECE,
      warrantyMonths: null,
      warrantyType: null,
      productUnits: [{ unitId: PACKET }],
    });

    await service.update(context, 'p-1', { name: 'Screw M4' }, actor);

    expect(tx.productUnit.deleteMany).not.toHaveBeenCalled();
    expect(tx.productUnit.upsert).not.toHaveBeenCalled();
  });

  it('refuses to change the base unit while its units are still counted in the old one', async () => {
    mockPrisma.product.findFirst.mockResolvedValue({
      id: 'p-1',
      baseUnitId: PIECE,
      warrantyMonths: null,
      warrantyType: null,
      productUnits: [{ unitId: PACKET }],
    });

    await expect(
      service.update(context, 'p-1', { baseUnitId: BOX }, actor),
    ).rejects.toThrow(BadRequestException);
    expect(tx.product.update).not.toHaveBeenCalled();
  });
});
