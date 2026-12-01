import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Only the Location the cashier is currently selling from — stock is per-Location, never company-wide, on the POS screen. */
export class PosLocationQueryDto {
  @IsUUID()
  locationId!: string;
}

export class PosStockQueryDto extends PosLocationQueryDto {
  /** true = only items below their reorder level (the "Low stock" list). */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  lowOnly?: boolean;

  /** Matches product name, SKU or barcode, case-insensitive. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  /** A POS dialog shows a screenful at a time — far smaller than the reports' 200. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 30;
}

export class PosTopSellingQueryDto extends PosLocationQueryDto {
  @IsDateString()
  dateFrom!: string;

  @IsDateString()
  dateTo!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;
}

/** POS quick picks: the branch's best sellers shown under the search box. */
export class PosQuickPicksQueryDto extends PosLocationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  limit?: number = 12;
}
