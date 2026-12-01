import { Prisma } from 'src/generated/phase-1-prisma/client';

/**
 * The price of ONE of a sale line's unit — the single rule both the server
 * (SaleService) and the POS cart (frontend features/pos/lib/unit-pricing.ts,
 * an exact mirror) follow, so the cart total always equals the sale total.
 *
 *   base unit:     retail = base salePrice
 *                  wholesale = base wholesalePrice, else retail
 *   other unit:    retail = the product unit's salePrice,
 *                           else base salePrice x factor
 *                  wholesale = the product unit's wholesalePrice,
 *                              else base wholesalePrice x factor,
 *                              else that unit's retail price
 *
 * Variant lines use the variant's own price as the base and ignore the
 * product-unit / wholesale prices (those are set per product, not per
 * variant), so a variant is always priced variantPrice x factor.
 */
export interface UnitPriceInput {
  baseSalePrice: Prisma.Decimal;
  baseWholesalePrice: Prisma.Decimal | null;
  factor: Prisma.Decimal;
  isBaseUnit: boolean;
  unitSalePrice: Prisma.Decimal | null;
  unitWholesalePrice: Prisma.Decimal | null;
  isVariant: boolean;
  wholesale: boolean;
}

export function unitPrice(input: UnitPriceInput): Prisma.Decimal {
  const { baseSalePrice, factor } = input;
  if (input.isVariant) return baseSalePrice.times(factor);

  if (input.isBaseUnit) {
    if (input.wholesale && input.baseWholesalePrice !== null) {
      return input.baseWholesalePrice;
    }
    return baseSalePrice;
  }

  const retail = input.unitSalePrice ?? baseSalePrice.times(factor);
  if (!input.wholesale) return retail;
  if (input.unitWholesalePrice !== null) return input.unitWholesalePrice;
  if (input.baseWholesalePrice !== null) {
    return input.baseWholesalePrice.times(factor);
  }
  return retail;
}
