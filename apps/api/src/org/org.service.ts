import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { AddOrgMemberDto } from './dto/add-org-member.dto';
import { CreateOrgDto } from './dto/create-org.dto';
import { UpdateOrgDto } from './dto/update-org.dto';
import { Org, OrgMember } from './interfaces/org.interface';

@Injectable()
export class OrgService {
  create(_dto: CreateOrgDto): Promise<Org> {
    throw new NotImplementedException();
  }

  findAll(_query: PaginationQueryDto): Promise<PaginatedResult<Org>> {
    throw new NotImplementedException();
  }

  findOne(_orgId: string): Promise<Org> {
    throw new NotImplementedException();
  }

  update(_orgId: string, _dto: UpdateOrgDto): Promise<Org> {
    throw new NotImplementedException();
  }

  remove(_orgId: string): Promise<void> {
    throw new NotImplementedException();
  }

  listMembers(_orgId: string): Promise<OrgMember[]> {
    throw new NotImplementedException();
  }

  addMember(_orgId: string, _dto: AddOrgMemberDto): Promise<OrgMember> {
    throw new NotImplementedException();
  }

  removeMember(_orgId: string, _userId: string): Promise<void> {
    throw new NotImplementedException();
  }
}
