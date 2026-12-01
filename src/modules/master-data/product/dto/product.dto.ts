import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';
import {
  ProductStatus,
  WarrantyType,
} from 'src/generated/phase-1-prisma/enums';

/**
 * The product's shelf code in one branch. `binCode` is RACK-SHELF-BIN
 * (e.g. "A-2-3"); its format is checked by the service (see
 * bin-code.util.ts) so the error can name the branch. Empty / null removes
 * the code for that branch.
 */
export class ProductBinLocationInputDto {
  @IsUUID()
  locationId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  binCode?: string | null;
}

/**
 * A unit this product is also bought/sold in, with the product's own rate:
 * "1 Packet = 100 Piece". Prices are per ONE of this unit; leave them out to
 * use base price x conversionFactor.
 */
export class ProductUnitInputDto {
  @IsUUID()
  unitId!: string;

  /** How many base units one of this unit holds (e.g. 100). */
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'conversionFactor must have maximum 4 decimal places' },
  )
  @Min(0.0001, { message: 'conversionFactor must be greater than 0' })
  @Max(1_000_000)
  conversionFactor!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0, { message: 'salePrice cannot be negative' })
  salePrice?: number | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0, { message: 'wholesalePrice cannot be negative' })
  wholesalePrice?: number | null;
}

/** Shelf codes per branch, on create and on update (only the listed branches change). */
class WithBinLocations {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ProductBinLocationInputDto)
  binLocations?: ProductBinLocationInputDto[];

  /**
   * The product's other units. When sent, it REPLACES the whole list (an
   * omitted unit is removed); leave it out to keep the units as they are.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductUnitInputDto)
  units?: ProductUnitInputDto[];

  /** Base-unit price for WHOLESALE customers; null removes it. */
  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 4 },
    { message: 'wholesalePrice must have maximum 4 decimal places' },
  )
  @Min(0, { message: 'wholesalePrice cannot be negative' })
  wholesalePrice?: number | null;
}

/** GET /products/bin-check — is this code valid, and who else is in that bin? */
export class CheckBinCodeQueryDto {
  @IsUUID()
  locationId!: string;

  @IsString()
  @MaxLength(20)
  code!: string;

  @IsOptional()
  @IsUUID()
  excludeProductId?: string;
}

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

  /** When set, each product carries `binCode`: its shelf code in this branch (POS search). */
  @IsOptional()
  @IsUUID()
  binLocationId?: string;
}

/** POS barcode-scan lookup (`GET .../products/barcode-lookup?code=...`) — an exact-match query, never the fuzzy `search` above. */
export class LookupProductByBarcodeQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;
}

export class CreateProductDto extends WithBinLocations {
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

export class UpdateProductDto extends WithBinLocations {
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
