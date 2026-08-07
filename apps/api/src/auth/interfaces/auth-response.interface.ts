import { User } from '../../user/interfaces/user.interface';

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}
