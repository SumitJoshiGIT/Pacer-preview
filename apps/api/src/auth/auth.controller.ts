import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Req() req: Request) {
    return this.authService.logout(
      (req as unknown as { userId: string }).userId,
    );
  }

  @Get('google')
  googleAuth() {
    return this.authService.getGoogleAuthUrl();
  }

  @Get('google/callback')
  googleCallback(
    @Query('code') code: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ) {
    return this.authService.handleGoogleCallback(code, state, error);
  }

  @Get('github')
  githubAuth() {
    return this.authService.getGithubAuthUrl();
  }

  @Get('github/callback')
  githubCallback(
    @Query('code') code: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ) {
    return this.authService.handleGithubCallback(code, state, error);
  }
}
