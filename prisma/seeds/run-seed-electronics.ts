/**
 * Stand-alone runner:  npm run db:seed-electronics
 * Seeds (only) the Electronics demo company into the database in DATABASE_URL.
 * Safe to run repeatedly — it does nothing if the company already exists.
 * Run `npx prisma db seed` first on an empty database (industries, permissions and plans must exist).
 */
import 'dotenv/config';

import { createMySqlAdapter } from '../../src/prisma/mysql-adapter';

import { PrismaClient } from '../../src/generated/phase-1-prisma/client';
import { readElectronicsSeedConfig, seedElectronicsCompany } from './seed-electronics-company';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is missing');

const prisma = new PrismaClient({ adapter: createMySqlAdapter(databaseUrl) });

async function main() {
  // Running this command is an explicit request, so the opt-in flag is not required here.
  const config = readElectronicsSeedConfig({ ...process.env, SEED_ELECTRONICS_COMPANY: 'true' });
  const result = await seedElectronicsCompany(prisma, { config });
  console.log(result.summary);
  if (result.created) console.log(`Owner login: ${result.ownerEmail}`);
}

main()
  .catch((error: unknown) => {
    console.error('Electronics seed failed (nothing was written):', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
