import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import {
  companies,
  companyMemberships,
  loginSessions,
  membershipRoles,
  passwordResetTokens,
  roles,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@modulares/db';
import { CONFIG, type AppConfig } from '../config/config';
import { newOpaqueToken, sha256 } from '../identity/crypto';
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
    @Inject(CONFIG) private readonly cfg: AppConfig,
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

  // ------------------------------------------------- gestión de membresías

  /** Bloquear, desactivar o reactivar. Bloquear o desactivar cierra sus sesiones. */
  async setStatus(
    a: AuthContext,
    membershipId: string,
    target: 'BLOCKED' | 'DEACTIVATED' | 'ACTIVE',
    reason: string | undefined,
    meta: Meta,
  ): Promise<void> {
    await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const m = await this.lockMembership(tx, a, membershipId);
      const allowedFrom: Record<typeof target, string[]> = {
        BLOCKED: ['ACTIVE', 'DEACTIVATED'],
        DEACTIVATED: ['ACTIVE', 'BLOCKED'],
        ACTIVE: ['BLOCKED', 'DEACTIVATED'],
      };
      if (!allowedFrom[target].includes(m.status)) {
        throw new AppError(HttpStatus.CONFLICT, 'INVALID_STATE', `No se puede pasar de ${m.status} a ${target}`);
      }
      if (target !== 'ACTIVE') {
        if (m.id === a.membershipId) {
          throw new AppError(HttpStatus.CONFLICT, 'CANNOT_TARGET_SELF', 'No puedes bloquear ni desactivar tu propio acceso');
        }
        await this.assertNotLastAdmin(tx, a.companyId, m.id);
      }
      await tx
        .update(companyMemberships)
        .set({ status: target, statusReason: reason ?? null, updatedAt: new Date() })
        .where(eq(companyMemberships.id, m.id));
      if (target !== 'ACTIVE') {
        await tx
          .update(loginSessions)
          .set({ revokedAt: new Date(), revokedReason: `membership_${target.toLowerCase()}` })
          .where(and(eq(loginSessions.membershipId, m.id), isNull(loginSessions.revokedAt)));
      }
      const action = { BLOCKED: 'membership.blocked', DEACTIVATED: 'membership.deactivated', ACTIVE: 'membership.reactivated' }[target];
      await this.audit.record(
        { companyId: a.companyId, actorId: a.userId, action, entityType: 'membership', entityId: m.id, before: { status: m.status }, after: { status: target }, reason: reason ?? null, ...meta },
        tx,
      );
    });
  }

  async changeRole(a: AuthContext, membershipId: string, role: RoleCode, meta: Meta): Promise<void> {
    await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const m = await this.lockMembership(tx, a, membershipId);
      if (m.status !== 'ACTIVE' && m.status !== 'BLOCKED' && m.status !== 'DEACTIVATED') {
        throw new AppError(HttpStatus.CONFLICT, 'INVALID_STATE', 'Solo se cambia el rol de un miembro aprobado');
      }
      const [current] = await tx
        .select({ code: roles.code })
        .from(membershipRoles)
        .innerJoin(roles, eq(roles.id, membershipRoles.roleId))
        .where(eq(membershipRoles.membershipId, m.id));
      if (current?.code === role) return;
      if (current?.code === 'ADMIN') {
        if (m.id === a.membershipId) {
          throw new AppError(HttpStatus.CONFLICT, 'CANNOT_TARGET_SELF', 'No puedes quitarte tu propio rol de administrador');
        }
        await this.assertNotLastAdmin(tx, a.companyId, m.id);
      }
      const [r] = await tx.select().from(roles).where(and(eq(roles.code, role), isNull(roles.companyId)));
      if (!r) throw Errors.notFound();
      // Un único rol por membresía (D-2): se reemplaza la fila existente.
      await tx
        .update(membershipRoles)
        .set({ roleId: r.id, assignedBy: a.userId, assignedAt: new Date() })
        .where(eq(membershipRoles.membershipId, m.id));
      await this.audit.record(
        { companyId: a.companyId, actorId: a.userId, action: 'membership.role_changed', entityType: 'membership', entityId: m.id, before: { role: current?.code ?? null }, after: { role }, ...meta },
        tx,
      );
    });
  }

  /** Restablecimiento administrativo: cierra sesiones y envía un enlace al usuario. */
  async resetAccess(a: AuthContext, membershipId: string, meta: Meta): Promise<{ reviewLink: string } | undefined> {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const m = await this.lockMembership(tx, a, membershipId);
      const [user] = await tx.select().from(users).where(eq(users.id, m.userId));
      if (!user) throw Errors.notFound();
      const token = newOpaqueToken();
      await tx.insert(passwordResetTokens).values({
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 24 * 3600_000),
        requestedBy: a.userId,
      });
      await tx
        .update(loginSessions)
        .set({ revokedAt: new Date(), revokedReason: 'admin_reset' })
        .where(and(eq(loginSessions.userId, user.id), isNull(loginSessions.revokedAt)));
      await tx.update(users).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, user.id));
      await this.audit.record(
        { companyId: a.companyId, actorId: a.userId, action: 'membership.access_reset', entityType: 'membership', entityId: m.id, ...meta },
        tx,
      );
      await this.mail.send({
        to: user.email,
        ...renderMail('resetPassword', user.locale, { name: user.fullName, link: `${this.cfg.WEB_ORIGIN}/restablecer?token=${token}` }),
      });
      // Revisión: el administrador recibe el enlace para entregarlo en persona.
      return this.mail.reviewMode ? { reviewLink: `/restablecer?token=${token}` } : undefined;
    });
  }

  private async lockMembership(tx: Tx, a: AuthContext, membershipId: string) {
    const [m] = await tx
      .select()
      .from(companyMemberships)
      .where(and(eq(companyMemberships.id, membershipId), eq(companyMemberships.companyId, a.companyId)))
      .for('update');
    if (!m) throw Errors.notFound();
    return m;
  }

  /** Impide dejar a la empresa sin ningún Administrador principal activo. */
  private async assertNotLastAdmin(tx: Tx, companyId: string, membershipId: string): Promise<void> {
    const [target] = await tx
      .select({ code: roles.code })
      .from(membershipRoles)
      .innerJoin(roles, eq(roles.id, membershipRoles.roleId))
      .where(eq(membershipRoles.membershipId, membershipId));
    if (target?.code !== 'ADMIN') return;
    const [{ n } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(companyMemberships)
      .innerJoin(membershipRoles, eq(membershipRoles.membershipId, companyMemberships.id))
      .innerJoin(roles, eq(roles.id, membershipRoles.roleId))
      .where(
        and(
          eq(companyMemberships.companyId, companyId),
          eq(companyMemberships.status, 'ACTIVE'),
          eq(roles.code, 'ADMIN'),
          ne(companyMemberships.id, membershipId),
        ),
      );
    if (n === 0) {
      throw new AppError(HttpStatus.CONFLICT, 'LAST_ADMIN', 'La empresa debe conservar al menos un administrador activo');
    }
  }
}
