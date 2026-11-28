import type { Request } from 'express';
import type { RoleCode, PermissionCode } from '@modulares/permissions';

export interface AuthContext {
  userId: string;
  membershipId: string;
  companyId: string;
  sessionId: string;
  role: RoleCode;
  permissions: PermissionCode[];
}

export type AppRequest = Request & { auth?: AuthContext };

export function clientMeta(req: Request): { ip: string | null; userAgent: string | null } {
  return { ip: req.ip ?? null, userAgent: (req.headers['user-agent'] as string | undefined) ?? null };
}
