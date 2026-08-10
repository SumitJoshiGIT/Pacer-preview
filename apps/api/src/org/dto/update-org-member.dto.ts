import { IsIn } from 'class-validator';
import type { UserRole } from '../../user/interfaces/user.interface';
import { ORG_ROLES } from './org-role.constants';

export class UpdateOrgMemberDto {
  @IsIn(ORG_ROLES)
  role: UserRole;
}
