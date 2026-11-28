import { sql } from 'drizzle-orm';
import type { Db, Tx } from './client';

export interface TenantContext {
  companyId: string;
  userId?: string;
}

/**
 * Ejecuta `fn` en una transacción con el contexto de empresa fijado para
 * Row Level Security. Es la segunda línea de defensa: los servicios filtran
 * además por company_id en cada consulta.
 */
export async function withTenant<T>(db: Db, ctx: TenantContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.company_id', ${ctx.companyId}, true)`);
    if (ctx.userId) await tx.execute(sql`select set_config('app.user_id', ${ctx.userId}, true)`);
    return fn(tx);
  });
}

/**
 * Contexto de sistema para flujos que aún no tienen empresa resuelta
 * (registro, login, verificación). Uso restringido al módulo de identidad.
 */
export async function withSystem<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.system', 'on', true)`);
    return fn(tx);
  });
}
