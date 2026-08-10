import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class QueryRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question: string;
}
