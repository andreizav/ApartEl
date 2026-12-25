import { IsBoolean, IsIn, IsNumber, IsOptional, IsString } from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(['USD', 'EUR', 'ILS', 'UAH'])
  defaultCurrency?: string;

  @IsOptional()
  @IsBoolean()
  autoDraft?: boolean;

  @IsOptional()
  @IsString()
  tgBotToken?: string;

  @IsOptional()
  @IsString()
  tgAdminGroupId?: string;

  @IsOptional()
  @IsString()
  aiApiKey?: string;

  @IsOptional()
  @IsString()
  aiSystemPrompt?: string;

  @IsOptional()
  @IsNumber()
  ragSensitivity?: number;

  @IsOptional()
  @IsString()
  waStatus?: string;
}

export class TestTelegramDto {
  @IsString()
  token!: string;

  @IsString()
  chatId!: string;
}
