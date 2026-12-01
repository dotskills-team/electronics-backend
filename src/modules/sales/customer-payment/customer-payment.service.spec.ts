import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { Prisma } from '../../../generated/phase-1-prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CustomerPaymentService } from './customer-payment.service';

describe('CustomerPaymentService.recordPayment', () => {
  let service: CustomerPaymentService;

  const mockTx = {
    customer: { updateMany: jest.fn() },
    customerDueLedger: { create: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const mockPrisma = {
    customer: { findFirst: jest.fn() },
    $transaction: jest.fn((fn: any) => fn(mockTx)),
  };

  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;
  const actor = { userId: 'user-1' } as any;
  const dto = { customerId: 'customer-1', amount: 500, note: 'part payment' };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomerPaymentService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(CustomerPaymentService);

    mockPrisma.customer.findFirst.mockResolvedValue({
      id: 'customer-1',
      dueBalance: new Prisma.Decimal(1000),
    });
    mockTx.customer.updateMany.mockResolvedValue({ count: 1 });
    mockTx.customerDueLedger.create.mockResolvedValue({ id: 'ledger-1' });
  });

  it('records a payment up to the outstanding due', async () => {
    await expect(
      service.recordPayment(context, dto, actor),
    ).resolves.toMatchObject({ success: true });
    expect(mockTx.customerDueLedger.create).toHaveBeenCalledTimes(1);
  });

  it('applies the "dueBalance >= amount" condition inside the same UPDATE (atomic, race-safe)', async () => {
    await service.recordPayment(context, dto, actor);

    expect(mockTx.customer.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: 'customer-1',
        tenantId: 'tenant-1',
        companyId: 'company-1',
        dueBalance: { gte: 500 },
      }),
      data: { dueBalance: { decrement: 500 } },
    });
  });

  it('rejects a payment larger than the due, and writes no ledger row or audit log', async () => {
    mockTx.customer.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.recordPayment(context, { ...dto, amount: 10_000_000 }, actor),
    ).rejects.toThrow(/PAYMENT_EXCEEDS_DUE.*1000/);
    expect(mockTx.customerDueLedger.create).not.toHaveBeenCalled();
    expect(mockTx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects any payment from a customer who owes nothing', async () => {
    mockPrisma.customer.findFirst.mockResolvedValue({
      id: 'customer-1',
      dueBalance: new Prisma.Decimal(0),
    });
    mockTx.customer.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.recordPayment(context, { ...dto, amount: 1 }, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it('still 404s for a customer that is not in this company', async () => {
    mockPrisma.customer.findFirst.mockResolvedValue(null);

    await expect(service.recordPayment(context, dto, actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(mockTx.customer.updateMany).not.toHaveBeenCalled();
  });
});
