import { Prisma } from '../generated/phase-1-prisma/client';
import type { PrismaService } from './prisma.service';

/**
 * Runs an interactive transaction and re-runs it when MySQL aborts it as a
 * deadlock victim.
 *
 * Why this exists: InnoDB takes a SHARED lock on the parent row for every
 * foreign-key check (inserting a purchase-order line S-locks the product, a
 * purchase order S-locks the supplier). Another transaction that updates those
 * same rows — receiving goods updates the product's average cost and the
 * supplier's payable — then deadlocks with it. PostgreSQL's FK checks use
 * KEY SHARE locks that don't conflict with such updates, which is why this
 * never happened before the move to MySQL. MySQL rolls the victim back
 * completely, so running the callback again from the start is safe.
 *
 * Only use it for callbacks that do nothing but database work through `tx`
 * (no e-mail, uploads or HTTP calls), because the callback may run twice.
 */
export async function runTransaction<T>(
  prisma: PrismaService,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: {
    maxWait?: number;
    timeout?: number;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
): Promise<T> {
  const maxAttempts = 8;
  // Prisma's default (5 s) is too short when several branches sell at once:
  // a transaction that waits on row locks can expire mid-way, and an expired
  // interactive transaction is unsafe (a statement already in flight was seen
  // to land outside it). Give business transactions room instead.
  const txOptions = { maxWait: 10_000, timeout: 30_000, ...options };
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(fn, txOptions);
    } catch (error) {
      if (attempt >= maxAttempts || !isDeadlock(error)) throw error;
      // Small random back-off so the two transactions don't collide again.
      await new Promise((resolve) =>
        setTimeout(resolve, 20 + Math.random() * 50 * attempt),
      );
    }
  }
}

/** True for a MySQL deadlock (1213) as reported by Prisma's driver adapter. */
export function isDeadlock(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === 'P2034') return true; // "write conflict or a deadlock"
  const cause = (
    error.meta as
      { driverAdapterError?: { cause?: { originalCode?: string } } } | undefined
  )?.driverAdapterError?.cause;
  return cause?.originalCode === '1213';
}
