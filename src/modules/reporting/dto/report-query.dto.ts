import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

/** Sale Register / Purchase Register / Profit Report — date range is mandatory (see Phase 6 plan). */
export class DateRangeReportQueryDto {
  @IsDateString()
  dateFrom!: string;

  @IsDateString()
  dateTo!: string;

  @IsOptional()
  @IsUUID()
  locationId?: string;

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
}

/** Due-Payable Summary — point-in-time, no date range, no locationId (customers/suppliers aren't location-scoped). */
export class PaginationQueryDto {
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
}

/** Stock Report — point-in-time, no date range, optional Location and/or Product filter. */
export class StockReportQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  locationId?: string;

  /** Location-wise Stock Visibility micro-chunk — Product-primary view (all Locations for one Product). */
  @IsOptional()
  @IsUUID()
  productId?: string;

  /** Drill into one specific variant's stock across locations — independent of productId (a variantId already implies its parent product). */
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  belowReorderOnly?: boolean;
  /** Optional sales window: both or none. */
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}
