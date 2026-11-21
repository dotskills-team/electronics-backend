import { WarrantyType } from 'src/generated/phase-1-prisma/enums';
import { resolveLineWarranty } from './sale.service';

const soldAt = new Date('2026-11-19T10:00:00.000Z');
const noWarrantyProduct = { warrantyMonths: null, warrantyType: null };
const phoneProduct = {
  warrantyMonths: 12,
  warrantyType: WarrantyType.WARRANTY,
};

describe('resolveLineWarranty', () => {
  it('uses the product default when the line has no override', () => {
    const result = resolveLineWarranty({}, phoneProduct, soldAt);
    expect(result.warrantyMonths).toBe(12);
    expect(result.warrantyType).toBe(WarrantyType.WARRANTY);
    expect(result.warrantyExpiresAt?.toISOString()).toBe(
      '2027-11-19T10:00:00.000Z',
    );
  });

  it('stores nothing when neither the line nor the product has a warranty', () => {
    expect(resolveLineWarranty({}, noWarrantyProduct, soldAt)).toEqual({
      warrantyMonths: null,
      warrantyType: null,
      warrantyExpiresAt: null,
    });
  });

  it('lets a line override the months and the label', () => {
    const result = resolveLineWarranty(
      { warrantyMonths: 6, warrantyType: WarrantyType.GUARANTEE },
      phoneProduct,
      soldAt,
    );
    expect(result.warrantyMonths).toBe(6);
    expect(result.warrantyType).toBe(WarrantyType.GUARANTEE);
    expect(result.warrantyExpiresAt?.toISOString()).toBe(
      '2027-05-19T10:00:00.000Z',
    );
  });

  it('lets a line sell with no warranty even when the product has one (months = 0)', () => {
    expect(
      resolveLineWarranty({ warrantyMonths: 0 }, phoneProduct, soldAt),
    ).toEqual({
      warrantyMonths: null,
      warrantyType: null,
      warrantyExpiresAt: null,
    });
  });

  it('adds a line-level warranty to a product that has none, defaulting the label to WARRANTY', () => {
    const result = resolveLineWarranty(
      { warrantyMonths: 3 },
      noWarrantyProduct,
      soldAt,
    );
    expect(result.warrantyType).toBe(WarrantyType.WARRANTY);
    expect(result.warrantyExpiresAt?.toISOString()).toBe(
      '2027-02-19T10:00:00.000Z',
    );
  });

  it('does not mutate the sale timestamp', () => {
    resolveLineWarranty({}, phoneProduct, soldAt);
    expect(soldAt.toISOString()).toBe('2026-11-19T10:00:00.000Z');
  });
});
