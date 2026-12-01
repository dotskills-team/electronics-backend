import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { Prisma } from '../../../generated/phase-1-prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SupplierPaymentService } from './supplier-payment.service';

describe('SupplierPaymentService.recordPayment', () => {
  let service: SupplierPaymentService;

  const mockTx = {
    supplier: { updateMany: jest.fn() },
    supplierPayableLedger: { create: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const mockPrisma = {
    supplier: { findFirst: jest.fn() },
    $transaction: jest.fn((fn: any) => fn(mockTx)),
  };

  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;
  const actor = { userId: 'user-1' } as any;
  const dto = { supplierId: 'supplier-1', amount: 5000, note: 'part payment' };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SupplierPaymentService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(SupplierPaymentService);

    mockPrisma.supplier.findFirst.mockResolvedValue({
      id: 'supplier-1',
      payableBalance: new Prisma.Decimal(20000),
    });
    mockTx.supplier.updateMany.mockResolvedValue({ count: 1 });
    mockTx.supplierPayableLedger.create.mockResolvedValue({ id: 'ledger-1' });
  });

  it('records a payment up to the amount owed', async () => {
    await expect(
      service.recordPayment(context, dto, actor),
    ).resolves.toMatchObject({ success: true });
    expect(mockTx.supplierPayableLedger.create).toHaveBeenCalledTimes(1);
  });

  it('applies the "payableBalance >= amount" condition inside the same UPDATE (atomic, race-safe)', async () => {
    await service.recordPayment(context, dto, actor);

    expect(mockTx.supplier.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: 'supplier-1',
        tenantId: 'tenant-1',
        companyId: 'company-1',
        payableBalance: { gte: 5000 },
      }),
      data: { payableBalance: { decrement: 5000 } },
    });
  });

  it('rejects a payment larger than what is owed, and writes no ledger row or audit log', async () => {
    mockTx.supplier.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.recordPayment(context, { ...dto, amount: 99_999_999 }, actor),
    ).rejects.toThrow(/PAYMENT_EXCEEDS_PAYABLE.*20000/);
    expect(mockTx.supplierPayableLedger.create).not.toHaveBeenCalled();
    expect(mockTx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects any payment to a supplier who is owed nothing', async () => {
    mockPrisma.supplier.findFirst.mockResolvedValue({
      id: 'supplier-1',
      payableBalance: new Prisma.Decimal(0),
    });
    mockTx.supplier.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.recordPayment(context, { ...dto, amount: 1 }, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it('still 404s for a supplier that is not in this company', async () => {
    mockPrisma.supplier.findFirst.mockResolvedValue(null);

    await expect(service.recordPayment(context, dto, actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(mockTx.supplier.updateMany).not.toHaveBeenCalled();
  });
});
