import { PrismaService } from '../../prisma/prisma.service';
import { SetupStatusService } from './setup-status.service';

describe('SetupStatusService — SINGLE_COMPANY_MODE', () => {
  const mockPrisma = {
    subscription: { findFirst: jest.fn() },
    companyMemberRole: { findFirst: jest.fn() },
    location: { count: jest.fn() },
    unit: { count: jest.fn() },
    product: { count: jest.fn() },
  };
  const service = new SetupStatusService(mockPrisma as unknown as PrismaService);
  const context = { tenantId: 't', companyId: 'c', companyMemberId: 'm' } as any;
  const original = process.env.SINGLE_COMPANY_MODE;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.subscription.findFirst.mockResolvedValue(null); // no subscription at all
    mockPrisma.companyMemberRole.findFirst.mockResolvedValue({
      companyMemberId: 'm',
    });
    mockPrisma.location.count.mockResolvedValue(1);
    mockPrisma.unit.count.mockResolvedValue(1);
    mockPrisma.product.count.mockResolvedValue(1);
  });
  afterEach(() => {
    if (original === undefined) delete process.env.SINGLE_COMPANY_MODE;
    else process.env.SINGLE_COMPANY_MODE = original;
  });

  const subscriptionStep = (
    r: Awaited<ReturnType<SetupStatusService['getStatus']>>,
  ) => r.data.checks.find((c) => c.key === 'SUBSCRIPTION')!;

  it('ON: the subscription step counts as done and the checklist completes without any subscription', async () => {
    process.env.SINGLE_COMPANY_MODE = 'true';

    const result = await service.getStatus(context);

    expect(subscriptionStep(result).completed).toBe(true);
    expect(result.data.isComplete).toBe(true);
    expect(mockPrisma.subscription.findFirst).not.toHaveBeenCalled();
  });

  it('OFF: a company with no subscription is still reported as not ready', async () => {
    delete process.env.SINGLE_COMPANY_MODE;

    const result = await service.getStatus(context);

    expect(subscriptionStep(result).completed).toBe(false);
    expect(result.data.isComplete).toBe(false);
  });
});
