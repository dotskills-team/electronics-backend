import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { CompanyManagementService } from './company-management.service';

describe('CompanyManagementService.create — SINGLE_COMPANY_MODE', () => {
  const mockPrisma = {
    company: { count: jest.fn() },
    user: { findUnique: jest.fn() },
  };
  const service = new CompanyManagementService(
    mockPrisma as unknown as PrismaService,
  );
  const dto = {
    tenantId: 't',
    industryId: 'i',
    code: 'ACME',
    legalName: 'Acme',
  } as any;
  const original = process.env.SINGLE_COMPANY_MODE;

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    if (original === undefined) delete process.env.SINGLE_COMPANY_MODE;
    else process.env.SINGLE_COMPANY_MODE = original;
  });

  it('ON: refuses a second company and touches nothing else', async () => {
    process.env.SINGLE_COMPANY_MODE = 'true';
    mockPrisma.company.count.mockResolvedValue(1);

    await expect(service.create(dto, 'user-1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('ON: still allows the FIRST company (the installation must be able to start)', async () => {
    process.env.SINGLE_COMPANY_MODE = 'true';
    mockPrisma.company.count.mockResolvedValue(0);
    mockPrisma.user.findUnique.mockResolvedValue(null);

    // it gets past the limit check; it then fails on the missing creator, which is unrelated
    await expect(service.create(dto, 'user-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(mockPrisma.company.count).toHaveBeenCalled();
  });

  it('OFF: never even counts companies — multi-company behaviour is unchanged', async () => {
    delete process.env.SINGLE_COMPANY_MODE;
    mockPrisma.user.findUnique.mockResolvedValue(null);

    await expect(service.create(dto, 'user-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(mockPrisma.company.count).not.toHaveBeenCalled();
  });
});
