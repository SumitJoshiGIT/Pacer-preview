import { UserRole } from '../../user/interfaces/user.interface';

export class AddOrgMemberDto {
  userId: string;
  role: UserRole;
}
