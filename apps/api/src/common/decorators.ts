import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionCode } from '@modulares/permissions';
import type { AppRequest, AuthContext } from './request';

export const IS_PUBLIC = 'modulares:isPublic';
export const REQUIRED_PERMISSIONS = 'modulares:permissions';

/** Ruta accesible sin sesión (registro, login, recuperación). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Exige todos los permisos indicados; se comprueba en el servidor. */
export const RequirePermissions = (...perms: PermissionCode[]) => SetMetadata(REQUIRED_PERMISSIONS, perms);

export const Auth = createParamDecorator((_d: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  return req.auth!;
});
