import { fileURLToPath } from 'node:url';
import path from 'node:path';
import argon2 from 'argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { createDb, createPool } from '../client';
import { companies, companyMemberships, membershipRoles, roles, users } from '../schema';

/**
 * Datos DEMO para desarrollo local. Crea dos empresas marcadas is_demo=true
 * («DEMO Mobiliario A» y «DEMO Mobiliario B») con un administrador cada una.
 * No crea precios, medidas, componentes ni reglas de fabricación.
 * La contraseña se toma de DEMO_ADMIN_PASSWORD; nunca se guarda en el repositorio.
 */
export async function seedDemo(url: string, password: string): Promise<void> {
  const pool = createPool(url, 1);
  const db = createDb(pool);
  try {
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    const [adminRole] = await db.select().from(roles).where(and(eq(roles.code, 'ADMIN'), isNull(roles.companyId)));
    if (!adminRole) throw new Error('Ejecuta primero la semilla de sistema (pnpm db:seed)');
    for (const c of [
      { slug: 'demo', name: 'DEMO Mobiliario A', user: 'admin.demo', email: 'admin.demo@demo.modulares.local' },
      { slug: 'demo-b', name: 'DEMO Mobiliario B', user: 'admin.demob', email: 'admin.demob@demo.modulares.local' },
    ]) {
      const [company] = await db
        .insert(companies)
        .values({ slug: c.slug, tradeName: c.name, isDemo: true })
        .onConflictDoUpdate({ target: companies.slug, set: { tradeName: c.name } })
        .returning();
      let [user] = await db.select().from(users).where(eq(users.email, c.email));
      if (!user) {
        [user] = await db
          .insert(users)
          .values({ fullName: `Administrador ${c.name}`, username: c.user, email: c.email, passwordHash: hash, emailVerifiedAt: new Date() })
          .returning();
      }
      const [m] = await db
        .insert(companyMemberships)
        .values({ companyId: company!.id, userId: user!.id, status: 'ACTIVE', joinedAt: new Date(), approvedAt: new Date() })
        .onConflictDoUpdate({ target: [companyMemberships.companyId, companyMemberships.userId], set: { status: 'ACTIVE' } })
        .returning();
      await db.insert(membershipRoles).values({ membershipId: m!.id, roleId: adminRole.id }).onConflictDoNothing();
      console.log(`DEMO: empresa ${c.slug} · usuario ${c.user} / ${c.email}`);
    }
  } finally {
    await pool.end();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const url = process.env.DATABASE_OWNER_URL;
  const pw = process.env.DEMO_ADMIN_PASSWORD;
  if (!url) throw new Error('DATABASE_OWNER_URL no está definido');
  if (!pw || pw.length < 10) throw new Error('Define DEMO_ADMIN_PASSWORD (mínimo 10 caracteres)');
  seedDemo(url, pw).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
