import { UserRole } from '../interfaces/user.interface';

export class UpdateUserDto {
  name?: string;
  email?: string;
  role?: UserRole;
}
