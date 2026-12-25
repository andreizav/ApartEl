import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateTransactionDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsISO8601()
  date!: string;

  @IsOptional()
  @IsString()
  property?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  subCategory?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsIn(['USD', 'EUR', 'ILS', 'UAH'])
  currency?: string;

  @IsIn(['income', 'expense'])
  type!: 'income' | 'expense';

  @IsOptional()
  @IsString()
  unitId?: string | null;

  @IsOptional()
  @IsString()
  bookingId?: string | null;
}

export class UpdateTransactionDto {
  @IsOptional()
  @IsISO8601()
  date?: string;

  @IsOptional()
  @IsString()
  property?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  subCategory?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsIn(['USD', 'EUR', 'ILS', 'UAH'])
  currency?: string;

  @IsOptional()
  @IsIn(['income', 'expense'])
  type?: 'income' | 'expense';

  @IsOptional()
  @IsString()
  unitId?: string | null;

  @IsOptional()
  @IsString()
  bookingId?: string | null;
}

export class CategoryDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsIn(['income', 'expense'])
  type!: 'income' | 'expense';
}

export class CreateSubCategoryDto {
  @IsString()
  @IsNotEmpty()
  categoryId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class UpdateSubCategoryDto {
  @IsString()
  @IsNotEmpty()
  name!: string;
}
