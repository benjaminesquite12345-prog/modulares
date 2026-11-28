import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionCode } from '@modulares/permissions';
import { IS_PUBLIC, REQUIRED_PERMISSIONS } from '../common/decorators';
import { Errors } from '../common/errors';
import type { AppRequest } from '../common/request';
import { AuthService } from './auth.service';
import { ACCESS_COOKIE, TokensService } from './tokens.service';

/**
 * Guard global: toda ruta exige sesión salvo las marcadas @Public().
 * Verifica el token, que la sesión no esté revocada y que usuario, membresía
 * y empresa sigan activos. Luego comprueba los permisos exigidos.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const token = (req.cookies as Record<string, string> | undefined)?.[ACCESS_COOKIE];
    if (!token) throw Errors.unauthenticated();
    const claims = await this.tokens.verifyAccess(token);
    if (!claims) throw Errors.unauthenticated();
    const state = await this.auth.resolveSession(claims);
    if (!state || state.companyId !== claims.cid) throw Errors.unauthenticated();

    req.auth = {
      userId: claims.sub,
      membershipId: claims.mid,
      companyId: state.companyId,
      sessionId: claims.sid,
      role: state.role,
      permissions: state.permissions,
    };

    const required = this.reflector.getAllAndOverride<PermissionCode[]>(REQUIRED_PERMISSIONS, targets) ?? [];
    if (!required.every((p) => state.permissions.includes(p))) throw Errors.forbidden();
    return true;
  }
}
