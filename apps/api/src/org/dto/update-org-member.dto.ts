import { IsIn } from 'class-validator';
import type { UserRole } from '../../user/interfaces/user.interface';
import { USER_ROLES } from './add-org-member.dto';

export class UpdateOrgMemberDto {
  @IsIn(USER_ROLES)
  role: UserRole;
}
