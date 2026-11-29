import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import {
  companies,
  companyMemberships,
  emailVerificationTokens,
  loginSessions,
  membershipRoles,
  passwordResetTokens,
  permissions,
  rolePermissions,
  roles,
  twoFactorChallenges,
  users,
  withSystem,
  type Db,
  type Tx,
} from '@modulares/db';
import type { LoginInput, MeResponse, RegisterInput } from '@modulares/contracts';
import { isRoleCode, type PermissionCode, type RoleCode } from '@modulares/permissions';
import { CONFIG, type AppConfig } from '../config/config';
import { DB } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { renderMail } from '../mail/templates';
import { AppError, Errors } from '../common/errors';
import {
  getDummyHash,
  hashPassword,
  hmac,
  newNumericCode,
  newOpaqueToken,
  safeEqualHex,
  sha256,
  verifyPassword,
} from './crypto';
import { REFRESH_TTL_SECONDS, TokensService } from './tokens.service';

export interface Meta {
  ip: string | null;
  userAgent: string | null;
}

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const CODE_TTL_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;
const VERIFY_TTL_HOURS = 24;
const RESET_TTL_MINUTES = 60;

const minutes = (n: number) => new Date(Date.now() + n * 60_000);

const MEMBERSHIP_STATE_ERRORS: Record<string, [string, string]> = {
  PENDING: ['PENDING_APPROVAL', 'Tu registro está pendiente de aprobación del administrador'],
  BLOCKED: ['MEMBERSHIP_BLOCKED', 'Tu acceso a esta empresa está bloqueado'],
  DEACTIVATED: ['MEMBERSHIP_DEACTIVATED', 'Tu acceso a esta empresa está desactivado'],
  REJECTED: ['REGISTRATION_REJECTED', 'Tu registro fue rechazado por el administrador'],
};

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: AppConfig,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly tokens: TokensService,
  ) {}

  // ---------------------------------------------------------------- registro

  async register(input: RegisterInput, meta: Meta): Promise<{ status: 'PENDING_EMAIL_VERIFICATION'; reviewLink?: string }> {
    let reviewLink: string | undefined;
    const passwordHash = await hashPassword(input.password);
    const token = newOpaqueToken();
    await withSystem(this.db, async (tx) => {
      const [company] = await tx
        .select()
        .from(companies)
        .where(and(eq(companies.slug, input.companySlug), eq(companies.status, 'ACTIVE')));
      if (!company) throw new AppError(HttpStatus.NOT_FOUND, 'COMPANY_NOT_FOUND', 'La empresa indicada no existe');

      const existing = await tx
        .select({ email: users.email, username: users.username })
        .from(users)
        .where(or(sql`lower(${users.email}) = ${input.email}`, sql`lower(${users.username}) = ${input.username}`));
      if (existing.some((u) => u.email.toLowerCase() === input.email)) {
        throw Errors.conflict('EMAIL_TAKEN', 'Ese correo ya está registrado');
      }
      if (existing.length) throw Errors.conflict('USERNAME_TAKEN', 'Ese nombre de usuario ya está en uso');

      const [user] = await tx
        .insert(users)
        .values({
          fullName: input.fullName,
          username: input.username,
          email: input.email,
          passwordHash,
          phone: input.phone ?? null,
          locale: input.locale,
        })
        .returning();
      const [membership] = await tx
        .insert(companyMemberships)
        .values({ companyId: company.id, userId: user!.id, status: 'PENDING' })
        .returning();
      await tx.insert(emailVerificationTokens).values({
        userId: user!.id,
        tokenHash: sha256(token),
        expiresAt: minutes(VERIFY_TTL_HOURS * 60),
      });
      await this.audit.record(
        {
          companyId: company.id,
          actorId: user!.id,
          action: 'user.registered',
          entityType: 'membership',
          entityId: membership!.id,
          after: { username: user!.username, email: user!.email, status: 'PENDING' },
          ...meta,
        },
        tx,
      );
      const m = renderMail('verifyEmail', input.locale, {
        name: input.fullName,
        link: `${this.cfg.WEB_ORIGIN}/verificar-correo?token=${token}`,
      });
      await this.mail.send({ to: input.email, ...m });
      if (this.mail.reviewMode) reviewLink = `/verificar-correo?token=${token}`;
    });
    return { status: 'PENDING_EMAIL_VERIFICATION', ...(reviewLink ? { reviewLink } : {}) };
  }

  async verifyEmail(token: string, meta: Meta): Promise<void> {
    await withSystem(this.db, async (tx) => {
      const [row] = await tx
        .select()
        .from(emailVerificationTokens)
        .where(
          and(
            eq(emailVerificationTokens.tokenHash, sha256(token)),
            isNull(emailVerificationTokens.usedAt),
            gt(emailVerificationTokens.expiresAt, new Date()),
          ),
        )
        .for('update');
      if (!row) throw Errors.invalidToken();
      await tx.update(emailVerificationTokens).set({ usedAt: new Date() }).where(eq(emailVerificationTokens.id, row.id));
      await tx.update(users).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, row.userId));
      // Se registra en cada empresa a la que pidió acceso, para que su administrador lo vea.
      const ms = await tx.select({ companyId: companyMemberships.companyId }).from(companyMemberships).where(eq(companyMemberships.userId, row.userId));
      for (const m of ms.length ? ms : [{ companyId: null }]) {
        await this.audit.record(
          { companyId: m.companyId, actorId: row.userId, action: 'user.email_verified', entityType: 'user', entityId: row.userId, ...meta },
          tx,
        );
      }
    });
  }

  // ------------------------------------------------------------------ login

  /** Paso 1: usuario/correo + contraseña. Si es correcto, envía un código por correo. */
  async login(input: LoginInput, meta: Meta): Promise<{ challengeId: string; reviewCode?: string }> {
    // Los errores se devuelven (no se lanzan) dentro de la transacción para que
    // los contadores de intentos y la auditoría se guarden aunque el login falle.
    const fail = (error: AppError) => ({ error }) as const;
    const r = await withSystem(this.db, async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(or(sql`lower(${users.email}) = ${input.identifier}`, sql`lower(${users.username}) = ${input.identifier}`))
        .for('update');

      if (!user) {
        await verifyPassword(await getDummyHash(), input.password);
        await this.audit.record({ companyId: null, actorId: null, action: 'auth.login_failed', entityType: 'user', reason: 'unknown_user', ...meta }, tx);
        return fail(Errors.invalidCredentials());
      }
      if (user.lockedUntil && user.lockedUntil > new Date()) return fail(Errors.locked());

      if (!(await verifyPassword(user.passwordHash, input.password))) {
        const failed = user.failedLoginCount + 1;
        const lock = failed >= MAX_FAILED_LOGINS;
        await tx
          .update(users)
          .set({ failedLoginCount: lock ? 0 : failed, lockedUntil: lock ? minutes(LOCK_MINUTES) : user.lockedUntil })
          .where(eq(users.id, user.id));
        await this.audit.record(
          { companyId: null, actorId: user.id, action: lock ? 'auth.account_locked' : 'auth.login_failed', entityType: 'user', entityId: user.id, reason: 'bad_password', ...meta },
          tx,
        );
        return fail(Errors.invalidCredentials());
      }
      await tx.update(users).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, user.id));

      if (user.status !== 'ACTIVE') return fail(Errors.accountState('ACCOUNT_BLOCKED', 'Tu cuenta está bloqueada'));
      if (!user.emailVerifiedAt) return fail(Errors.accountState('EMAIL_NOT_VERIFIED', 'Primero confirma tu correo electrónico'));

      const memberships = await tx
        .select({ id: companyMemberships.id, status: companyMemberships.status, companyId: companies.id, slug: companies.slug })
        .from(companyMemberships)
        .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
        .where(eq(companyMemberships.userId, user.id));
      const scoped = input.companySlug ? memberships.filter((m) => m.slug === input.companySlug) : memberships;
      const active = scoped.filter((m) => m.status === 'ACTIVE');
      if (active.length === 0) {
        const first = scoped[0];
        const err = first ? MEMBERSHIP_STATE_ERRORS[first.status] : undefined;
        if (err) return fail(Errors.accountState(err[0], err[1]));
        return fail(Errors.accountState('NO_COMPANY_ACCESS', 'No tienes acceso a ninguna empresa'));
      }
      if (active.length > 1) return fail(Errors.conflict('COMPANY_REQUIRED', 'Indica a qué empresa quieres entrar'));
      const membership = active[0]!;

      // Un solo código vigente por usuario.
      await tx
        .update(twoFactorChallenges)
        .set({ consumedAt: new Date() })
        .where(and(eq(twoFactorChallenges.userId, user.id), isNull(twoFactorChallenges.consumedAt)));
      const code = newNumericCode();
      const [challenge] = await tx
        .insert(twoFactorChallenges)
        .values({
          userId: user.id,
          membershipId: membership.id,
          codeHash: hmac(this.cfg.CODE_SECRET, code),
          expiresAt: minutes(CODE_TTL_MINUTES),
          ipAddress: meta.ip,
        })
        .returning();
      await this.audit.record(
        { companyId: membership.companyId, actorId: user.id, action: 'auth.code_sent', entityType: 'user', entityId: user.id, ...meta },
        tx,
      );
      await this.mail.send({ to: user.email, ...renderMail('loginCode', user.locale, { code }) });
      // Revisión: la contraseña ya se comprobó; el código se muestra en pantalla.
      return { challengeId: challenge!.id, ...(this.mail.reviewMode ? { reviewCode: code } : {}) };
    });
    if ('error' in r) throw r.error;
    return r;
  }

  /** Paso 2: código recibido por correo. Crea la sesión. */
  async verifyCode(challengeId: string, code: string, meta: Meta): Promise<IssuedSession> {
    const result = await withSystem(this.db, async (tx) => {
      const [ch] = await tx.select().from(twoFactorChallenges).where(eq(twoFactorChallenges.id, challengeId)).for('update');
      if (!ch || ch.consumedAt || ch.expiresAt <= new Date() || ch.attempts >= MAX_CODE_ATTEMPTS) {
        return { error: Errors.invalidToken() } as const;
      }
      if (!safeEqualHex(ch.codeHash, hmac(this.cfg.CODE_SECRET, code))) {
        const attempts = ch.attempts + 1;
        await tx
          .update(twoFactorChallenges)
          .set({ attempts, consumedAt: attempts >= MAX_CODE_ATTEMPTS ? new Date() : null })
          .where(eq(twoFactorChallenges.id, ch.id));
        await this.audit.record({ companyId: null, actorId: ch.userId, action: 'auth.code_failed', entityType: 'user', entityId: ch.userId, ...meta }, tx);
        return { error: new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CODE', 'El código no es correcto') } as const;
      }
      await tx.update(twoFactorChallenges).set({ consumedAt: new Date() }).where(eq(twoFactorChallenges.id, ch.id));
      const state = await this.loadAccessState(tx, ch.userId, ch.membershipId);
      if (!state) return { error: Errors.unauthenticated() } as const;
      const session = await this.createSession(tx, ch.userId, ch.membershipId, meta);
      await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, ch.userId));
      await this.audit.record(
        { companyId: state.companyId, actorId: ch.userId, action: 'auth.login', entityType: 'session', entityId: session.sessionId, ...meta },
        tx,
      );
      return { session, companyId: state.companyId, userId: ch.userId, membershipId: ch.membershipId } as const;
    });
    // Los intentos fallidos se guardan antes de responder con error.
    if ('error' in result) throw result.error;
    return this.withAccessToken(result.session, result.userId, result.membershipId, result.companyId);
  }

  // --------------------------------------------------------------- sesiones

  async refresh(refreshToken: string, meta: Meta): Promise<IssuedSession> {
    const result = await withSystem(this.db, async (tx) => {
      const [s] = await tx.select().from(loginSessions).where(eq(loginSessions.refreshTokenHash, sha256(refreshToken))).for('update');
      if (!s) return null;
      if (s.revokedAt) {
        if (s.revokedReason === 'rotated') {
          // Reutilización de un token ya rotado: posible robo. Se cierran todas las sesiones.
          await this.revokeAllSessions(tx, s.userId, 'reuse_detected');
          await this.audit.record({ companyId: null, actorId: s.userId, action: 'auth.refresh_reuse_detected', entityType: 'session', entityId: s.id, ...meta }, tx);
        }
        return null;
      }
      if (s.expiresAt <= new Date()) return null;
      const state = await this.loadAccessState(tx, s.userId, s.membershipId);
      if (!state) return null;
      await tx.update(loginSessions).set({ revokedAt: new Date(), revokedReason: 'rotated' }).where(eq(loginSessions.id, s.id));
      const session = await this.createSession(tx, s.userId, s.membershipId, meta);
      return { session, state, s };
    });
    if (!result) throw Errors.unauthenticated();
    return this.withAccessToken(result.session, result.s.userId, result.s.membershipId, result.state.companyId);
  }

  async logout(sessionId: string, actor: { userId: string; companyId: string }, meta: Meta): Promise<void> {
    await withSystem(this.db, async (tx) => {
      await tx
        .update(loginSessions)
        .set({ revokedAt: new Date(), revokedReason: 'logout' })
        .where(and(eq(loginSessions.id, sessionId), isNull(loginSessions.revokedAt)));
      await this.audit.record({ companyId: actor.companyId, actorId: actor.userId, action: 'auth.logout', entityType: 'session', entityId: sessionId, ...meta }, tx);
    });
  }

  // ------------------------------------------------------------ contraseñas

  async forgotPassword(email: string, meta: Meta): Promise<void> {
    // Revisión: sin correo, el enlace no puede llegar solo a su dueño. Lo restablece el administrador.
    if (this.mail.reviewMode) return;
    await withSystem(this.db, async (tx) => {
      const [user] = await tx.select().from(users).where(sql`lower(${users.email}) = ${email}`);
      if (!user || user.status !== 'ACTIVE') return; // Misma respuesta exista o no.
      const token = newOpaqueToken();
      await tx.insert(passwordResetTokens).values({ userId: user.id, tokenHash: sha256(token), expiresAt: minutes(RESET_TTL_MINUTES) });
      await this.audit.record({ companyId: null, actorId: user.id, action: 'auth.password_reset_requested', entityType: 'user', entityId: user.id, ...meta }, tx);
      await this.mail.send({
        to: user.email,
        ...renderMail('resetPassword', user.locale, { name: user.fullName, link: `${this.cfg.WEB_ORIGIN}/restablecer?token=${token}` }),
      });
    });
  }

  async resetPassword(token: string, password: string, meta: Meta): Promise<void> {
    const passwordHash = await hashPassword(password);
    await withSystem(this.db, async (tx) => {
      const [row] = await tx
        .select()
        .from(passwordResetTokens)
        .where(and(eq(passwordResetTokens.tokenHash, sha256(token)), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, new Date())))
        .for('update');
      if (!row) throw Errors.invalidToken();
      await tx.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.id, row.id));
      await tx
        .update(users)
        .set({ passwordHash, failedLoginCount: 0, lockedUntil: null, updatedAt: new Date() })
        .where(eq(users.id, row.userId));
      await this.revokeAllSessions(tx, row.userId, 'password_reset');
      await this.audit.record({ companyId: null, actorId: row.userId, action: 'auth.password_reset', entityType: 'user', entityId: row.userId, ...meta }, tx);
    });
  }

  // ------------------------------------------------------------ autorización

  /**
   * Estado de acceso vigente: usuario activo, membresía activa, rol y permisos
   * leídos de la base de datos. Se consulta en cada petición autenticada para
   * que un bloqueo tenga efecto inmediato.
   */
  async loadAccessState(
    tx: Tx,
    userId: string,
    membershipId: string,
  ): Promise<{ companyId: string; role: RoleCode; permissions: PermissionCode[] } | null> {
    const rows = await tx
      .select({
        companyId: companyMemberships.companyId,
        mStatus: companyMemberships.status,
        uStatus: users.status,
        companyStatus: companies.status,
        role: roles.code,
        roleId: roles.id,
      })
      .from(companyMemberships)
      .innerJoin(users, eq(users.id, companyMemberships.userId))
      .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
      .innerJoin(membershipRoles, eq(membershipRoles.membershipId, companyMemberships.id))
      .innerJoin(roles, eq(roles.id, membershipRoles.roleId))
      .where(and(eq(companyMemberships.id, membershipId), eq(companyMemberships.userId, userId)));
    const r = rows[0];
    if (!r || r.mStatus !== 'ACTIVE' || r.uStatus !== 'ACTIVE' || r.companyStatus !== 'ACTIVE' || !isRoleCode(r.role)) return null;
    const perms = await tx
      .select({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(rolePermissions.roleId, r.roleId));
    return { companyId: r.companyId, role: r.role, permissions: perms.map((p) => p.code as PermissionCode) };
  }

  async resolveSession(claims: { sub: string; mid: string; sid: string }) {
    return withSystem(this.db, async (tx) => {
      const [s] = await tx
        .select({ id: loginSessions.id })
        .from(loginSessions)
        .where(
          and(
            eq(loginSessions.id, claims.sid),
            eq(loginSessions.userId, claims.sub),
            isNull(loginSessions.revokedAt),
            gt(loginSessions.expiresAt, new Date()),
          ),
        );
      if (!s) return null;
      return this.loadAccessState(tx, claims.sub, claims.mid);
    });
  }

  async me(userId: string, membershipId: string, role: RoleCode, perms: PermissionCode[]): Promise<MeResponse> {
    return withSystem(this.db, async (tx) => {
      const [row] = await tx
        .select({ user: users, companyId: companies.id, companyName: companies.tradeName, isDemo: companies.isDemo })
        .from(companyMemberships)
        .innerJoin(users, eq(users.id, companyMemberships.userId))
        .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
        .where(eq(companyMemberships.id, membershipId));
      if (!row || row.user.id !== userId) throw Errors.unauthenticated();
      return {
        user: {
          id: row.user.id,
          fullName: row.user.fullName,
          username: row.user.username,
          email: row.user.email,
          locale: row.user.locale === 'en' ? 'en' : 'es',
        },
        membership: { id: membershipId, companyId: row.companyId, companyName: row.companyName, isDemo: row.isDemo, role },
        permissions: perms,
      };
    });
  }

  // ---------------------------------------------------------------- helpers

  private async createSession(tx: Tx, userId: string, membershipId: string, meta: Meta) {
    const refreshToken = newOpaqueToken();
    const [s] = await tx
      .insert(loginSessions)
      .values({
        userId,
        membershipId,
        refreshTokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
        ipAddress: meta.ip,
        userAgent: meta.userAgent?.slice(0, 400) ?? null,
      })
      .returning({ id: loginSessions.id });
    return { sessionId: s!.id, refreshToken };
  }

  private async withAccessToken(
    s: { sessionId: string; refreshToken: string },
    userId: string,
    membershipId: string,
    companyId: string,
  ): Promise<IssuedSession> {
    const accessToken = await this.tokens.signAccess({ sub: userId, mid: membershipId, cid: companyId, sid: s.sessionId });
    return { accessToken, refreshToken: s.refreshToken, sessionId: s.sessionId };
  }

  async revokeAllSessions(tx: Tx, userId: string, reason: string): Promise<void> {
    await tx
      .update(loginSessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(eq(loginSessions.userId, userId), isNull(loginSessions.revokedAt)));
  }
}
