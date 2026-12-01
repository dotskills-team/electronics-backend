import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  CustomerStatus,
  CustomerType,
} from 'src/generated/phase-1-prisma/enums';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export class CreateCustomerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  address?: string;

  @IsOptional()
  @IsEnum(CustomerType)
  customerType?: CustomerType;
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  address?: string;

  @IsOptional()
  @IsEnum(CustomerType)
  customerType?: CustomerType;

  @IsOptional()
  @IsEnum(CustomerStatus)
  status?: CustomerStatus;
}

/**
 * `GET /customers` is always paginated: the list grows with the business
 * (a shop easily reaches tens of thousands of customers), so returning every
 * row made the POS customer picker download megabytes on each load.
 */
export class ListCustomersQueryDto extends PaginationQueryDto {
  /** Matches name, phone or email (case-insensitive, anywhere in the text). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
