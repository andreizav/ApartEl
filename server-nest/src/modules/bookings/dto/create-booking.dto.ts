import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export const BOOKING_SOURCES = [
  'airbnb',
  'booking',
  'expedia',
  'direct',
  'blocked',
] as const;

export const BOOKING_STATUSES = [
  'confirmed',
  'pending',
  'checked_in',
  'checked_out',
  'cancelled',
] as const;

export class CreateBookingDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsNotEmpty()
  @IsString()
  unitId!: string;

  @IsNotEmpty()
  @IsISO8601()
  startDate!: string;

  @IsNotEmpty()
  @IsISO8601()
  endDate!: string;

  @IsOptional()
  @IsString()
  guestName?: string;

  @IsOptional()
  @IsString()
  guestPhone?: string | null;

  @IsOptional()
  @IsIn(BOOKING_SOURCES)
  source?: string;

  @IsOptional()
  @IsIn(BOOKING_STATUSES)
  status?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  @IsOptional()
  @IsString()
  assignedCleanerId?: string | null;

  @IsOptional()
  @IsString()
  description?: string | null;
}

export class UpdateBookingDto {
  @IsOptional()
  @IsString()
  unitId?: string;

  @IsOptional()
  @IsISO8601()
  startDate?: string;

  @IsOptional()
  @IsISO8601()
  endDate?: string;

  @IsOptional()
  @IsString()
  guestName?: string;

  @IsOptional()
  @IsString()
  guestPhone?: string | null;

  @IsOptional()
  @IsIn(BOOKING_SOURCES)
  source?: string;

  @IsOptional()
  @IsIn(BOOKING_STATUSES)
  status?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsString()
  assignedCleanerId?: string | null;

  @IsOptional()
  @IsString()
  description?: string | null;
}
