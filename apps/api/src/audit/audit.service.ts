import { Inject, Injectable } from '@nestjs/common';
import { auditLogs, withSystem, type Db, type Tx } from '@modulares/db';
import { DB } from '../database/database.module';

export interface AuditEntry {
  companyId: string | null;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

/** Registro de auditoría: solo inserción (la base de datos impide modificarlo). */
@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async record(e: AuditEntry, tx?: Tx): Promise<void> {
    if (!tx) return withSystem(this.db, (t) => this.record(e, t));
    await tx.insert(auditLogs).values({
      companyId: e.companyId,
      actorId: e.actorId,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId ?? null,
      beforeData: e.before ?? null,
      afterData: e.after ?? null,
      reason: e.reason ?? null,
      ipAddress: e.ip ?? null,
      userAgent: e.userAgent?.slice(0, 400) ?? null,
    });
  }
}
