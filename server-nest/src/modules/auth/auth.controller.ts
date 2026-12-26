import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { Zod, zName, zText } from '../../shared/zod';
import { type Actor, Me, MinAccess, Public } from './access';
import { AuthService } from './auth.service';

const zPassword = z.string().min(8, 'min. 8').max(200);
const zEmail = z.string().trim().max(200).pipe(z.email());
const Login = z.object({ email: zText(200), password: z.string().min(1).max(200) });
const Register = z.object({
  orgName: zName,
  name: zText(160).optional(),
  email: zEmail,
  password: zPassword,
  language: z.enum(['ru', 'en']).default('ru'),
});
const Accept = z.object({ email: zEmail, password: zPassword });
const Password = z.object({ currentPassword: z.string().min(1).max(200), newPassword: zPassword });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Get('config')
  async config() {
    return { registration: await this.auth.registrationOpen() };
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('login')
  login(@Body(new Zod(Login)) body: z.infer<typeof Login>) {
    return this.auth.login(body.email, body.password);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  register(@Body(new Zod(Register)) body: z.infer<typeof Register>) {
    return this.auth.register(body);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('invite/:token')
  invite(@Param('token') token: string) {
    return this.auth.inviteInfo(token);
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('invite/:token')
  accept(@Param('token') token: string, @Body(new Zod(Accept)) body: z.infer<typeof Accept>) {
    return this.auth.acceptInvite(token, body.email, body.password);
  }

  @MinAccess('staff')
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Patch('password')
  changePassword(@Me() me: Actor, @Body(new Zod(Password)) body: z.infer<typeof Password>) {
    return this.auth.changePassword(me, body.currentPassword, body.newPassword);
  }
}
