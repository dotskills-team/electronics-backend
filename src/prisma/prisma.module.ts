import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { ReportingPrismaService } from './reporting-prisma.service';

@Global()
@Module({
  providers: [PrismaService, ReportingPrismaService],
  exports: [PrismaService, ReportingPrismaService],
})
export class PrismaModule {}
