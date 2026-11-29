import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import { componentCompatibilities, components, furnitureFamilies, users, withTenant, type Db, type Tx } from '@modulares/db';
import type { CatalogStatus, CompatibilityView, FamilyInput, FamilyView } from '@modulares/contracts';
import { DB } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import type { Meta } from '../identity/auth.service';
import { likeTerm } from './catalog.service';

const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && ((e as { code?: string }).code === '23505' || (e as { cause?: { code?: string } }).cause?.code === '23505');

/**
 * Familias de mobiliario y compatibilidades componente ↔ familia
 * (Documento 03 §5, Documento 04 §5). Las familias las administra el
 * administrador; las compatibilidades, diseñador y administrador. Ninguna
 * compatibilidad se deduce sola: solo existen las que alguien marca.
 */
@Injectable()
export class FamiliesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private tx<T>(a: AuthContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, fn).catch((e: unknown) => {
      if (isUniqueViolation(e)) throw Errors.conflict('CODE_TAKEN', 'Ese código ya existe en la empresa');
      throw e;
    });
  }

  private log(a: AuthContext, tx: Tx, action: string, entityType: string, entityId: string, before: unknown, after: unknown, meta: Meta) {
    return this.audit.record(
      { companyId: a.companyId, actorId: a.userId, action, entityType, entityId, before, after, ip: meta.ip, userAgent: meta.userAgent },
      tx,
    );
  }

  /* ───── Familias ───── */

  private count = sql<number>`(select count(*)::int from component_compatibilities k join components c on c.id = k.component_id
    where k.furniture_family_id = "furniture_families"."id" and k.status = 'ACTIVE' and c.status = 'ACTIVE')`;

  private view(f: typeof furnitureFamilies.$inferSelect, componentCount: number): FamilyView {
    return {
      id: f.id,
      code: f.code,
      name: f.name,
      description: f.description,
      status: f.status as CatalogStatus,
      componentCount,
      updatedAt: (f.updatedAt ?? f.createdAt).toISOString(),
    };
  }

  private async one(tx: Tx, a: AuthContext, id: string) {
    const [r] = await tx
      .select({ f: furnitureFamilies, n: this.count })
      .from(furnitureFamilies)
      .where(and(eq(furnitureFamilies.id, id), eq(furnitureFamilies.companyId, a.companyId)));
    if (!r) throw Errors.notFound();
    return this.view(r.f, r.n);
  }

  list(a: AuthContext, status: CatalogStatus | 'ALL', q?: string) {
    return this.tx(a, async (tx) => {
      const conds = [eq(furnitureFamilies.companyId, a.companyId)];
      if (status !== 'ALL') conds.push(eq(furnitureFamilies.status, status));
      if (q) conds.push(or(ilike(furnitureFamilies.code, likeTerm(q)), ilike(furnitureFamilies.name, likeTerm(q)))!);
      const rows = await tx
        .select({ f: furnitureFamilies, n: this.count })
        .from(furnitureFamilies)
        .where(and(...conds))
        .orderBy(asc(furnitureFamilies.name))
        .limit(500);
      return rows.map((r) => this.view(r.f, r.n));
    });
  }

  create(a: AuthContext, input: FamilyInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [f] = await tx.insert(furnitureFamilies).values({ ...input, companyId: a.companyId, createdBy: a.userId }).returning();
      await this.log(a, tx, 'catalog.family_created', 'furniture_family', f!.id, null, input, meta);
      return this.view(f!, 0);
    });
  }

  update(a: AuthContext, id: string, input: FamilyInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [f] = await tx
        .select()
        .from(furnitureFamilies)
        .where(and(eq(furnitureFamilies.id, id), eq(furnitureFamilies.companyId, a.companyId)))
        .for('update');
      if (!f) throw Errors.notFound();
      if (f.status !== 'ACTIVE') throw Errors.conflict('FAMILY_ARCHIVED', 'Recupera la familia antes de editarla');
      await tx.update(furnitureFamilies).set({ ...input, updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureFamilies.id, id));
      await this.log(a, tx, 'catalog.family_updated', 'furniture_family', id, { code: f.code, name: f.name, description: f.description }, input, meta);
      return this.one(tx, a, id);
    });
  }

  setStatus(a: AuthContext, id: string, status: CatalogStatus, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [f] = await tx
        .select()
        .from(furnitureFamilies)
        .where(and(eq(furnitureFamilies.id, id), eq(furnitureFamilies.companyId, a.companyId)))
        .for('update');
      if (!f) throw Errors.notFound();
      if (f.status !== status) {
        await tx.update(furnitureFamilies).set({ status, updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureFamilies.id, id));
        const action = status === 'ARCHIVED' ? 'catalog.family_archived' : 'catalog.family_restored';
        await this.log(a, tx, action, 'furniture_family', id, { status: f.status }, { status }, meta);
      }
      return this.one(tx, a, id);
    });
  }

  /* ───── Compatibilidades de un componente ───── */

  listCompatibilities(a: AuthContext, componentId: string) {
    return this.tx(a, async (tx) => {
      await this.component(tx, a, componentId);
      return this.compatibilities(tx, componentId);
    });
  }

  private async compatibilities(tx: Tx, componentId: string): Promise<CompatibilityView[]> {
    const rows = await tx
      .select({ k: componentCompatibilities, f: furnitureFamilies, fullName: users.fullName })
      .from(componentCompatibilities)
      .innerJoin(furnitureFamilies, eq(furnitureFamilies.id, componentCompatibilities.furnitureFamilyId))
      .innerJoin(users, sql`${users.id} = coalesce(${componentCompatibilities.updatedBy}, ${componentCompatibilities.createdBy})`)
      .where(and(eq(componentCompatibilities.componentId, componentId), eq(componentCompatibilities.status, 'ACTIVE')))
      .orderBy(asc(furnitureFamilies.name));
    return rows.map((r) => ({
      id: r.k.id,
      family: { id: r.f.id, code: r.f.code, name: r.f.name, status: r.f.status as CatalogStatus },
      createdBy: { id: r.k.updatedBy ?? r.k.createdBy, fullName: r.fullName },
      createdAt: (r.k.updatedAt ?? r.k.createdAt).toISOString(),
    }));
  }

  private async component(tx: Tx, a: AuthContext, id: string) {
    const [c] = await tx
      .select({ id: components.id, status: components.status, modularCode: components.modularCode })
      .from(components)
      .where(and(eq(components.id, id), eq(components.companyId, a.companyId)));
    if (!c) throw Errors.notFound();
    return c;
  }

  /** Marca el componente como compatible con una familia activa. Volver a marcar una quitada la recupera. */
  addCompatibility(a: AuthContext, componentId: string, familyId: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      const c = await this.component(tx, a, componentId);
      if (c.status !== 'ACTIVE') throw Errors.conflict('COMPONENT_ARCHIVED', 'Recupera el componente antes de editarlo');
      const [f] = await tx
        .select()
        .from(furnitureFamilies)
        .where(and(eq(furnitureFamilies.id, familyId), eq(furnitureFamilies.companyId, a.companyId)));
      if (!f) throw new AppError(HttpStatus.BAD_REQUEST, 'FAMILY_NOT_FOUND', 'La familia no existe');
      if (f.status !== 'ACTIVE') throw Errors.conflict('FAMILY_ARCHIVED', 'La familia está archivada');
      const [existing] = await tx
        .select()
        .from(componentCompatibilities)
        .where(and(eq(componentCompatibilities.componentId, componentId), eq(componentCompatibilities.furnitureFamilyId, familyId)))
        .for('update');
      if (existing?.status === 'ACTIVE') throw Errors.conflict('COMPATIBILITY_EXISTS', 'Ya está marcada como compatible');
      if (existing) {
        await tx
          .update(componentCompatibilities)
          .set({ status: 'ACTIVE', updatedAt: new Date(), updatedBy: a.userId })
          .where(eq(componentCompatibilities.id, existing.id));
      } else {
        await tx.insert(componentCompatibilities).values({ companyId: a.companyId, componentId, furnitureFamilyId: familyId, createdBy: a.userId });
      }
      await this.log(a, tx, 'catalog.compatibility_added', 'component', componentId, null, { family: f.code }, meta);
      return this.compatibilities(tx, componentId);
    });
  }

  removeCompatibility(a: AuthContext, componentId: string, compatibilityId: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [r] = await tx
        .select({ k: componentCompatibilities, code: furnitureFamilies.code })
        .from(componentCompatibilities)
        .innerJoin(furnitureFamilies, eq(furnitureFamilies.id, componentCompatibilities.furnitureFamilyId))
        .where(
          and(
            eq(componentCompatibilities.id, compatibilityId),
            eq(componentCompatibilities.componentId, componentId),
            eq(componentCompatibilities.companyId, a.companyId),
          ),
        )
        .for('update', { of: componentCompatibilities });
      if (!r) throw Errors.notFound();
      if (r.k.status === 'ACTIVE') {
        await tx
          .update(componentCompatibilities)
          .set({ status: 'ARCHIVED', updatedAt: new Date(), updatedBy: a.userId })
          .where(eq(componentCompatibilities.id, compatibilityId));
        await this.log(a, tx, 'catalog.compatibility_removed', 'component', componentId, { family: r.code }, null, meta);
      }
      return this.compatibilities(tx, componentId);
    });
  }
}
