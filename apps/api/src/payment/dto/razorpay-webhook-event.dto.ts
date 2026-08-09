import { IsArray, IsInt, IsObject, IsOptional, IsString } from 'class-validator';

export class RazorpayWebhookEventDto {
  @IsString()
  event: string;

  @IsArray()
  @IsString({ each: true })
  contains: string[];

  @IsInt()
  created_at: number;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  entity?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  account_id?: string;

  @IsOptional()
  @IsString()
  signature?: string;
}
