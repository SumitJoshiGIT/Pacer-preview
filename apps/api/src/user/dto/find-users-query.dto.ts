import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class FindUsersQueryDto extends PaginationQueryDto {
  // Matched ILIKE against name, email, and handle (UserService.findAll) —
  // handle is the one meant for exact "search by unique id" lookups, name/
  // email are there so the same box still works for a fuzzier by-name search.
  @IsOptional()
  @IsString()
  search?: string;
}
