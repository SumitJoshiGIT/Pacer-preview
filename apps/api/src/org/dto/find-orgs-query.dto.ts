import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class FindOrgsQueryDto extends PaginationQueryDto {
  // Matched ILIKE against name (OrgService.findAll).
  @IsOptional()
  @IsString()
  search?: string;
}
