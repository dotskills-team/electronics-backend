import { CompanyStatus } from '../../generated/phase-1-prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { CompanyManagementService } from './company-management.service';

describe('CompanyManagementService — LIVE status in SINGLE_COMPANY_MODE', () => {
  const mockTx = {
    company: { create: jest.fn() },
    companySettings: { create: jest.fn() },
  };
  const mockPrisma = {
    user: { findUnique: jest.fn() },
    tenant: { findUnique: jest.fn() },
    industry: { findUnique: jest.fn() },
    company: {
      count: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    subscription: { findFirst: jest.fn() },
    $transaction: jest.fn((arg: any) =>
      typeof arg === 'function' ? arg(mockTx) : Promise.all(arg),
    ),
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

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.count.mockResolvedValue(0);
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
    mockPrisma.tenant.findUnique.mockResolvedValue({ id: 't' });
    mockPrisma.industry.findUnique.mockResolvedValue({
      id: 'i',
      status: 'ACTIVE',
    });
    mockPrisma.company.findFirst.mockResolvedValue(null);
    mockTx.company.create.mockResolvedValue({
      id: 'company-1',
      tenantId: 't',
    });
  });
  afterEach(() => {
    if (original === undefined) delete process.env.SINGLE_COMPANY_MODE;
    else process.env.SINGLE_COMPANY_MODE = original;
  });

  describe('create', () => {
    it('ON: the company is created LIVE with a go-live date (no subscription will ever activate it)', async () => {
      process.env.SINGLE_COMPANY_MODE = 'true';

      await service.create(dto, 'user-1');

      const data = mockTx.company.create.mock.calls[0][0].data;
      expect(data.status).toBe(CompanyStatus.LIVE);
      expect(data.goLiveAt).toBeInstanceOf(Date);
    });

    it('OFF: the company still starts as a draft (no status given, so the database default applies)', async () => {
      delete process.env.SINGLE_COMPANY_MODE;

      await service.create(dto, 'user-1');

      const data = mockTx.company.create.mock.calls[0][0].data;
      expect(data.status).toBeUndefined();
      expect(data.goLiveAt).toBeUndefined();
    });
  });

  describe('activate', () => {
    beforeEach(() => {
      mockPrisma.company.findUnique.mockResolvedValue({
        id: 'company-1',
        status: CompanyStatus.DRAFT,
      });
      mockPrisma.subscription.findFirst.mockResolvedValue(null);
      mockPrisma.company.update.mockResolvedValue({ id: 'company-1' });
    });

    it('ON: can be activated without any subscription', async () => {
      process.env.SINGLE_COMPANY_MODE = 'true';

      await expect(service.activate('company-1')).resolves.toBeDefined();
      expect(mockPrisma.company.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: CompanyStatus.LIVE }),
        }),
      );
    });

    it('OFF: still refuses to go LIVE without a paid or complimentary subscription', async () => {
      delete process.env.SINGLE_COMPANY_MODE;

      await expect(service.activate('company-1')).rejects.toThrow(
        /first subscription payment/,
      );
      expect(mockPrisma.company.update).not.toHaveBeenCalled();
    });
  });
});
