import {
  Body,
  Controller,
  Get,
  Headers,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('register')
  register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() req: { user: unknown; tenant: unknown }) {
    return { user: req.user, tenant: req.tenant };
  }

  @Patch('password')
  @UseGuards(AuthGuard)
  changePassword(
    @Req() req: { userId: string },
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(req.userId, dto);
  }

  @Post('logout')
  logout(@Headers('authorization') authHeader?: string) {
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
    return this.authService.logoutByToken(token);
  }
}
