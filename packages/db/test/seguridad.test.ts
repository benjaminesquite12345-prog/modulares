import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { runMigrations } from '../src/scripts/migrate';
import { seedSystem } from '../src/scripts/seed';
import { ROLE_CODES, ROLE_PERMISSIONS } from '@modulares/permissions';

/**
 * Pruebas de seguridad de la base de datos contra PostgreSQL real.
 * Requiere TEST_DATABASE_OWNER_URL y TEST_DATABASE_APP_URL (ver .env.example).
 */
const ownerUrl = process.env.TEST_DATABASE_OWNER_URL!;
const appUrl = process.env.TEST_DATABASE_APP_URL!;
let owner: pg.Client;
let app: pg.Client;
let companyA: string;
let companyB: string;

beforeAll(async () => {
  const reset = new pg.Client(ownerUrl);
  await reset.connect();
  await reset.query('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');
  await reset.end();
  await runMigrations(ownerUrl);
  await seedSystem(ownerUrl);
  owner = new pg.Client(ownerUrl);
  app = new pg.Client(appUrl);
  await owner.connect();
  await app.connect();
  const a = await owner.query(`insert into companies (slug, trade_name, is_demo) values ('test-a','TEST A',true) returning id`);
  const b = await owner.query(`insert into companies (slug, trade_name, is_demo) values ('test-b','TEST B',true) returning id`);
  companyA = a.rows[0].id;
  companyB = b.rows[0].id;
  await owner.query(`insert into company_settings (company_id, setting_key, setting_value) values ($1,'k','"A"'), ($2,'k','"B"')`, [companyA, companyB]);
});

afterAll(async () => {
  await app?.end();
  await owner?.end();
});

async function asTenant<T>(companyId: string, fn: () => Promise<T>): Promise<T> {
  await app.query('begin');
  try {
    await app.query(`select set_config('app.company_id', $1, true)`, [companyId]);
    return await fn();
  } finally {
    await app.query('rollback');
  }
}

describe('aislamiento entre empresas (RLS)', () => {
  it('sin contexto de empresa el rol de aplicación no ve nada', async () => {
    const r = await app.query('select * from company_settings');
    expect(r.rowCount).toBe(0);
  });

  it('la empresa A solo ve sus datos, aunque la consulta no filtre', async () => {
    const r = await asTenant(companyA, () => app.query('select company_id from company_settings'));
    expect(r.rows.map((x) => x.company_id)).toEqual([companyA]);
  });

  it('la empresa A no puede escribir datos de la empresa B', async () => {
    await expect(
      asTenant(companyA, () =>
        app.query(`insert into company_settings (company_id, setting_key, setting_value) values ($1,'x','1')`, [companyB]),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe('sin borrado físico y auditoría inmutable', () => {
  it('el rol de aplicación no puede borrar', async () => {
    await expect(app.query('delete from users')).rejects.toThrow(/permission denied/);
    await expect(app.query('delete from companies')).rejects.toThrow(/permission denied/);
  });

  it('la auditoría admite inserción pero no modificación ni borrado, ni siquiera al propietario', async () => {
    await owner.query(`insert into audit_logs (company_id, action, entity_type) values ($1,'test','test')`, [companyA]);
    await expect(app.query(`update audit_logs set action='x'`)).rejects.toThrow(/permission denied/);
    await expect(owner.query(`update audit_logs set action='x'`)).rejects.toThrow(/inmutable/);
    await expect(owner.query(`delete from audit_logs`)).rejects.toThrow(/inmutable/);
  });
});

describe('restricciones de identidad', () => {
  it('correo y usuario son únicos sin importar mayúsculas', async () => {
    await owner.query(`insert into users (full_name, username, email, password_hash) values ('X','ana','ana@x.com','h')`);
    await expect(
      owner.query(`insert into users (full_name, username, email, password_hash) values ('Y','otra','ANA@x.com','h')`),
    ).rejects.toThrow(/users_email_lower_uq/);
    await expect(
      owner.query(`insert into users (full_name, username, email, password_hash) values ('Y','ANA','otra@x.com','h')`),
    ).rejects.toThrow(/users_username_lower_uq/);
  });

  it('una membresía tiene un solo rol (D-2)', async () => {
    const u = await owner.query(`insert into users (full_name, username, email, password_hash) values ('R','rol','rol@x.com','h') returning id`);
    const m = await owner.query(`insert into company_memberships (company_id, user_id) values ($1,$2) returning id`, [companyA, u.rows[0].id]);
    const roles = await owner.query(`select id from roles where company_id is null order by code`);
    await owner.query(`insert into membership_roles (membership_id, role_id) values ($1,$2)`, [m.rows[0].id, roles.rows[0].id]);
    await expect(
      owner.query(`insert into membership_roles (membership_id, role_id) values ($1,$2)`, [m.rows[0].id, roles.rows[1].id]),
    ).rejects.toThrow(/membership_roles_single_role_uq/);
  });

  it('la semilla crea los 4 roles de sistema con la matriz de permisos', async () => {
    const r = await owner.query(`
      select r.code, count(rp.permission_id)::int as n from roles r
      left join role_permissions rp on rp.role_id = r.id where r.company_id is null group by r.code order by r.code`);
    // La semilla refleja exactamente la matriz de @modulares/permissions.
    expect(r.rows).toEqual(
      [...ROLE_CODES].sort().map((code) => ({ code, n: ROLE_PERMISSIONS[code].length })),
    );
    expect(ROLE_PERMISSIONS.ADMIN).toHaveLength(16);
  });
});

describe('catálogo (Fase 2)', () => {
  const uid = '00000000-0000-0000-0000-000000000001';

  it('materiales y categorías quedan aislados por empresa y no se pueden borrar', async () => {
    await owner.query(`insert into materials (company_id, code, name, created_by) values ($1,'M1','Material A',$3), ($2,'M1','Material B',$3)`, [companyA, companyB, uid]);
    const r = await asTenant(companyA, () => app.query('select name from materials'));
    expect(r.rows.map((x) => x.name)).toEqual(['Material A']);
    await expect(app.query('delete from materials')).rejects.toThrow(/permission denied/);
    await expect(app.query('delete from component_categories')).rejects.toThrow(/permission denied/);
  });

  it('el código es único por empresa sin importar mayúsculas', async () => {
    await expect(
      owner.query(`insert into materials (company_id, code, name, created_by) values ($1,'m1','Repetido',$2)`, [companyA, uid]),
    ).rejects.toThrow(/materials_company_code_uq/);
  });

  it('una categoría no puede colgar de una categoría de otra empresa ni de sí misma', async () => {
    const b = await owner.query(`insert into component_categories (company_id, code, name, created_by) values ($1,'RB','Raíz B',$2) returning id`, [companyB, uid]);
    await expect(
      owner.query(`insert into component_categories (company_id, parent_id, code, name, created_by) values ($1,$2,'HA','Hija A',$3)`, [companyA, b.rows[0].id, uid]),
    ).rejects.toThrow(/misma empresa/);
    await expect(
      owner.query(`update component_categories set parent_id = id where id = $1`, [b.rows[0].id]),
    ).rejects.toThrow(/not_self_parent|misma empresa/);
  });

  it('los estados solo admiten valores válidos', async () => {
    await expect(owner.query(`update materials set status='BORRADO'`)).rejects.toThrow(/materials_status_ck/);
  });
});

describe('componentes (Fase 2)', () => {
  const uid = '00000000-0000-0000-0000-000000000002';

  it('un componente no puede usar material ni categoría de otra empresa', async () => {
    const matB = await owner.query(`insert into materials (company_id, code, name, created_by) values ($1,'MB2','Material B2',$2) returning id`, [companyB, uid]);
    await expect(
      owner.query(`insert into components (company_id, modular_code, name, material_id, created_by) values ($1,'X-1','Pieza',$2,$3)`, [companyA, matB.rows[0].id, uid]),
    ).rejects.toThrow(/misma empresa/);
    const comp = await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'X-2','Pieza',$2) returning id`, [companyA, uid]);
    const catB = await owner.query(`insert into component_categories (company_id, code, name, created_by) values ($1,'CB2','Cat B2',$2) returning id`, [companyB, uid]);
    await expect(
      owner.query(`insert into component_category_links (company_id, component_id, category_id) values ($1,$2,$3)`, [companyA, comp.rows[0].id, catB.rows[0].id]),
    ).rejects.toThrow(/misma empresa/);
  });

  it('los componentes quedan aislados por empresa y no se pueden borrar', async () => {
    const r = await asTenant(companyB, () => app.query('select id from components'));
    expect(r.rowCount).toBe(0);
    await expect(app.query('delete from components')).rejects.toThrow(/permission denied/);
    await expect(app.query('delete from component_files')).rejects.toThrow(/permission denied/);
  });
});

describe('familias, compatibilidades y solicitudes (Fase 2)', () => {
  const uid = '00000000-0000-0000-0000-000000000003';

  it('una compatibilidad solo une componente y familia de la misma empresa', async () => {
    const comp = await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'F-1','Pieza',$2) returning id`, [companyA, uid]);
    const famB = await owner.query(`insert into furniture_families (company_id, code, name, created_by) values ($1,'FB','Familia B',$2) returning id`, [companyB, uid]);
    await expect(
      owner.query(`insert into component_compatibilities (company_id, component_id, furniture_family_id, created_by) values ($1,$2,$3,$4)`, [companyA, comp.rows[0].id, famB.rows[0].id, uid]),
    ).rejects.toThrow(/misma empresa/);
    const famA = await owner.query(`insert into furniture_families (company_id, code, name, created_by) values ($1,'FA','Familia A',$2) returning id`, [companyA, uid]);
    await owner.query(`insert into component_compatibilities (company_id, component_id, furniture_family_id, created_by) values ($1,$2,$3,$4)`, [companyA, comp.rows[0].id, famA.rows[0].id, uid]);
    await expect(
      owner.query(`insert into component_compatibilities (company_id, component_id, furniture_family_id, created_by) values ($1,$2,$3,$4)`, [companyA, comp.rows[0].id, famA.rows[0].id, uid]),
    ).rejects.toThrow(/duplicate key/);
  });

  it('una solicitud no puede proponer material de otra empresa ni tener estados inválidos', async () => {
    const matB = await owner.query(`insert into materials (company_id, code, name, created_by) values ($1,'MB3','Material B3',$2) returning id`, [companyB, uid]);
    await expect(
      owner.query(`insert into component_requests (company_id, requested_by, name, proposed_material_id) values ($1,$2,'Pieza',$3)`, [companyA, uid, matB.rows[0].id]),
    ).rejects.toThrow(/misma empresa/);
    await expect(owner.query(`insert into component_requests (company_id, requested_by, name, status) values ($1,$2,'Pieza','OK')`, [companyA, uid])).rejects.toThrow(/check constraint/);
    await expect(owner.query(`insert into furniture_families (company_id, code, name, created_by, status) values ($1,'FX','X',$2,'BORRADO')`, [companyA, uid])).rejects.toThrow(/check constraint/);
  });

  it('quedan aisladas por empresa y no se pueden borrar', async () => {
    for (const t of ['furniture_families', 'component_compatibilities', 'component_requests']) {
      const r = await asTenant(companyB, () => app.query(`select company_id from ${t}`));
      expect(r.rows.every((x) => x.company_id === companyB)).toBe(true);
      await expect(app.query(`delete from ${t}`)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('recuperar al administrador inicial desde el alojamiento', () => {
  it('cambia la contraseña, desbloquea, cierra sesiones y lo audita', async () => {
    const { resetAdminPassword } = await import('../src/scripts/deploy');
    const { createDb, createPool } = await import('../src/client');
    const argon2 = (await import('argon2')).default;
    const u = await owner.query(
      `insert into users (full_name, username, email, password_hash, failed_login_count, locked_until) values ('Admin','reset.admin','reset.admin@test.local','x',5, now() + interval '1 hour') returning id`,
    );
    const id = u.rows[0].id;
    const pool = createPool(ownerUrl, 1);
    try {
      await resetAdminPassword(createDb(pool), id, 'nueva-clave-2026');
    } finally {
      await pool.end();
    }
    const r = await owner.query('select password_hash, failed_login_count, locked_until from users where id=$1', [id]);
    expect(await argon2.verify(r.rows[0].password_hash, 'nueva-clave-2026')).toBe(true);
    expect(r.rows[0].failed_login_count).toBe(0);
    expect(r.rows[0].locked_until).toBeNull();
    const a = await owner.query(`select action from audit_logs where entity_id=$1`, [id]);
    expect(a.rows.map((x) => x.action)).toEqual(['auth.password_reset']);
  });
});

describe('favoritos (Fase 2)', () => {
  it('cada persona solo ve su propia lista y solo con componentes de su empresa', async () => {
    const u1 = (await owner.query(`insert into users (full_name, username, email, password_hash) values ('U1','fav.u1','fav.u1@test.local','x') returning id`)).rows[0].id;
    const u2 = (await owner.query(`insert into users (full_name, username, email, password_hash) values ('U2','fav.u2','fav.u2@test.local','x') returning id`)).rows[0].id;
    const comp = (await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'FAV-1','Pieza',$2) returning id`, [companyA, u1])).rows[0].id;
    const compB = (await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'FAV-B','Pieza',$2) returning id`, [companyB, u1])).rows[0].id;
    await owner.query(`insert into component_favorites (company_id, user_id, component_id) values ($1,$2,$3), ($1,$4,$3)`, [companyA, u1, comp, u2]);
    await expect(owner.query(`insert into component_favorites (company_id, user_id, component_id) values ($1,$2,$3)`, [companyA, u1, compB])).rejects.toThrow(/misma empresa/);
    await app.query('begin');
    try {
      await app.query(`select set_config('app.company_id', $1, true), set_config('app.user_id', $2, true)`, [companyA, u1]);
      const r = await app.query('select user_id from component_favorites');
      expect(r.rows.map((x) => x.user_id)).toEqual([u1]);
      // No puede borrar ni crear favoritos de otra persona.
      expect((await app.query('delete from component_favorites where user_id = $1', [u2])).rowCount).toBe(0);
      await expect(app.query(`insert into component_favorites (company_id, user_id, component_id) values ($1,$2,$3)`, [companyA, u2, comp])).rejects.toThrow(/row-level security/);
    } finally {
      await app.query('rollback');
    }
  });
});

describe('módulos (Fase 3)', () => {
  const uid = '00000000-0000-0000-0000-000000000004';

  it('una versión aprobada no se modifica y su desglose no se cambia ni se borra', async () => {
    const m = (await owner.query(`insert into modules (company_id, module_code, name, created_by) values ($1,'MOD-T1','Módulo',$2) returning id`, [companyA, uid])).rows[0].id;
    const v = (await owner.query(`insert into module_versions (company_id, module_id, version_number, created_by) values ($1,$2,1,$3) returning id`, [companyA, m, uid])).rows[0].id;
    await expect(owner.query(`update module_versions set seat_count = 4 where id = $1`, [v])).rejects.toThrow(/no se modifica/);
    await expect(owner.query(`insert into module_versions (company_id, module_id, version_number, created_by) values ($1,$2,1,$3)`, [companyA, m, uid])).rejects.toThrow(/duplicate key/);
    expect((await app.query('update module_version_components set quantity = 1')).rowCount).toBe(0);
    // Sin contexto de empresa la aplicación no alcanza ninguna línea; con él, el disparador protege las aprobadas (ver borradores).
    expect((await app.query('delete from module_version_components')).rowCount).toBe(0);
    await expect(app.query('delete from modules')).rejects.toThrow(/permission denied/);
  });

  it('el desglose solo usa componentes de la misma empresa y cantidades positivas', async () => {
    const m = (await owner.query(`insert into modules (company_id, module_code, name, created_by) values ($1,'MOD-T2','Módulo',$2) returning id`, [companyA, uid])).rows[0].id;
    // Versión y desglose en la misma transacción, como hace la aplicación.
    await owner.query('begin');
    const v = (await owner.query(`insert into module_versions (company_id, module_id, version_number, created_by) values ($1,$2,1,$3) returning id`, [companyA, m, uid])).rows[0].id;
    const cA = (await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'MT-1','Pieza',$2) returning id`, [companyA, uid])).rows[0].id;
    const cB = (await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'MT-B','Pieza',$2) returning id`, [companyB, uid])).rows[0].id;
    await owner.query('savepoint s1');
    await expect(owner.query(`insert into module_version_components (company_id, module_version_id, component_id, quantity) values ($1,$2,$3,1)`, [companyA, v, cB])).rejects.toThrow(/misma empresa/);
    await owner.query('rollback to savepoint s1');
    await expect(owner.query(`insert into module_version_components (company_id, module_version_id, component_id, quantity) values ($1,$2,$3,0)`, [companyA, v, cA])).rejects.toThrow(/check constraint/);
    await owner.query('rollback');
    const r = await asTenant(companyB, () => app.query('select id from modules'));
    expect(r.rowCount).toBe(0);
  });
});

describe('borradores de módulos (Fase 3)', () => {
  const uid = '00000000-0000-0000-0000-000000000005';

  it('el desglose de un borrador se cambia; el de una versión aprobada no, ni siquiera añadiendo líneas después', async () => {
    const comp = (await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'BR-1','Pieza',$2) returning id`, [companyA, uid])).rows[0].id;
    const comp2 = (await owner.query(`insert into components (company_id, modular_code, name, created_by) values ($1,'BR-2','Pieza',$2) returning id`, [companyA, uid])).rows[0].id;
    const draft = (await owner.query(`insert into modules (company_id, name, publication_status, created_by) values ($1,'Borrador','PRIVATE',$2) returning id`, [companyA, uid])).rows[0].id;
    const dv = (await owner.query(`insert into module_versions (company_id, module_id, version_number, status, created_by) values ($1,$2,1,'DRAFT',$3) returning id`, [companyA, draft, uid])).rows[0].id;
    await owner.query(`insert into module_version_components (company_id, module_version_id, component_id, quantity) values ($1,$2,$3,1)`, [companyA, dv, comp]);
    await owner.query(`update module_version_components set quantity = 2 where module_version_id = $1`, [dv]);
    await owner.query(`delete from module_version_components where module_version_id = $1`, [dv]);

    const off = (await owner.query(`insert into modules (company_id, module_code, name, created_by) values ($1,'MOD-BR','Oficial',$2) returning id`, [companyA, uid])).rows[0].id;
    await owner.query('begin');
    const ov = (await owner.query(`insert into module_versions (company_id, module_id, version_number, created_by) values ($1,$2,1,$3) returning id`, [companyA, off, uid])).rows[0].id;
    await owner.query(`insert into module_version_components (company_id, module_version_id, component_id, quantity) values ($1,$2,$3,1)`, [companyA, ov, comp]);
    await owner.query('commit');
    // Fuera de la transacción que creó la versión ya no se puede cambiar ni añadir.
    await expect(owner.query(`update module_version_components set quantity = 5 where module_version_id = $1`, [ov])).rejects.toThrow(/no se modifica/);
    await expect(owner.query(`delete from module_version_components where module_version_id = $1`, [ov])).rejects.toThrow(/no se modifica/);
    await expect(owner.query(`insert into module_version_components (company_id, module_version_id, component_id, quantity) values ($1,$2,$3,1)`, [companyA, ov, comp2])).rejects.toThrow(/no se modifica/);
  });

  it('un módulo oficial necesita código; un borrador no', async () => {
    await expect(owner.query(`insert into modules (company_id, name, created_by) values ($1,'Sin código',$2)`, [companyA, uid])).rejects.toThrow(/check constraint/);
  });
});

describe('configuraciones completas (Fase 3)', () => {
  const uid = '00000000-0000-0000-0000-000000000006';

  it('solo enfrentadas o isla; una prueba siempre vence; solo usa versiones aprobadas de módulos', async () => {
    const ins = (arr: string, status = 'PUBLISHED', code: string | null = 'CONF-X', exp: string | null = null) =>
      owner.query(`insert into furniture_configurations (company_id, configuration_code, name, arrangement_type, publication_status, expires_at, created_by) values ($1,$2,'C',$3,$4,$5,$6) returning id`, [companyA, code, arr, status, exp, uid]);
    await expect(ins('L_SHAPE', 'PUBLISHED', 'CONF-L')).rejects.toThrow(/check constraint/);
    await expect(ins('ISLAND', 'TEST', null, null)).rejects.toThrow(/check constraint/);
    await expect(ins('FACING', 'PUBLISHED', null)).rejects.toThrow(/check constraint/);
    const cfg = (await ins('ISLAND', 'TEST', null, new Date(Date.now() + 86400000).toISOString())).rows[0].id;
    const cv = (await owner.query(`insert into configuration_versions (company_id, configuration_id, version_number, status, created_by) values ($1,$2,1,'DRAFT',$3) returning id`, [companyA, cfg, uid])).rows[0].id;
    const m = (await owner.query(`insert into modules (company_id, name, publication_status, created_by) values ($1,'Borrador','PRIVATE',$2) returning id`, [companyA, uid])).rows[0].id;
    const mv = (await owner.query(`insert into module_versions (company_id, module_id, version_number, status, created_by) values ($1,$2,1,'DRAFT',$3) returning id`, [companyA, m, uid])).rows[0].id;
    await expect(owner.query(`insert into configuration_version_modules (company_id, configuration_version_id, module_version_id, quantity) values ($1,$2,$3,1)`, [companyA, cv, mv])).rejects.toThrow(/versiones aprobadas/);
  });

  it('el contenido de una versión aprobada no cambia', async () => {
    const off = (await owner.query(`insert into modules (company_id, module_code, name, created_by) values ($1,'MOD-CF','Oficial',$2) returning id`, [companyA, uid])).rows[0].id;
    const mv = (await owner.query(`insert into module_versions (company_id, module_id, version_number, created_by) values ($1,$2,1,$3) returning id`, [companyA, off, uid])).rows[0].id;
    const cfg = (await owner.query(`insert into furniture_configurations (company_id, configuration_code, name, arrangement_type, created_by) values ($1,'CONF-AP','C','FACING',$2) returning id`, [companyA, uid])).rows[0].id;
    await owner.query('begin');
    const cv = (await owner.query(`insert into configuration_versions (company_id, configuration_id, version_number, created_by) values ($1,$2,1,$3) returning id`, [companyA, cfg, uid])).rows[0].id;
    await owner.query(`insert into configuration_version_modules (company_id, configuration_version_id, module_version_id, quantity) values ($1,$2,$3,2)`, [companyA, cv, mv]);
    await owner.query('commit');
    await expect(owner.query(`update configuration_version_modules set quantity = 3 where configuration_version_id = $1`, [cv])).rejects.toThrow(/no se modifica/);
    await expect(owner.query(`delete from configuration_version_modules where configuration_version_id = $1`, [cv])).rejects.toThrow(/no se modifica/);
    await expect(owner.query(`update configuration_versions set seat_count = 9 where id = $1`, [cv])).rejects.toThrow(/no se modifica/);
  });

  it('un aviso solo lo lee y lo marca su destinatario', async () => {
    const mk = async (u: string) => {
      const id = (await owner.query(`insert into users (full_name, username, email, password_hash) values ('N',$1,$2,'h') returning id`, [u, `${u}@x.com`])).rows[0].id;
      await owner.query(`insert into company_memberships (company_id, user_id, status) values ($1,$2,'ACTIVE')`, [companyA, id]);
      return id as string;
    };
    const ana = await mk('aviso-ana');
    const beto = await mk('aviso-beto');
    await owner.query(`insert into notifications (company_id, recipient_id, notification_type, title) values ($1,$2,'t','Para Ana')`, [companyA, ana]);
    const as = async <T>(user: string, fn: () => Promise<T>) => {
      await app.query('begin');
      try {
        await app.query(`select set_config('app.company_id', $1, true), set_config('app.user_id', $2, true)`, [companyA, user]);
        return await fn();
      } finally {
        await app.query('rollback');
      }
    };
    expect((await as(ana, () => app.query('select title from notifications'))).rows).toEqual([{ title: 'Para Ana' }]);
    expect((await as(beto, () => app.query('select title from notifications'))).rows).toEqual([]);
    expect((await as(beto, () => app.query('update notifications set read_at = now()'))).rowCount).toBe(0);
    await expect(app.query('delete from notifications')).rejects.toThrow(/permission denied/);
  });
});
