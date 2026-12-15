import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import {
  componentCategories,
  componentCategoryLinks,
  componentCodeSequences,
  componentCompatibilities,
  componentFavorites,
  furnitureFamilies,
  componentFiles,
  components,
  files,
  materials,
  withTenant,
  type Db,
  type Tx,
} from '@modulares/db';
import {
  COMPONENT_FILE_MIME,
  type CatalogStatus,
  type ComponentDetail,
  type ComponentFileType,
  type ComponentInput,
  type ComponentListQuery,
  type ComparedComponent,
  DIMENSION_KEYS,
  type ComponentSummary,
  type Dimensions,
} from '@modulares/contracts';
import { DB } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import type { Meta } from '../identity/auth.service';
import { FilesService } from '../files/files.service';
import { likeTerm } from './catalog.service';

const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && ((e as { code?: string }).code === '23505' || (e as { cause?: { code?: string } }).cause?.code === '23505');
const constraintOf = (e: unknown) => (e as { constraint?: string; cause?: { constraint?: string } }).constraint ?? (e as { cause?: { constraint?: string } }).cause?.constraint;

export type ComponentFilter = ComponentListQuery;

/**
 * Componentes oficiales (Documento 04 §5). Solo el administrador los crea y
 * edita; el resto consulta. Dos códigos visibles y buscables. Sin precios
 * hasta la Fase 4 y sin medidas inventadas: solo lo que escribe el administrador.
 */
@Injectable()
export class ComponentsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly filesService: FilesService,
  ) {}

  private tx<T>(a: AuthContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, fn).catch((e: unknown) => {
      if (isUniqueViolation(e)) {
        const c = constraintOf(e) ?? '';
        if (c.includes('manufacturing')) throw Errors.conflict('MANUFACTURING_CODE_TAKEN', 'Ese código de fabricación ya existe');
        throw Errors.conflict('CODE_TAKEN', 'Ese código ya existe en la empresa');
      }
      throw e;
    });
  }

  private log(a: AuthContext, tx: Tx, action: string, entityId: string, before: unknown, after: unknown, meta: Meta) {
    return this.audit.record(
      { companyId: a.companyId, actorId: a.userId, action, entityType: 'component', entityId, before, after, ip: meta.ip, userAgent: meta.userAgent },
      tx,
    );
  }

  /* ───── Consulta ───── */

  list(a: AuthContext, f: ComponentFilter) {
    return this.tx(a, async (tx) => {
      const conds = [eq(components.companyId, a.companyId)];
      if (f.status !== 'ALL') conds.push(eq(components.status, f.status));
      if (f.materialId) conds.push(eq(components.materialId, f.materialId));
      if (f.q) {
        const t = likeTerm(f.q);
        conds.push(or(ilike(components.modularCode, t), ilike(components.manufacturingCode, t), ilike(components.name, t), ilike(components.description, t))!);
      }
      if (f.familyId) {
        conds.push(
          sql`exists (select 1 from component_compatibilities k where k.component_id = ${components.id} and k.furniture_family_id = ${f.familyId} and k.status = 'ACTIVE')`,
        );
      }
      if (f.favorites) {
        conds.push(sql`exists (select 1 from component_favorites v where v.component_id = ${components.id} and v.user_id = ${a.userId})`);
      }
      if (f.hasPhoto) {
        conds.push(
          sql`exists (select 1 from component_files p where p.component_id = ${components.id} and p.file_type = 'PHOTO' and p.status = 'ACTIVE')`,
        );
      }
      // Rangos de medidas: un componente sin esa medida registrada no entra en un filtro por ella.
      for (const k of DIMENSION_KEYS) {
        const min = f[`min_${k}`];
        const max = f[`max_${k}`];
        if (min !== undefined) conds.push(sql`(${components.dimensions}->>${k})::numeric >= ${min}`);
        if (max !== undefined) conds.push(sql`(${components.dimensions}->>${k})::numeric <= ${max}`);
      }
      if (f.categoryId) {
        conds.push(
          sql`exists (select 1 from component_category_links l where l.component_id = ${components.id} and l.category_id = ${f.categoryId})`,
        );
      }
      const rows = await tx.select().from(components).where(and(...conds)).orderBy(asc(components.modularCode)).limit(500);
      return this.summaries(tx, a, rows);
    });
  }

  get(a: AuthContext, id: string): Promise<ComponentDetail> {
    return this.tx(a, (tx) => this.detail(tx, a, id));
  }

  private async detail(tx: Tx, a: AuthContext, id: string): Promise<ComponentDetail> {
    const [c] = await tx.select().from(components).where(and(eq(components.id, id), eq(components.companyId, a.companyId)));
    if (!c) throw Errors.notFound();
    const [summary] = await this.summaries(tx, a, [c]);
    const fileRows = await tx
      .select({ link: componentFiles, file: files })
      .from(componentFiles)
      .innerJoin(files, eq(files.id, componentFiles.fileId))
      .where(and(eq(componentFiles.componentId, id), eq(componentFiles.status, 'ACTIVE'), eq(files.status, 'ACTIVE')))
      .orderBy(asc(componentFiles.fileType), sql`${componentFiles.isPrimary} desc`, asc(componentFiles.createdAt));
    return {
      ...summary!,
      description: c.description,
      referencePrice: null,
      createdAt: c.createdAt.toISOString(),
      updatedAt: (c.updatedAt ?? c.createdAt).toISOString(),
      files: fileRows.map(({ link, file }) => ({
        id: link.id,
        fileId: file.id,
        fileType: link.fileType as ComponentFileType,
        isPrimary: link.isPrimary,
        versionLabel: link.versionLabel,
        originalName: file.originalName,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        createdAt: link.createdAt.toISOString(),
      })),
    };
  }

  private async summaries(tx: Tx, a: AuthContext, rows: Array<typeof components.$inferSelect>): Promise<ComponentSummary[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const favs = await tx
      .select({ id: componentFavorites.componentId })
      .from(componentFavorites)
      .where(and(eq(componentFavorites.userId, a.userId), inArray(componentFavorites.componentId, ids)));
    const photos = await tx
      .select({ componentId: componentFiles.componentId, storageKey: files.storageKey, originalName: files.originalName, mimeType: files.mimeType })
      .from(componentFiles)
      .innerJoin(files, eq(files.id, componentFiles.fileId))
      .where(
        and(
          inArray(componentFiles.componentId, ids),
          eq(componentFiles.fileType, 'PHOTO'),
          eq(componentFiles.isPrimary, true),
          eq(componentFiles.status, 'ACTIVE'),
          eq(files.status, 'ACTIVE'),
        ),
      );
    const thumbs = new Map<string, string>();
    for (const p of photos) thumbs.set(p.componentId, await this.filesService.signedUrlFor(p));
    const matIds = [...new Set(rows.map((r) => r.materialId).filter((x): x is string => !!x))];
    const mats = matIds.length
      ? await tx.select({ id: materials.id, code: materials.code, name: materials.name }).from(materials).where(inArray(materials.id, matIds))
      : [];
    const cats = await tx
      .select({ componentId: componentCategoryLinks.componentId, isPrimary: componentCategoryLinks.isPrimary, id: componentCategories.id, code: componentCategories.code, name: componentCategories.name })
      .from(componentCategoryLinks)
      .innerJoin(componentCategories, eq(componentCategories.id, componentCategoryLinks.categoryId))
      .where(inArray(componentCategoryLinks.componentId, ids))
      .orderBy(sql`${componentCategoryLinks.isPrimary} desc`, asc(componentCategories.name));
    return rows.map((r) => ({
      id: r.id,
      modularCode: r.modularCode,
      manufacturingCode: r.manufacturingCode,
      name: r.name,
      status: r.status as CatalogStatus,
      material: mats.find((m) => m.id === r.materialId) ?? null,
      categories: cats.filter((c) => c.componentId === r.id).map(({ componentId: _c, ...rest }) => rest),
      dimensions: (r.dimensions ?? {}) as Dimensions,
      isFavorite: favs.some((f) => f.id === r.id),
      thumbnailUrl: thumbs.get(r.id) ?? null,
    }));
  }

  /* ───── Favoritos (una lista personal por usuario) y comparador ───── */

  setFavorite(a: AuthContext, id: string, on: boolean) {
    return this.tx(a, async (tx) => {
      const [c] = await tx.select({ id: components.id }).from(components).where(and(eq(components.id, id), eq(components.companyId, a.companyId)));
      if (!c) throw Errors.notFound();
      if (on) {
        await tx.insert(componentFavorites).values({ companyId: a.companyId, userId: a.userId, componentId: id }).onConflictDoNothing();
      } else {
        await tx.delete(componentFavorites).where(and(eq(componentFavorites.userId, a.userId), eq(componentFavorites.componentId, id)));
      }
      return { isFavorite: on };
    });
  }

  /** Hasta 4 componentes lado a lado, en el orden pedido. */
  compare(a: AuthContext, ids: string[]): Promise<ComparedComponent[]> {
    return this.tx(a, async (tx) => {
      const rows = await tx.select().from(components).where(and(eq(components.companyId, a.companyId), inArray(components.id, ids)));
      if (rows.length !== ids.length) throw Errors.notFound();
      const sums = await this.summaries(tx, a, rows);
      const fams = await tx
        .select({ componentId: componentCompatibilities.componentId, id: furnitureFamilies.id, code: furnitureFamilies.code, name: furnitureFamilies.name })
        .from(componentCompatibilities)
        .innerJoin(furnitureFamilies, eq(furnitureFamilies.id, componentCompatibilities.furnitureFamilyId))
        .where(and(inArray(componentCompatibilities.componentId, ids), eq(componentCompatibilities.status, 'ACTIVE')))
        .orderBy(asc(furnitureFamilies.name));
      return ids.map((id) => {
        const r = rows.find((x) => x.id === id)!;
        return {
          ...sums.find((x) => x.id === id)!,
          description: r.description,
          families: fams.filter((f) => f.componentId === id).map(({ componentId: _c, ...f }) => f),
          referencePrice: null,
        };
      });
    });
  }

  /* ───── Alta y edición (solo administrador) ───── */

  create(a: AuthContext, input: ComponentInput, meta: Meta) {
    return this.tx(a, (tx) => this.createIn(tx, a, input, meta));
  }

  /** Alta dentro de una transacción ya abierta (también la usa la aprobación de solicitudes). */
  async createIn(tx: Tx, a: AuthContext, input: ComponentInput, meta: Meta): Promise<ComponentDetail> {
    await this.assertRefs(tx, a, input);
    const modularCode = input.modularCode ?? (await this.nextCode(tx, a, input.categoryIds[0]!));
    const [c] = await tx
      .insert(components)
      .values({
        companyId: a.companyId,
        modularCode,
        manufacturingCode: input.manufacturingCode,
        name: input.name,
        description: input.description,
        materialId: input.materialId,
        dimensions: input.dimensions,
        createdBy: a.userId,
      })
      .returning();
    await this.setCategories(tx, a, c!.id, input.categoryIds);
    const after = await this.detail(tx, a, c!.id);
    await this.log(a, tx, 'catalog.component_created', c!.id, null, this.auditView(after), meta);
    return after;
  }

  /** Traduce códigos repetidos a errores claros también fuera de este servicio. */
  run<T>(a: AuthContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.tx(a, fn);
  }

  update(a: AuthContext, id: string, input: ComponentInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [locked] = await tx.select().from(components).where(and(eq(components.id, id), eq(components.companyId, a.companyId))).for('update');
      if (!locked) throw Errors.notFound();
      if (locked.status !== 'ACTIVE') throw Errors.conflict('COMPONENT_ARCHIVED', 'Recupera el componente antes de editarlo');
      const before = await this.detail(tx, a, id);
      await this.assertRefs(tx, a, input, before);
      await tx
        .update(components)
        .set({
          // Si se borra el código, se conserva el actual: el código MODULARES no queda vacío.
          modularCode: input.modularCode ?? locked.modularCode,
          manufacturingCode: input.manufacturingCode,
          name: input.name,
          description: input.description,
          materialId: input.materialId,
          dimensions: input.dimensions,
          updatedAt: new Date(),
          updatedBy: a.userId,
        })
        .where(eq(components.id, id));
      await this.setCategories(tx, a, id, input.categoryIds);
      const after = await this.detail(tx, a, id);
      await this.log(a, tx, 'catalog.component_updated', id, this.auditView(before), this.auditView(after), meta);
      return after;
    });
  }

  setStatus(a: AuthContext, id: string, status: CatalogStatus, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [c] = await tx.select().from(components).where(and(eq(components.id, id), eq(components.companyId, a.companyId))).for('update');
      if (!c) throw Errors.notFound();
      if (c.status !== status) {
        await tx.update(components).set({ status, updatedAt: new Date(), updatedBy: a.userId }).where(eq(components.id, id));
        const action = status === 'ARCHIVED' ? 'catalog.component_archived' : 'catalog.component_restored';
        await this.log(a, tx, action, id, { status: c.status }, { status }, meta);
      }
      return this.detail(tx, a, id);
    });
  }

  /** Material y categorías deben existir en la empresa y estar activos (salvo los que ya tenía). */
  private async assertRefs(tx: Tx, a: AuthContext, input: ComponentInput, before?: ComponentDetail) {
    if (input.materialId && input.materialId !== before?.material?.id) {
      const [m] = await tx
        .select({ status: materials.status })
        .from(materials)
        .where(and(eq(materials.id, input.materialId), eq(materials.companyId, a.companyId)));
      if (!m) throw new AppError(HttpStatus.BAD_REQUEST, 'MATERIAL_NOT_FOUND', 'El material no existe');
      if (m.status !== 'ACTIVE') throw Errors.conflict('MATERIAL_ARCHIVED', 'El material está archivado');
    }
    const kept = new Set(before?.categories.map((c) => c.id));
    const fresh = input.categoryIds.filter((id) => !kept.has(id));
    if (fresh.length) {
      const found = await tx
        .select({ id: componentCategories.id, status: componentCategories.status })
        .from(componentCategories)
        .where(and(eq(componentCategories.companyId, a.companyId), inArray(componentCategories.id, fresh)));
      if (found.length !== fresh.length) throw new AppError(HttpStatus.BAD_REQUEST, 'CATEGORY_NOT_FOUND', 'Alguna categoría no existe');
      if (found.some((c) => c.status !== 'ACTIVE')) throw Errors.conflict('CATEGORY_ARCHIVED', 'Alguna categoría está archivada');
    }
  }

  private async setCategories(tx: Tx, a: AuthContext, componentId: string, categoryIds: string[]) {
    await tx.delete(componentCategoryLinks).where(eq(componentCategoryLinks.componentId, componentId));
    await tx.insert(componentCategoryLinks).values(categoryIds.map((categoryId, i) => ({ companyId: a.companyId, componentId, categoryId, isPrimary: i === 0 })));
  }

  /** Prefijo de la categoría principal + correlativo de 4 cifras, saltando códigos ya usados a mano. */
  private async nextCode(tx: Tx, a: AuthContext, categoryId: string): Promise<string> {
    const [cat] = await tx.select({ code: componentCategories.code }).from(componentCategories).where(eq(componentCategories.id, categoryId));
    const prefix = cat!.code.toUpperCase();
    for (;;) {
      const [seq] = await tx
        .insert(componentCodeSequences)
        .values({ companyId: a.companyId, prefix, lastValue: 1 })
        .onConflictDoUpdate({ target: [componentCodeSequences.companyId, componentCodeSequences.prefix], set: { lastValue: sql`${componentCodeSequences.lastValue} + 1` } })
        .returning();
      const code = `${prefix}-${String(seq!.lastValue).padStart(4, '0')}`;
      const [taken] = await tx
        .select({ id: components.id })
        .from(components)
        .where(and(eq(components.companyId, a.companyId), sql`lower(${components.modularCode}) = lower(${code})`));
      if (!taken) return code;
    }
  }

  private auditView(c: ComponentDetail) {
    return {
      modularCode: c.modularCode,
      manufacturingCode: c.manufacturingCode,
      name: c.name,
      description: c.description,
      material: c.material?.code ?? null,
      categories: c.categories.map((k) => k.code),
      dimensions: c.dimensions,
    };
  }

  /* ───── Archivos de la ficha ───── */

  attachFile(a: AuthContext, componentId: string, input: { fileId: string; fileType: ComponentFileType; isPrimary: boolean; versionLabel: string | null }, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [c] = await tx.select().from(components).where(and(eq(components.id, componentId), eq(components.companyId, a.companyId))).for('update');
      if (!c) throw Errors.notFound();
      const [f] = await tx.select().from(files).where(and(eq(files.id, input.fileId), eq(files.companyId, a.companyId)));
      if (!f || f.status !== 'ACTIVE') throw new AppError(HttpStatus.BAD_REQUEST, 'FILE_NOT_FOUND', 'El archivo no existe');
      if (!COMPONENT_FILE_MIME[input.fileType].includes(f.mimeType)) {
        throw new AppError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'FILE_TYPE_NOT_ALLOWED_FOR_SLOT', 'Este tipo de archivo no se admite en esa sección');
      }
      const [existing] = await tx
        .select()
        .from(componentFiles)
        .where(and(eq(componentFiles.componentId, componentId), eq(componentFiles.fileId, f.id)));
      if (existing?.status === 'ACTIVE') {
        // Volver a enviarlo marcado como principal solo cambia cuál es el principal.
        if (!input.isPrimary || existing.fileType !== input.fileType) throw Errors.conflict('FILE_ALREADY_ATTACHED', 'Ese archivo ya está en la ficha');
        if (!existing.isPrimary) {
          await tx.update(componentFiles).set({ isPrimary: false }).where(and(eq(componentFiles.componentId, componentId), eq(componentFiles.fileType, input.fileType)));
          await tx.update(componentFiles).set({ isPrimary: true }).where(eq(componentFiles.id, existing.id));
          await this.log(a, tx, 'catalog.component_file_primary', componentId, null, { fileId: f.id, fileType: input.fileType }, meta);
        }
        return { id: existing.id };
      }
      const [{ n }] = (await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(componentFiles)
        .where(and(eq(componentFiles.componentId, componentId), eq(componentFiles.fileType, input.fileType), eq(componentFiles.status, 'ACTIVE')))) as [{ n: number }];
      const isPrimary = input.isPrimary || n === 0;
      if (isPrimary) {
        await tx.update(componentFiles).set({ isPrimary: false }).where(and(eq(componentFiles.componentId, componentId), eq(componentFiles.fileType, input.fileType)));
      }
      const values = { fileType: input.fileType, isPrimary, versionLabel: input.versionLabel, status: 'ACTIVE' };
      const [link] = existing
        ? await tx.update(componentFiles).set(values).where(eq(componentFiles.id, existing.id)).returning()
        : await tx.insert(componentFiles).values({ ...values, companyId: a.companyId, componentId, fileId: f.id, createdBy: a.userId }).returning();
      await this.log(a, tx, 'catalog.component_file_added', componentId, null, { fileId: f.id, fileType: input.fileType, name: f.originalName, isPrimary }, meta);
      return { id: link!.id };
    });
  }

  removeFile(a: AuthContext, componentId: string, linkId: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [l] = await tx
        .select()
        .from(componentFiles)
        .where(and(eq(componentFiles.id, linkId), eq(componentFiles.componentId, componentId), eq(componentFiles.companyId, a.companyId)))
        .for('update');
      if (!l) throw Errors.notFound();
      if (l.status === 'ARCHIVED') return;
      await tx.update(componentFiles).set({ status: 'ARCHIVED', isPrimary: false }).where(eq(componentFiles.id, linkId));
      if (l.isPrimary) {
        // Otro archivo del mismo tipo pasa a ser el principal.
        await tx.execute(sql`
          update component_files set is_primary = true where id = (
            select id from component_files where component_id = ${componentId} and file_type = ${l.fileType} and status = 'ACTIVE'
            order by created_at limit 1)`);
      }
      await this.log(a, tx, 'catalog.component_file_removed', componentId, { fileId: l.fileId, fileType: l.fileType }, null, meta);
    });
  }

  /** URL temporal de un archivo de la ficha: exige ver el catálogo y que el archivo pertenezca al componente. */
  async fileUrl(a: AuthContext, componentId: string, linkId: string) {
    const fileId = await this.tx(a, async (tx) => {
      const [l] = await tx
        .select({ fileId: componentFiles.fileId })
        .from(componentFiles)
        .where(and(eq(componentFiles.id, linkId), eq(componentFiles.componentId, componentId), eq(componentFiles.companyId, a.companyId), eq(componentFiles.status, 'ACTIVE')));
      if (!l) throw Errors.notFound();
      return l.fileId;
    });
    return this.filesService.downloadUrl(a, fileId, { skipCatalogCheck: true });
  }
}
