import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import {
  PERMISSION_DESCRIPTIONS,
  ROLE_CODES,
  ROLE_NAMES,
  ROLE_PERMISSIONS,
  ALL_PERMISSIONS,
} from '@modulares/permissions';
import { createDb, createPool } from '../client';
import { permissions, rolePermissions, roles } from '../schema';

/**
 * Semilla de sistema: roles base y catálogo de permisos. Idempotente.
 * No crea empresas, usuarios, precios ni medidas.
 */
export async function seedSystem(url: string): Promise<void> {
  const pool = createPool(url, 1);
  const db = createDb(pool);
  try {
    await db.transaction(async (tx) => {
      for (const code of ALL_PERMISSIONS) {
        const [resource, ...rest] = code.split('.');
        await tx
          .insert(permissions)
          .values({ code, name: PERMISSION_DESCRIPTIONS[code], description: PERMISSION_DESCRIPTIONS[code], resource: resource!, action: rest.join('.') })
          .onConflictDoUpdate({ target: permissions.code, set: { name: PERMISSION_DESCRIPTIONS[code] } });
      }
      for (const code of ROLE_CODES) {
        await tx.execute(sql`
          insert into roles (code, name, is_system_role)
          values (${code}, ${ROLE_NAMES[code].es}, true)
          on conflict (code) where company_id is null do update set name = excluded.name`);
      }
      const allRoles = await tx.select().from(roles).where(sql`${roles.companyId} is null`);
      const allPerms = await tx.select().from(permissions);
      for (const role of allRoles) {
        const wanted = ROLE_PERMISSIONS[role.code as keyof typeof ROLE_PERMISSIONS] ?? [];
        // Sincroniza: la matriz del paquete de permisos es la fuente de verdad.
        await tx.delete(rolePermissions).where(sql`${rolePermissions.roleId} = ${role.id}`);
        for (const p of allPerms.filter((x) => wanted.includes(x.code as never))) {
          await tx.insert(rolePermissions).values({ roleId: role.id, permissionId: p.id }).onConflictDoNothing();
        }
      }
    });
  } finally {
    await pool.end();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('DATABASE_OWNER_URL no está definido');
  seedSystem(url)
    .then(() => console.log('Roles y permisos de sistema listos'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
