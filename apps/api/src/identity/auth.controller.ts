import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  emailTokenSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  twoFactorVerifySchema,
} from '@modulares/contracts';
import { Inject } from '@nestjs/common';
import { Auth, Public } from '../common/decorators';
import { Errors } from '../common/errors';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { CONFIG, type AppConfig } from '../config/config';
import { AuthService, type IssuedSession } from './auth.service';
import { ACCESS_COOKIE, ACCESS_TTL_SECONDS, REFRESH_COOKIE, REFRESH_COOKIE_PATH, REFRESH_TTL_SECONDS } from './tokens.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(CONFIG) private readonly cfg: AppConfig,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  register(@Body() body: unknown, @Req() req: Request) {
    return this.auth.register(parse(registerSchema, body), clientMeta(req));
  }

  @Public()
  @Post('verify-email')
  @HttpCode(204)
  async verifyEmail(@Body() body: unknown, @Req() req: Request) {
    await this.auth.verifyEmail(parse(emailTokenSchema, body).token, clientMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown, @Req() req: Request) {
    return this.auth.login(parse(loginSchema, body), clientMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify-code')
  @HttpCode(200)
  async verifyCode(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const input = parse(twoFactorVerifySchema, body);
    const s = await this.auth.verifyCode(input.challengeId, input.code, clientMeta(req));
    this.setCookies(res, s);
    return { ok: true };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (!token) throw Errors.unauthenticated();
    try {
      this.setCookies(res, await this.auth.refresh(token, clientMeta(req)));
    } catch (e) {
      this.clearCookies(res);
      throw e;
    }
    return { ok: true };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Auth() a: AuthContext, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(a.sessionId, a, clientMeta(req));
    this.clearCookies(res);
  }

  @Get('me')
  me(@Auth() a: AuthContext) {
    return this.auth.me(a.userId, a.membershipId, a.role, a.permissions);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password')
  @HttpCode(202)
  async forgot(@Body() body: unknown, @Req() req: Request) {
    await this.auth.forgotPassword(parse(forgotPasswordSchema, body).email, clientMeta(req));
    return { ok: true, ...(this.cfg.MAIL_TRANSPORT === 'screen' ? { reviewMode: true } : {}) };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  async reset(@Body() body: unknown, @Req() req: Request) {
    const input = parse(resetPasswordSchema, body);
    await this.auth.resetPassword(input.token, input.password, clientMeta(req));
  }

  private setCookies(res: Response, s: IssuedSession): void {
    const base = { httpOnly: true, secure: this.cfg.COOKIE_SECURE, sameSite: 'lax' as const };
    res.cookie(ACCESS_COOKIE, s.accessToken, { ...base, path: '/', maxAge: ACCESS_TTL_SECONDS * 1000 });
    res.cookie(REFRESH_COOKIE, s.refreshToken, { ...base, path: REFRESH_COOKIE_PATH, maxAge: REFRESH_TTL_SECONDS * 1000 });
  }

  private clearCookies(res: Response): void {
    res.clearCookie(ACCESS_COOKIE, { path: '/' });
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
  }
}
