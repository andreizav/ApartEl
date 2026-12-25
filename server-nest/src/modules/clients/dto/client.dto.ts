import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class CreateClientDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsNotEmpty()
  @IsString()
  phoneNumber!: string;

  @IsNotEmpty()
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  avatar?: string;

  @IsOptional()
  @IsIn(['whatsapp', 'telegram', 'direct'])
  platform?: string;

  @IsOptional()
  @IsString()
  platformId?: string;

  @IsOptional()
  @IsIn(['New', 'Replied', 'Archived'])
  status?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  unreadCount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  previousBookings?: number;
}

export class UpdateClientDto {
  @IsOptional()
  @IsString()
  phoneNumber?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  avatar?: string;

  @IsOptional()
  @IsIn(['whatsapp', 'telegram', 'direct'])
  platform?: string;

  @IsOptional()
  @IsString()
  platformId?: string;

  @IsOptional()
  @IsIn(['New', 'Replied', 'Archived'])
  status?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  unreadCount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  previousBookings?: number;
}
