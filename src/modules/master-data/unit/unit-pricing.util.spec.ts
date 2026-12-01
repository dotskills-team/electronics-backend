import { Prisma } from 'src/generated/phase-1-prisma/client';
import { unitPrice, type UnitPriceInput } from './unit-pricing.util';

const D = (v: number | null) => (v === null ? null : new Prisma.Decimal(v));

// Screws: piece ৳2 retail / ৳1.6 wholesale; Packet = 100 pieces.
const base = (over: Partial<Record<string, unknown>>): UnitPriceInput => ({
  baseSalePrice: D(2)!,
  baseWholesalePrice: D(1.6),
  factor: D(1)!,
  isBaseUnit: true,
  unitSalePrice: null,
  unitWholesalePrice: null,
  isVariant: false,
  wholesale: false,
  ...(over as object),
});
const packet = (over: Partial<Record<string, unknown>> = {}) =>
  base({ factor: D(100), isBaseUnit: false, ...over });

describe('unitPrice', () => {
  it('base unit: retail and wholesale', () => {
    expect(unitPrice(base({})).toNumber()).toBe(2);
    expect(unitPrice(base({ wholesale: true })).toNumber()).toBe(1.6);
  });

  it('base unit, no wholesale price set: wholesale customer pays retail', () => {
    expect(
      unitPrice(base({ wholesale: true, baseWholesalePrice: null })).toNumber(),
    ).toBe(2);
  });

  it('other unit with its own prices uses them (packet ৳170 / ৳150)', () => {
    const p = { unitSalePrice: D(170), unitWholesalePrice: D(150) };
    expect(unitPrice(packet(p)).toNumber()).toBe(170);
    expect(unitPrice(packet({ ...p, wholesale: true })).toNumber()).toBe(150);
  });

  it('other unit without its own prices: base x factor', () => {
    expect(unitPrice(packet()).toNumber()).toBe(200);
    expect(unitPrice(packet({ wholesale: true })).toNumber()).toBe(160);
  });

  it('other unit with only a retail price, no wholesale anywhere: wholesale pays that retail', () => {
    expect(
      unitPrice(
        packet({
          unitSalePrice: D(170),
          baseWholesalePrice: null,
          wholesale: true,
        }),
      ).toNumber(),
    ).toBe(170);
  });

  it('variant lines ignore product-unit and wholesale prices', () => {
    expect(
      unitPrice(
        packet({
          isVariant: true,
          baseSalePrice: D(3),
          unitSalePrice: D(170),
          wholesale: true,
        }),
      ).toNumber(),
    ).toBe(300);
  });
});
