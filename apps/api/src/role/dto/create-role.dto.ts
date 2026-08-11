import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import type { RoleScope } from '../interfaces/role.interface';

const ROLE_SCOPES: RoleScope[] = ['org', 'project', 'team'];

export class CreateRoleDto {
  @IsIn(ROLE_SCOPES)
  scope: RoleScope;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;
}
