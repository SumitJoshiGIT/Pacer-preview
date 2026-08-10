import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import type { UserRole } from '../../user/interfaces/user.interface';
import { ORG_ROLES } from '../../org/dto/org-role.constants';

export class CreateOrgInvitationDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsIn(ORG_ROLES)
  role: UserRole;
}
