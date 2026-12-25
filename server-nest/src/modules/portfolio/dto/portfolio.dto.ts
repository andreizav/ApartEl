import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateGroupDto {
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class UpdateGroupDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsBoolean()
  expanded?: boolean;
}

export class CreateUnitDto {
  @IsString()
  @IsNotEmpty()
  groupId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  internalName?: string;

  @IsOptional()
  @IsString()
  officialAddress?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  basePrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cleaningFee?: number;

  @IsOptional()
  @IsString()
  wifiSsid?: string;

  @IsOptional()
  @IsString()
  wifiPassword?: string;

  @IsOptional()
  @IsString()
  accessCodes?: string;

  @IsOptional()
  @IsIn(['Active', 'Maintenance'])
  status?: string;

  @IsOptional()
  @IsString()
  assignedCleanerId?: string | null;

  @IsOptional()
  @IsString()
  airbnbListingId?: string;

  @IsOptional()
  @IsString()
  bookingListingId?: string;

  @IsOptional()
  @IsArray()
  photos?: unknown[];
}

export class UpdateUnitDto {
  @IsOptional()
  @IsString()
  groupId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  internalName?: string;

  @IsOptional()
  @IsString()
  officialAddress?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  basePrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cleaningFee?: number;

  @IsOptional()
  @IsString()
  wifiSsid?: string;

  @IsOptional()
  @IsString()
  wifiPassword?: string;

  @IsOptional()
  @IsString()
  accessCodes?: string;

  @IsOptional()
  @IsIn(['Active', 'Maintenance'])
  status?: string;

  @IsOptional()
  @IsString()
  assignedCleanerId?: string | null;

  @IsOptional()
  @IsString()
  airbnbListingId?: string;

  @IsOptional()
  @IsString()
  bookingListingId?: string;

  @IsOptional()
  @IsArray()
  photos?: unknown[];
}
