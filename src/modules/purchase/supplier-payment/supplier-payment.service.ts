import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import { SupplierLedgerEntryType } from 'src/generated/phase-1-prisma/enums';
import { PrismaService } from '../../../prisma/prisma.service';
import type { CompanyContext } from '../../../common/types/company-context.type';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.type';
import { RecordSupplierPaymentDto } from './dto/supplier-payment.dto';

@Injectable()
export class SupplierPaymentService {
  constructor(private readonly prisma: PrismaService) {}

  async list(context: CompanyContext, supplierId?: string) {
    const entries = await this.prisma.supplierPayableLedger.findMany({
      where: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        ...(supplierId ? { supplierId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return { success: true, count: entries.length, data: entries };
  }

  async recordPayment(
    context: CompanyContext,
    dto: RecordSupplierPaymentDto,
    actor: AuthenticatedUser,
  ) {
    const supplier = await this.prisma.supplier.findFirst({
      where: {
        id: dto.supplierId,
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true, payableBalance: true },
    });
    if (!supplier) throw new NotFoundException('Supplier was not found');

    const entry = await this.prisma.$transaction(async (tx) => {
      // A payment can only settle what is actually owed. The
      // `payableBalance >= amount` condition is part of the UPDATE itself, so
      // two simultaneous payments can't both pass and drive it negative.
      const settled = await tx.supplier.updateMany({
        where: {
          id: dto.supplierId,
          tenantId: context.tenantId,
          companyId: context.companyId,
          payableBalance: { gte: dto.amount },
        },
        data: { payableBalance: { decrement: dto.amount } },
      });
      if (settled.count === 0) {
        throw new BadRequestException(
          `PAYMENT_EXCEEDS_PAYABLE: payment ${dto.amount} is more than the amount owed to this supplier (${supplier.payableBalance.toString()})`,
        );
      }

      const created = await tx.supplierPayableLedger.create({
        data: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          supplierId: dto.supplierId,
          entryType: SupplierLedgerEntryType.PAYMENT,
          amount: dto.amount,
          note: dto.note?.trim(),
          actorUserId: actor.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          actorUserId: actor.userId,
          actorType: 'COMPANY_MEMBER',
          action: 'SUPPLIER_PAYMENT_RECORDED',
          entityType: 'SupplierPayableLedger',
          entityId: created.id,
          afterData: created,
        },
      });

      return created;
    });

    return { success: true, data: entry };
  }
}
