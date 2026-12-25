import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SendMessageDto {
  @IsString()
  @IsNotEmpty()
  recipientId!: string;

  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsOptional()
  @IsIn(['telegram', 'whatsapp', 'direct'])
  platform?: string;
}

export class SaveLocalMessageDto {
  @IsString()
  @IsNotEmpty()
  clientPhone!: string;

  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsOptional()
  @IsIn(['agent', 'client', 'staff', 'bot'])
  sender?: string;

  @IsOptional()
  @IsIn(['telegram', 'whatsapp', 'direct'])
  platform?: string;
}
