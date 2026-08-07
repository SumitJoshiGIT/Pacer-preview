import { Injectable, NotImplementedException } from '@nestjs/common';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { AuthResponse } from './interfaces/auth-response.interface';

@Injectable()
export class AuthService {
  register(_dto: RegisterDto): Promise<AuthResponse> {
    throw new NotImplementedException();
  }

  login(_dto: LoginDto): Promise<AuthResponse> {
    throw new NotImplementedException();
  }

  refresh(_dto: RefreshTokenDto): Promise<AuthResponse> {
    throw new NotImplementedException();
  }

  logout(_userId: string): Promise<void> {
    throw new NotImplementedException();
  }

  getGoogleAuthUrl(): string {
    throw new NotImplementedException();
  }

  handleGoogleCallback(
    _code: string,
    _state?: string,
    _error?: string,
  ): Promise<AuthResponse> {
    throw new NotImplementedException();
  }

  getGithubAuthUrl(): string {
    throw new NotImplementedException();
  }

  handleGithubCallback(
    _code: string,
    _state?: string,
    _error?: string,
  ): Promise<AuthResponse> {
    throw new NotImplementedException();
  }
}
