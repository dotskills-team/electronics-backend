import { ExecutionContext, ForbiddenException } from '@nestjs/common';

import { SubscriptionStatus } from '../../generated/phase-1-prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { SubscriptionStatusGuard } from './subscription-status.guard';

describe('SubscriptionStatusGuard — SINGLE_COMPANY_MODE', () => {
  const mockPrisma = { subscription: { findFirst: jest.fn() } };
  const guard = new SubscriptionStatusGuard(
    mockPrisma as unknown as PrismaService,
  );
  const original = process.env.SINGLE_COMPANY_MODE;

  const ctx = (companyId?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          companyContext: companyId ? { companyId } : undefined,
        }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    if (original === undefined) delete process.env.SINGLE_COMPANY_MODE;
    else process.env.SINGLE_COMPANY_MODE = original;
  });

  describe('ON', () => {
    beforeEach(() => {
      process.env.SINGLE_COMPANY_MODE = 'true';
    });

    it.each([
      ['no subscription at all', null],
      [
        'an expired subscription',
        { status: SubscriptionStatus.EXPIRED, isComplimentary: false },
      ],
      [
        'a suspended subscription',
        { status: SubscriptionStatus.SUSPENDED, isComplimentary: false },
      ],
      [
        'a cancelled subscription',
        { status: SubscriptionStatus.CANCELLED, isComplimentary: false },
      ],
    ])('never blocks — %s', async (_name, subscription) => {
      mockPrisma.subscription.findFirst.mockResolvedValue(subscription);
      await expect(guard.canActivate(ctx('company-1'))).resolves.toBe(true);
    });

    it('does not even query the subscription table', async () => {
      await guard.canActivate(ctx('company-1'));
      expect(mockPrisma.subscription.findFirst).not.toHaveBeenCalled();
    });

    it('still requires a resolved company context (it only waives the subscription)', async () => {
      await expect(guard.canActivate(ctx(undefined))).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('OFF (the default SaaS behaviour is unchanged)', () => {
    beforeEach(() => {
      delete process.env.SINGLE_COMPANY_MODE;
    });

    it('still blocks a company with no subscription', async () => {
      mockPrisma.subscription.findFirst.mockResolvedValue(null);
      await expect(guard.canActivate(ctx('company-1'))).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('still blocks an expired subscription', async () => {
      mockPrisma.subscription.findFirst.mockResolvedValue({
        status: SubscriptionStatus.EXPIRED,
        isComplimentary: false,
      });
      await expect(guard.canActivate(ctx('company-1'))).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('still allows an ACTIVE subscription', async () => {
      mockPrisma.subscription.findFirst.mockResolvedValue({
        status: SubscriptionStatus.ACTIVE,
        isComplimentary: false,
      });
      await expect(guard.canActivate(ctx('company-1'))).resolves.toBe(true);
    });
  });
});
