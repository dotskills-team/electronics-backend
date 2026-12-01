import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { Prisma } from '../../generated/phase-1-prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { LocationAccessService } from '../../common/services/location-access.service';
import { SaleRegisterService } from './sale-register.service';

describe('SaleRegisterService', () => {
  let service: SaleRegisterService;

  // Raw queries are told apart by the table they read (see getSaleRegister).
  const raw = {
    completed: { n: 0, total: '0' },
    others: { n: 0 },
    payments: [] as { method: string; amount: string }[],
  };
  const sqlOf = (q: Prisma.Sql) => q.sql;
  const mockPrisma: any = {
    sale: { findMany: jest.fn() },
    $queryRaw: jest.fn((q: Prisma.Sql) => {
      const text = sqlOf(q);
      if (text.includes('sales_daily_payment_summary'))
        return Promise.resolve(raw.payments);
      if (text.includes("IN ('VOIDED', 'NEEDS_REVIEW')"))
        return Promise.resolve([raw.others]);
      return Promise.resolve([raw.completed]);
    }),
  };
  const rawCalls = () =>
    mockPrisma.$queryRaw.mock.calls.map((c: [Prisma.Sql]) => c[0]);

  const mockLocationAccessService = {
    assertHasLocationAccess: jest.fn().mockResolvedValue(undefined),
    getAssignedLocationIds: jest.fn().mockResolvedValue('ALL'),
  };

  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockLocationAccessService.assertHasLocationAccess.mockResolvedValue(
      undefined,
    );
    mockLocationAccessService.getAssignedLocationIds.mockResolvedValue('ALL');

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SaleRegisterService,
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: LocationAccessService,
          useValue: mockLocationAccessService,
        },
      ],
    }).compile();

    service = module.get(SaleRegisterService);

    mockPrisma.sale.findMany.mockResolvedValue([]);
    raw.completed = { n: 0, total: '0' };
    raw.others = { n: 0 };
    raw.payments = [];
  });

  it('rejects a missing/invalid date range with BadRequestException', async () => {
    await expect(
      service.getSaleRegister(context, {
        dateFrom: 'not-a-date',
        dateTo: '2026-01-31',
      } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects dateFrom after dateTo', async () => {
    await expect(
      service.getSaleRegister(context, {
        dateFrom: '2026-02-01',
        dateTo: '2026-01-01',
      } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('scopes the listing and summary queries by tenantId/companyId/saleDate range, and filters the summary to COMPLETED only', async () => {
    await service.getSaleRegister(context, {
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      page: 1,
      limit: 50,
    });

    const listCall = mockPrisma.sale.findMany.mock.calls[0][0];
    expect(listCall.where).toEqual(
      expect.objectContaining({
        tenantId: 'tenant-1',
        companyId: 'company-1',
        saleDate: expect.any(Object),
      }),
    );

    // Totals come from the daily summary (COMPLETED sales only) and are
    // scoped to this tenant/company.
    const summaryQueries = rawCalls().filter((q: Prisma.Sql) =>
      sqlOf(q).includes('sales_daily_summary'),
    );
    expect(summaryQueries).toHaveLength(1);
    expect(sqlOf(summaryQueries[0])).toContain("s.status = 'COMPLETED'");
    for (const q of rawCalls()) {
      expect(q.values).toEqual(
        expect.arrayContaining(['tenant-1', 'company-1']),
      );
    }
  });

  it('applies the optional locationId filter to both listing and summary', async () => {
    await service.getSaleRegister(context, {
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      locationId: 'loc-1',
    });

    expect(mockPrisma.sale.findMany.mock.calls[0][0].where.locationId).toBe(
      'loc-1',
    );
    for (const q of rawCalls()) {
      expect(q.values).toContain('loc-1');
    }
  });

  describe('Location-Based Access Control', () => {
    it('checks Location access when an explicit locationId is given', async () => {
      await service.getSaleRegister(context, {
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        locationId: 'loc-1',
      });

      expect(
        mockLocationAccessService.assertHasLocationAccess,
      ).toHaveBeenCalledWith(context, 'loc-1');
    });

    it('propagates ForbiddenException for an unassigned explicit locationId', async () => {
      mockLocationAccessService.assertHasLocationAccess.mockRejectedValueOnce(
        new ForbiddenException('You do not have access to this location'),
      );

      await expect(
        service.getSaleRegister(context, {
          dateFrom: '2026-01-01',
          dateTo: '2026-01-31',
          locationId: 'unassigned-loc',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.sale.findMany).not.toHaveBeenCalled();
    });

    it('implicitly scopes to the assigned-locations set when no locationId is given and the actor is not LOCATION_ACCESS_ALL', async () => {
      mockLocationAccessService.getAssignedLocationIds.mockResolvedValue([
        'loc-1',
        'loc-2',
      ]);

      await service.getSaleRegister(context, {
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
      });

      expect(
        mockPrisma.sale.findMany.mock.calls[0][0].where.locationId,
      ).toEqual({ in: ['loc-1', 'loc-2'] });
    });

    it('applies no location filter when the actor holds LOCATION_ACCESS_ALL and no locationId was given', async () => {
      await service.getSaleRegister(context, {
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
      });

      expect(
        mockPrisma.sale.findMany.mock.calls[0][0].where.locationId,
      ).toBeUndefined();
    });
  });

  it('returns pagination metadata from completed (summary) + non-completed counts', async () => {
    raw.completed = { n: 100, total: '5000' };
    raw.others = { n: 25 };

    const result = await service.getSaleRegister(context, {
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      page: 2,
      limit: 50,
    });

    expect(result.pagination).toEqual({
      page: 2,
      limit: 50,
      total: 125,
      totalPages: 3,
    });
  });

  it('surfaces the completed totals and the payment-method breakdown', async () => {
    raw.completed = { n: 3, total: '580' };
    raw.payments = [
      { method: 'CASH', amount: '500' },
      { method: 'DUE', amount: '80' },
    ];

    const result = await service.getSaleRegister(context, {
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
    });

    expect(result.summary.completedSalesCount).toBe(3);
    expect(result.summary.totalRevenue).toEqual(new Prisma.Decimal(580));
    expect(result.summary.paymentBreakdown).toEqual([
      { method: 'CASH', amount: new Prisma.Decimal(500) },
      { method: 'DUE', amount: new Prisma.Decimal(80) },
    ]);
  });
});
