import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  ProductStatus,
  WarrantyType,
} from 'src/generated/phase-1-prisma/enums';

/**
 * A shop can realistically have hundreds of Products — the only Master
 * Data list that gets real pagination (backend Phase 6's own precedent:
 * {success, data, pagination:{page,limit,total,totalPages}}). Every other
 * Master Data entity stays unpaginated (Location/Category/Unit/Customer/
 * Supplier row counts are far smaller in practice).
 */
export class ListProductsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;

  /** POS-facing product lookup (Frontend Phase 3) — matched against name/sku/barcode, case-insensitive. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

/** POS barcode-scan lookup (`GET .../products/barcode-lookup?code=...`) — an exact-match query, never the fuzzy `search` above. */
export class LookupProductByBarcodeQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;
}

export class CreateProductDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  sku!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsUUID()
  baseUnitId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'costPrice must have maximum 4 decimal places' },
  )
  @Min(0, { message: 'costPrice cannot be negative' })
  costPrice?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'salePrice must have maximum 4 decimal places' },
  )
  @Min(0, { message: 'salePrice cannot be negative' })
  salePrice?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'reorderLevel must have maximum 4 decimal places' },
  )
  @Min(0, { message: 'reorderLevel cannot be negative' })
  reorderLevel?: number;

  @IsOptional()
  @IsBoolean()
  sellByWeight?: boolean;

  /** Default warranty/guarantee length in months, copied onto each sale line. Omit or 0 = no warranty. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  warrantyMonths?: number | null;

  /** Label used on the receipt. Defaults to WARRANTY when `warrantyMonths` > 0 and this is omitted. */
  @IsOptional()
  @IsEnum(WarrantyType)
  warrantyType?: WarrantyType | null;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  baseUnitId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'costPrice must have maximum 4 decimal places' },
  )
  @Min(0, { message: 'costPrice cannot be negative' })
  costPrice?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'salePrice must have maximum 4 decimal places' },
  )
  @Min(0, { message: 'salePrice cannot be negative' })
  salePrice?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'reorderLevel must have maximum 4 decimal places' },
  )
  @Min(0, { message: 'reorderLevel cannot be negative' })
  reorderLevel?: number;

  @IsOptional()
  @IsBoolean()
  sellByWeight?: boolean;

  /** Send `null` or 0 to remove the product's warranty. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  warrantyMonths?: number | null;

  @IsOptional()
  @IsEnum(WarrantyType)
  warrantyType?: WarrantyType | null;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;
}
