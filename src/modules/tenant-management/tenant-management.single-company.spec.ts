import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { TenantManagementService } from './tenant-management.service';

describe('TenantManagementService.create — SINGLE_COMPANY_MODE', () => {
  const mockPrisma = { tenant: { count: jest.fn() } };
  const service = new TenantManagementService(
    mockPrisma as unknown as PrismaService,
  );
  const original = process.env.SINGLE_COMPANY_MODE;

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    if (original === undefined) delete process.env.SINGLE_COMPANY_MODE;
    else process.env.SINGLE_COMPANY_MODE = original;
  });

  it('ON: refuses a second tenant', async () => {
    process.env.SINGLE_COMPANY_MODE = 'true';
    mockPrisma.tenant.count.mockResolvedValue(1);

    await expect(
      service.create({ name: 'Another Co' }, 'user-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('ON: allows the first tenant (it passes the limit check)', async () => {
    process.env.SINGLE_COMPANY_MODE = 'true';
    mockPrisma.tenant.count.mockResolvedValue(0);

    // a blank name is rejected by the NEXT validation, which proves the limit check was passed
    await expect(service.create({ name: '   ' }, 'user-1')).rejects.toThrow(
      BadRequestException,
    );
    expect(mockPrisma.tenant.count).toHaveBeenCalled();
  });

  it('OFF: never counts tenants — multi-company behaviour is unchanged', async () => {
    delete process.env.SINGLE_COMPANY_MODE;

    await expect(service.create({ name: '   ' }, 'user-1')).rejects.toThrow(
      BadRequestException,
    );
    expect(mockPrisma.tenant.count).not.toHaveBeenCalled();
  });
});
