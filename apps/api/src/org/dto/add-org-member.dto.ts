import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import type { UserRole } from '../../user/interfaces/user.interface';

export const USER_ROLES: UserRole[] = ['admin', 'lead', 'developer'];

export class AddOrgMemberDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsIn(USER_ROLES)
  role: UserRole;
}
