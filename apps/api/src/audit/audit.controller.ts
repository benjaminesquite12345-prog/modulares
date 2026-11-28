import { Controller, Get, Inject, Query } from '@nestjs/common';
import { and, desc, eq, lt } from 'drizzle-orm';
import { auditQuerySchema } from '@modulares/contracts';
import { auditLogs, users, withTenant, type Db } from '@modulares/db';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import type { AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { DB } from '../database/database.module';

/** Consulta del registro de auditoría: solo Administrador principal (Documento 01 §19). */
@Controller('admin/audit')
export class AuditController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    const query = parse(auditQuerySchema, q);
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, (tx) =>
      tx
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          before: auditLogs.beforeData,
          after: auditLogs.afterData,
          reason: auditLogs.reason,
          ip: auditLogs.ipAddress,
          occurredAt: auditLogs.occurredAt,
          actor: { id: users.id, fullName: users.fullName, username: users.username },
        })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorId))
        .where(
          and(
            eq(auditLogs.companyId, a.companyId),
            query.action ? eq(auditLogs.action, query.action) : undefined,
            query.before ? lt(auditLogs.occurredAt, new Date(query.before)) : undefined,
          ),
        )
        .orderBy(desc(auditLogs.occurredAt))
        .limit(query.limit),
    );
  }
}
