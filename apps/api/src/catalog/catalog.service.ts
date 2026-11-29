import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import {
  componentCategories,
  componentCategoryProposals,
  materials,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@modulares/db';
import type {
  CategoryInput,
  CategoryProposalInput,
  CategoryProposalView,
  CategoryView,
  CatalogStatus,
  MaterialInput,
  MaterialView,
} from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { DB } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import type { Meta } from '../identity/auth.service';

type StatusFilter = CatalogStatus | 'ALL';

const materialView = (m: typeof materials.$inferSelect): MaterialView => ({
  id: m.id,
  code: m.code,
  name: m.name,
  description: m.description,
  status: m.status as CatalogStatus,
  updatedAt: (m.updatedAt ?? m.createdAt).toISOString(),
});

const categoryView = (c: typeof componentCategories.$inferSelect): CategoryView => ({
  id: c.id,
  parentId: c.parentId,
  code: c.code,
  name: c.name,
  description: c.description,
  sortOrder: c.sortOrder,
  status: c.status as CatalogStatus,
});

/** Escapa comodines de LIKE en el texto de búsqueda. */
export const likeTerm = (q: string) => `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;

const codeTaken = () => Errors.conflict('CODE_TAKEN', 'Ese código ya existe en la empresa');
const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && ((e as { code?: string }).code === '23505' || (e as { cause?: { code?: string } }).cause?.code === '23505');

/**
 * Materiales, categorías y propuestas de categoría (Documento 04 §5).
 * Solo el administrador crea o modifica el catálogo oficial; el diseñador propone.
 * Nada se borra: se archiva. Todo cambio queda en la auditoría.
 */
@Injectable()
export class CatalogService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private tx<T>(a: AuthContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, fn).catch((e: unknown) => {
      if (isUniqueViolation(e)) throw codeTaken();
      throw e;
    });
  }

  private log(a: AuthContext, tx: Tx, action: string, entityType: string, entityId: string, before: unknown, after: unknown, meta: Meta, reason?: string) {
    return this.audit.record(
      { companyId: a.companyId, actorId: a.userId, action, entityType, entityId, before, after, reason, ip: meta.ip, userAgent: meta.userAgent },
      tx,
    );
  }

  /* ───── Materiales ───── */

  listMaterials(a: AuthContext, status: StatusFilter, q?: string) {
    return this.tx(a, async (tx) => {
      const conds = [eq(materials.companyId, a.companyId)];
      if (status !== 'ALL') conds.push(eq(materials.status, status));
      if (q) conds.push(or(ilike(materials.code, likeTerm(q)), ilike(materials.name, likeTerm(q)))!);
      const rows = await tx.select().from(materials).where(and(...conds)).orderBy(asc(materials.name));
      return rows.map(materialView);
    });
  }

  createMaterial(a: AuthContext, input: MaterialInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [m] = await tx.insert(materials).values({ ...input, companyId: a.companyId, createdBy: a.userId }).returning();
      await this.log(a, tx, 'catalog.material_created', 'material', m!.id, null, materialView(m!), meta);
      return materialView(m!);
    });
  }

  updateMaterial(a: AuthContext, id: string, input: MaterialInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const before = await this.lockMaterial(tx, a, id);
      const [m] = await tx
        .update(materials)
        .set({ ...input, updatedAt: new Date(), updatedBy: a.userId })
        .where(and(eq(materials.id, id), eq(materials.companyId, a.companyId)))
        .returning();
      await this.log(a, tx, 'catalog.material_updated', 'material', id, materialView(before), materialView(m!), meta);
      return materialView(m!);
    });
  }

  setMaterialStatus(a: AuthContext, id: string, status: CatalogStatus, meta: Meta) {
    return this.tx(a, async (tx) => {
      const before = await this.lockMaterial(tx, a, id);
      if (before.status === status) return materialView(before);
      const [m] = await tx
        .update(materials)
        .set({ status, updatedAt: new Date(), updatedBy: a.userId })
        .where(and(eq(materials.id, id), eq(materials.companyId, a.companyId)))
        .returning();
      const action = status === 'ARCHIVED' ? 'catalog.material_archived' : 'catalog.material_restored';
      await this.log(a, tx, action, 'material', id, { status: before.status }, { status }, meta);
      return materialView(m!);
    });
  }

  private async lockMaterial(tx: Tx, a: AuthContext, id: string) {
    const [m] = await tx.select().from(materials).where(and(eq(materials.id, id), eq(materials.companyId, a.companyId))).for('update');
    if (!m) throw Errors.notFound();
    return m;
  }

  /* ───── Categorías ───── */

  listCategories(a: AuthContext, status: StatusFilter) {
    return this.tx(a, async (tx) => {
      const conds = [eq(componentCategories.companyId, a.companyId)];
      if (status !== 'ALL') conds.push(eq(componentCategories.status, status));
      const rows = await tx
        .select()
        .from(componentCategories)
        .where(and(...conds))
        .orderBy(asc(componentCategories.sortOrder), asc(componentCategories.name));
      return rows.map(categoryView);
    });
  }

  createCategory(a: AuthContext, input: CategoryInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      if (input.parentId) await this.assertActiveParent(tx, a, input.parentId);
      const [c] = await tx.insert(componentCategories).values({ ...input, companyId: a.companyId, createdBy: a.userId }).returning();
      await this.log(a, tx, 'catalog.category_created', 'component_category', c!.id, null, categoryView(c!), meta);
      return categoryView(c!);
    });
  }

  updateCategory(a: AuthContext, id: string, input: CategoryInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const before = await this.lockCategory(tx, a, id);
      if (input.parentId && input.parentId !== before.parentId) {
        await this.assertActiveParent(tx, a, input.parentId);
        await this.assertNotDescendant(tx, a, id, input.parentId);
      }
      const [c] = await tx
        .update(componentCategories)
        .set({ ...input, updatedAt: new Date(), updatedBy: a.userId })
        .where(and(eq(componentCategories.id, id), eq(componentCategories.companyId, a.companyId)))
        .returning();
      await this.log(a, tx, 'catalog.category_updated', 'component_category', id, categoryView(before), categoryView(c!), meta);
      return categoryView(c!);
    });
  }

  setCategoryStatus(a: AuthContext, id: string, status: CatalogStatus, meta: Meta) {
    return this.tx(a, async (tx) => {
      const before = await this.lockCategory(tx, a, id);
      if (before.status === status) return categoryView(before);
      if (status === 'ARCHIVED') {
        const [child] = await tx
          .select({ id: componentCategories.id })
          .from(componentCategories)
          .where(and(eq(componentCategories.companyId, a.companyId), eq(componentCategories.parentId, id), eq(componentCategories.status, 'ACTIVE')))
          .limit(1);
        if (child) throw Errors.conflict('CATEGORY_HAS_ACTIVE_CHILDREN', 'Archiva primero sus subcategorías');
      } else if (before.parentId) {
        const [p] = await tx.select({ status: componentCategories.status }).from(componentCategories).where(eq(componentCategories.id, before.parentId));
        if (p?.status !== 'ACTIVE') throw Errors.conflict('CATEGORY_PARENT_ARCHIVED', 'Recupera primero la categoría superior');
      }
      const [c] = await tx
        .update(componentCategories)
        .set({ status, updatedAt: new Date(), updatedBy: a.userId })
        .where(and(eq(componentCategories.id, id), eq(componentCategories.companyId, a.companyId)))
        .returning();
      const action = status === 'ARCHIVED' ? 'catalog.category_archived' : 'catalog.category_restored';
      await this.log(a, tx, action, 'component_category', id, { status: before.status }, { status }, meta);
      return categoryView(c!);
    });
  }

  private async lockCategory(tx: Tx, a: AuthContext, id: string) {
    const [c] = await tx
      .select()
      .from(componentCategories)
      .where(and(eq(componentCategories.id, id), eq(componentCategories.companyId, a.companyId)))
      .for('update');
    if (!c) throw Errors.notFound();
    return c;
  }

  private async assertActiveParent(tx: Tx, a: AuthContext, parentId: string) {
    const [p] = await tx
      .select({ status: componentCategories.status })
      .from(componentCategories)
      .where(and(eq(componentCategories.id, parentId), eq(componentCategories.companyId, a.companyId)));
    if (!p) throw new AppError(HttpStatus.BAD_REQUEST, 'CATEGORY_PARENT_NOT_FOUND', 'La categoría superior no existe');
    if (p.status !== 'ACTIVE') throw Errors.conflict('CATEGORY_PARENT_ARCHIVED', 'La categoría superior está archivada');
  }

  /** Impide ciclos: el nuevo padre no puede ser la propia categoría ni una de sus descendientes. */
  private async assertNotDescendant(tx: Tx, a: AuthContext, id: string, newParentId: string) {
    const r = await tx.execute<{ found: boolean }>(sql`
      with recursive sub as (
        select id from component_categories where id = ${id} and company_id = ${a.companyId}
        union all
        select c.id from component_categories c join sub on c.parent_id = sub.id where c.company_id = ${a.companyId}
      )
      select exists(select 1 from sub where id = ${newParentId}) as found`);
    if (r.rows[0]?.found) throw Errors.conflict('CATEGORY_CYCLE', 'Una categoría no puede quedar dentro de sí misma');
  }

  /* ───── Propuestas de categoría ───── */

  /** El administrador ve todas; quien propone ve solo las suyas. */
  listProposals(a: AuthContext, status?: 'PENDING' | 'APPROVED' | 'REJECTED') {
    const isAdmin = a.permissions.includes(PERMISSIONS.CATALOG_MANAGE);
    if (!isAdmin && !a.permissions.includes(PERMISSIONS.CATALOG_PROPOSE)) throw Errors.forbidden();
    return this.tx(a, async (tx) => {
      const parent = sql<string | null>`(select name from component_categories p where p.id = ${componentCategoryProposals.parentId})`;
      const conds = [eq(componentCategoryProposals.companyId, a.companyId)];
      if (!isAdmin) conds.push(eq(componentCategoryProposals.proposedBy, a.userId));
      if (status) conds.push(eq(componentCategoryProposals.status, status));
      const rows = await tx
        .select({ p: componentCategoryProposals, parentName: parent, fullName: users.fullName })
        .from(componentCategoryProposals)
        .innerJoin(users, eq(users.id, componentCategoryProposals.proposedBy))
        .where(and(...conds))
        .orderBy(desc(componentCategoryProposals.createdAt))
        .limit(200);
      return rows.map(
        (r): CategoryProposalView => ({
          id: r.p.id,
          parentId: r.p.parentId,
          parentName: r.parentName,
          name: r.p.name,
          description: r.p.description,
          status: r.p.status as CategoryProposalView['status'],
          proposedBy: { id: r.p.proposedBy, fullName: r.fullName },
          reviewNote: r.p.reviewNote,
          createdCategoryId: r.p.createdCategoryId,
          createdAt: r.p.createdAt.toISOString(),
          reviewedAt: r.p.reviewedAt?.toISOString() ?? null,
        }),
      );
    });
  }

  propose(a: AuthContext, input: CategoryProposalInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      if (input.parentId) await this.assertActiveParent(tx, a, input.parentId);
      const [p] = await tx.insert(componentCategoryProposals).values({ ...input, companyId: a.companyId, proposedBy: a.userId }).returning();
      await this.log(a, tx, 'catalog.category_proposed', 'component_category_proposal', p!.id, null, { name: p!.name, parentId: p!.parentId }, meta);
      return { id: p!.id };
    });
  }

  approveProposal(a: AuthContext, id: string, input: { code: string; name?: string; parentId?: string | null }, meta: Meta) {
    return this.tx(a, async (tx) => {
      const p = await this.lockPendingProposal(tx, a, id);
      const parentId = input.parentId === undefined ? p.parentId : input.parentId;
      if (parentId) await this.assertActiveParent(tx, a, parentId);
      const [c] = await tx
        .insert(componentCategories)
        .values({ companyId: a.companyId, parentId, code: input.code, name: input.name ?? p.name, description: p.description, createdBy: a.userId })
        .returning();
      await tx
        .update(componentCategoryProposals)
        .set({ status: 'APPROVED', reviewedBy: a.userId, reviewedAt: new Date(), createdCategoryId: c!.id })
        .where(eq(componentCategoryProposals.id, id));
      await this.log(a, tx, 'catalog.category_proposal_approved', 'component_category_proposal', id, { status: 'PENDING' }, { status: 'APPROVED', categoryId: c!.id }, meta);
      await this.log(a, tx, 'catalog.category_created', 'component_category', c!.id, null, categoryView(c!), meta);
      return categoryView(c!);
    });
  }

  rejectProposal(a: AuthContext, id: string, note: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.lockPendingProposal(tx, a, id);
      await tx
        .update(componentCategoryProposals)
        .set({ status: 'REJECTED', reviewedBy: a.userId, reviewedAt: new Date(), reviewNote: note })
        .where(eq(componentCategoryProposals.id, id));
      await this.log(a, tx, 'catalog.category_proposal_rejected', 'component_category_proposal', id, { status: 'PENDING' }, { status: 'REJECTED' }, meta, note);
    });
  }

  private async lockPendingProposal(tx: Tx, a: AuthContext, id: string) {
    const [p] = await tx
      .select()
      .from(componentCategoryProposals)
      .where(and(eq(componentCategoryProposals.id, id), eq(componentCategoryProposals.companyId, a.companyId)))
      .for('update');
    if (!p) throw Errors.notFound();
    if (p.status !== 'PENDING') throw Errors.conflict('PROPOSAL_ALREADY_REVIEWED', 'Esta propuesta ya fue revisada');
    return p;
  }
}
