import { fileURLToPath } from 'node:url';
import path from 'node:path';
import argon2 from 'argon2';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { createDb, createPool } from '../client';
import { auditLogs, companies, companyMemberships, loginSessions, membershipRoles, roles, users } from '../schema';
import { runMigrations } from './migrate';
import { seedSystem } from './seed';

/**
 * Preparación de la base de datos en un alojamiento (Render + Neon):
 * 1) crea o actualiza el rol de aplicación sin privilegios (sin DELETE, sujeto a RLS),
 * 2) aplica migraciones, 3) carga roles y permisos del sistema,
 * 4) crea la empresa inicial y su Administrador principal solo si aún no existen.
 * Es idempotente: se ejecuta en cada arranque. Nunca imprime contraseñas.
 * Con RESET_INITIAL_ADMIN_PASSWORD=true, el administrador inicial que ya existe recupera
 * la contraseña de INITIAL_ADMIN_PASSWORD (para cuando no hay correo que envíe el enlace).
 */
export interface DeployOptions {
  ownerUrl: string;
  appPassword: string;
  admin?: { email: string; password: string; username: string; fullName: string; companySlug: string; companyName: string; isDemo: boolean; resetPassword?: boolean };
}

export { resetAdminPassword };

export async function deployDatabase(o: DeployOptions): Promise<void> {
  if (!/^[A-Za-z0-9+/=_-]{16,}$/.test(o.appPassword)) {
    throw new Error('DATABASE_APP_PASSWORD debe tener al menos 16 caracteres (letras, números y + / = - _)');
  }
  const pool = createPool(o.ownerUrl, 1);
  const db = createDb(pool);
  try {
    // La contraseña cumple el patrón anterior, así que puede ir literal sin riesgo de inyección.
    // CREATE ROLE no concede BYPASSRLS: el rol queda sujeto a Row Level Security.
    await db
      .execute(
        sql.raw(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
          CREATE ROLE modulares_app LOGIN PASSWORD '${o.appPassword}';
        ELSE
          BEGIN
            ALTER ROLE modulares_app LOGIN PASSWORD '${o.appPassword}';
          EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE 'modulares_app ya existe y lo administra otro rol; se conserva su contraseña';
          END;
        END IF;
      END $$;`),
      )
      .catch((e: unknown) => {
        // Nunca se muestra la consulta: contiene la contraseña.
        const code = (e as { cause?: { code?: string } }).cause?.code ?? 'desconocido';
        throw new Error(`No se pudo preparar el rol de aplicación (código ${code})`);
      });
    const [r] = (await db.execute<{ rolbypassrls: boolean }>(sql`select rolbypassrls from pg_roles where rolname = 'modulares_app'`)).rows;
    if (r?.rolbypassrls) throw new Error('modulares_app no puede tener BYPASSRLS');
  } finally {
    await pool.end();
  }

  await runMigrations(o.ownerUrl);
  await seedSystem(o.ownerUrl);
  if (o.admin) await ensureInitialAdmin(o.ownerUrl, o.admin);
}

async function ensureInitialAdmin(url: string, a: NonNullable<DeployOptions['admin']>) {
  const pool = createPool(url, 1);
  const db = createDb(pool);
  try {
    const email = a.email.trim().toLowerCase();
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) {
      // Ya existe: no se toca su contraseña ni su empresa, salvo que se pida expresamente.
      if (a.resetPassword) await resetAdminPassword(db, existing.id, a.password);
      return;
    }
    const [adminRole] = await db.select().from(roles).where(and(eq(roles.code, 'ADMIN'), isNull(roles.companyId)));
    const [company] = await db
      .insert(companies)
      .values({ slug: a.companySlug, tradeName: a.companyName, isDemo: a.isDemo })
      .onConflictDoUpdate({ target: companies.slug, set: { tradeName: sql`${companies.tradeName}` } })
      .returning();
    const [user] = await db
      .insert(users)
      .values({
        fullName: a.fullName,
        username: a.username.toLowerCase(),
        email,
        passwordHash: await argon2.hash(a.password, { type: argon2.argon2id }),
        emailVerifiedAt: new Date(),
      })
      .returning();
    const [m] = await db
      .insert(companyMemberships)
      .values({ companyId: company!.id, userId: user!.id, status: 'ACTIVE', joinedAt: new Date(), approvedAt: new Date() })
      .returning();
    await db.insert(membershipRoles).values({ membershipId: m!.id, roleId: adminRole!.id });
    console.log(`Administrador inicial creado: usuario ${user!.username} en la empresa ${company!.slug}`);
  } finally {
    await pool.end();
  }
}

/** Restablece la contraseña desde el alojamiento: desbloquea, cierra sus sesiones y lo deja en la auditoría. */
async function resetAdminPassword(db: ReturnType<typeof createDb>, userId: string, password: string) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, failedLoginCount: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(users.id, userId));
    await tx
      .update(loginSessions)
      .set({ revokedAt: new Date(), revokedReason: 'password_reset' })
      .where(and(eq(loginSessions.userId, userId), isNull(loginSessions.revokedAt)));
    await tx.insert(auditLogs).values({
      companyId: null,
      actorId: null,
      action: 'auth.password_reset',
      entityType: 'user',
      entityId: userId,
      reason: 'Restablecida desde el alojamiento (RESET_INITIAL_ADMIN_PASSWORD)',
    });
  });
  console.warn('Contraseña del administrador inicial restablecida. Quita RESET_INITIAL_ADMIN_PASSWORD para que no se repita en cada arranque.');
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const env = process.env;
  const need = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`Falta la variable ${k}`);
    return v;
  };
  const admin =
    env.INITIAL_ADMIN_EMAIL && env.INITIAL_ADMIN_PASSWORD
      ? {
          email: env.INITIAL_ADMIN_EMAIL,
          password: env.INITIAL_ADMIN_PASSWORD,
          username: env.INITIAL_ADMIN_USERNAME || 'admin',
          fullName: env.INITIAL_ADMIN_NAME || 'Administrador principal',
          companySlug: env.INITIAL_COMPANY_SLUG || 'modulares',
          companyName: env.INITIAL_COMPANY_NAME || 'MODULARES',
          isDemo: (env.INITIAL_COMPANY_DEMO || 'true') === 'true',
          resetPassword: env.RESET_INITIAL_ADMIN_PASSWORD === 'true',
        }
      : undefined;
  if (admin && admin.password.length < 10) throw new Error('INITIAL_ADMIN_PASSWORD debe tener al menos 10 caracteres');
  deployDatabase({ ownerUrl: need('DATABASE_OWNER_URL'), appPassword: need('DATABASE_APP_PASSWORD'), admin })
    .then(() => console.log('Base de datos lista'))
    .catch((e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
