import { IsInt, IsObject, IsOptional, IsString, Min } from 'class-validator';

export class CreateRazorpayOrderDto {
  @IsInt()
  @Min(100)
  amount: number;

  @IsString()
  currency: string;

  @IsString()
  receipt: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsObject()
  notes?: Record<string, string>;

  @IsOptional()
  @IsString()
  customerId?: string;
}
