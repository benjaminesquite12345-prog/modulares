import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { companies, companyMemberships, membershipRoles, roles, users, withTenant, type Db } from '@modulares/db';
import type { MembershipStatus } from '@modulares/contracts';
import type { RoleCode } from '@modulares/permissions';
import { DB } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { renderMail } from '../mail/templates';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import type { Meta } from '../identity/auth.service';

@Injectable()
export class MembershipsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  /** Lista membresías de la empresa del administrador (RLS + filtro explícito). */
  list(a: AuthContext, status?: MembershipStatus) {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, (tx) =>
      tx
        .select({
          id: companyMemberships.id,
          status: companyMemberships.status,
          createdAt: companyMemberships.createdAt,
          approvedAt: companyMemberships.approvedAt,
          role: roles.code,
          user: {
            id: users.id,
            fullName: users.fullName,
            username: users.username,
            email: users.email,
            phone: users.phone,
            emailVerified: users.emailVerifiedAt,
          },
        })
        .from(companyMemberships)
        .innerJoin(users, eq(users.id, companyMemberships.userId))
        .leftJoin(membershipRoles, eq(membershipRoles.membershipId, companyMemberships.id))
        .leftJoin(roles, eq(roles.id, membershipRoles.roleId))
        .where(
          and(
            eq(companyMemberships.companyId, a.companyId),
            status ? eq(companyMemberships.status, status) : undefined,
          ),
        )
        .orderBy(desc(companyMemberships.createdAt)),
    );
  }

  async approve(a: AuthContext, membershipId: string, role: RoleCode, meta: Meta): Promise<void> {
    await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const [m] = await tx
        .select({ m: companyMemberships, user: users, company: companies })
        .from(companyMemberships)
        .innerJoin(users, eq(users.id, companyMemberships.userId))
        .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
        .where(and(eq(companyMemberships.id, membershipId), eq(companyMemberships.companyId, a.companyId)))
        .for('update', { of: companyMemberships });
      if (!m) throw Errors.notFound();
      if (m.m.status !== 'PENDING') {
        throw new AppError(HttpStatus.CONFLICT, 'INVALID_STATE', 'Solo se puede aprobar un registro pendiente');
      }
      const [r] = await tx.select().from(roles).where(and(eq(roles.code, role), isNull(roles.companyId)));
      if (!r) throw Errors.notFound();
      const now = new Date();
      await tx.insert(membershipRoles).values({ membershipId, roleId: r.id, assignedBy: a.userId });
      await tx
        .update(companyMemberships)
        .set({ status: 'ACTIVE', approvedBy: a.userId, approvedAt: now, joinedAt: now, updatedAt: now })
        .where(eq(companyMemberships.id, membershipId));
      await this.audit.record(
        {
          companyId: a.companyId,
          actorId: a.userId,
          action: 'membership.approved',
          entityType: 'membership',
          entityId: membershipId,
          before: { status: 'PENDING' },
          after: { status: 'ACTIVE', role },
          ...meta,
        },
        tx,
      );
      await this.mail.send({
        to: m.user.email,
        ...renderMail('accountApproved', m.user.locale, { name: m.user.fullName, company: m.company.tradeName }),
      });
    });
  }

  async reject(a: AuthContext, membershipId: string, reason: string | undefined, meta: Meta): Promise<void> {
    await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const [m] = await tx
        .select()
        .from(companyMemberships)
        .where(and(eq(companyMemberships.id, membershipId), eq(companyMemberships.companyId, a.companyId)))
        .for('update');
      if (!m) throw Errors.notFound();
      if (m.status !== 'PENDING') {
        throw new AppError(HttpStatus.CONFLICT, 'INVALID_STATE', 'Solo se puede rechazar un registro pendiente');
      }
      await tx
        .update(companyMemberships)
        .set({ status: 'REJECTED', statusReason: reason ?? null, updatedAt: new Date() })
        .where(eq(companyMemberships.id, membershipId));
      await this.audit.record(
        {
          companyId: a.companyId,
          actorId: a.userId,
          action: 'membership.rejected',
          entityType: 'membership',
          entityId: membershipId,
          before: { status: 'PENDING' },
          after: { status: 'REJECTED' },
          reason: reason ?? null,
          ...meta,
        },
        tx,
      );
    });
  }
}
