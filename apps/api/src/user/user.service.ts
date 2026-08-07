import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './interfaces/user.interface';

@Injectable()
export class UserService {
  findMe(_userId: string): Promise<User> {
    throw new NotImplementedException();
  }

  updateMe(_userId: string, _dto: UpdateUserDto): Promise<User> {
    throw new NotImplementedException();
  }

  findAll(_query: PaginationQueryDto): Promise<PaginatedResult<User>> {
    throw new NotImplementedException();
  }

  findOne(_userId: string): Promise<User> {
    throw new NotImplementedException();
  }

  update(_userId: string, _dto: UpdateUserDto): Promise<User> {
    throw new NotImplementedException();
  }

  remove(_userId: string): Promise<void> {
    throw new NotImplementedException();
  }
}
