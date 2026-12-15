import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import {
  components,
  files,
  furnitureFamilies,
  materials,
  moduleCodeSequences,
  modules,
  moduleVersionComponents,
  moduleVersionFiles,
  moduleVersions,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@modulares/db';
import {
  MODULE_FILE_MIME,
  type CatalogStatus,
  type Dimensions,
  type ModuleCreateInput,
  type ModuleDetail,
  type ModuleFileType,
  type ModuleInfo,
  type ModuleStatus,
  type ModuleSummary,
  type ModuleVersionInfo,
  type ModuleVersionInput,
} from '@modulares/contracts';
import { DB } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import type { Meta } from '../identity/auth.service';
import { FilesService } from '../files/files.service';
import { likeTerm } from '../catalog/catalog.service';

const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && ((e as { code?: string }).code === '23505' || (e as { cause?: { code?: string } }).cause?.code === '23505');

type ModuleRow = typeof modules.$inferSelect;
type VersionRow = typeof moduleVersions.$inferSelect;

/**
 * Módulos oficiales (Documento 04 §6). El administrador los crea; cada cambio
 * de contenido (medidas, puestos, desglose) crea una versión nueva y las
 * anteriores siguen disponibles. Sin precios ni reglas de fabricación hasta la Fase 4.
 */
@Injectable()
export class ModulesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly filesService: FilesService,
  ) {}

  private tx<T>(a: AuthContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, fn).catch((e: unknown) => {
      if (isUniqueViolation(e)) throw Errors.conflict('CODE_TAKEN', 'Ese código ya existe en la empresa');
      throw e;
    });
  }

  private log(a: AuthContext, tx: Tx, action: string, entityId: string, before: unknown, after: unknown, meta: Meta) {
    return this.audit.record(
      { companyId: a.companyId, actorId: a.userId, action, entityType: 'module', entityId, before, after, ip: meta.ip, userAgent: meta.userAgent },
      tx,
    );
  }

  /* ───── Consulta ───── */

  list(a: AuthContext, f: { status: ModuleStatus | 'ALL'; q?: string; familyId?: string }) {
    return this.tx(a, async (tx) => {
      const conds = [eq(modules.companyId, a.companyId)];
      if (f.status !== 'ALL') conds.push(eq(modules.publicationStatus, f.status));
      if (f.familyId) conds.push(eq(modules.familyId, f.familyId));
      if (f.q) conds.push(or(ilike(modules.moduleCode, likeTerm(f.q)), ilike(modules.name, likeTerm(f.q)), ilike(modules.description, likeTerm(f.q)))!);
      const rows = await tx.select().from(modules).where(and(...conds)).orderBy(asc(modules.moduleCode)).limit(500);
      return this.summaries(tx, rows);
    });
  }

  private async latest(tx: Tx, moduleIds: string[]): Promise<Map<string, VersionRow>> {
    if (!moduleIds.length) return new Map();
    const rows = await tx
      .selectDistinctOn([moduleVersions.moduleId])
      .from(moduleVersions)
      .where(and(inArray(moduleVersions.moduleId, moduleIds), eq(moduleVersions.status, 'APPROVED')))
      .orderBy(moduleVersions.moduleId, desc(moduleVersions.versionNumber));
    return new Map(rows.map((v) => [v.moduleId, v]));
  }

  private async summaries(tx: Tx, rows: ModuleRow[], versions?: Map<string, VersionRow>): Promise<ModuleSummary[]> {
    if (!rows.length) return [];
    const vs = versions ?? (await this.latest(tx, rows.map((r) => r.id)));
    const vIds = [...vs.values()].map((v) => v.id);
    const famIds = [...new Set(rows.map((r) => r.familyId).filter((x): x is string => !!x))];
    const fams = famIds.length
      ? await tx.select({ id: furnitureFamilies.id, code: furnitureFamilies.code, name: furnitureFamilies.name }).from(furnitureFamilies).where(inArray(furnitureFamilies.id, famIds))
      : [];
    const counts = vIds.length
      ? await tx
          .select({ v: moduleVersionComponents.moduleVersionId, n: sql<number>`count(*)::int` })
          .from(moduleVersionComponents)
          .where(inArray(moduleVersionComponents.moduleVersionId, vIds))
          .groupBy(moduleVersionComponents.moduleVersionId)
      : [];
    const images = vIds.length
      ? await tx
          .selectDistinctOn([moduleVersionFiles.moduleVersionId], {
            v: moduleVersionFiles.moduleVersionId,
            storageKey: files.storageKey,
            originalName: files.originalName,
            mimeType: files.mimeType,
          })
          .from(moduleVersionFiles)
          .innerJoin(files, eq(files.id, moduleVersionFiles.fileId))
          .where(and(inArray(moduleVersionFiles.moduleVersionId, vIds), eq(moduleVersionFiles.fileType, 'IMAGE'), eq(files.status, 'ACTIVE')))
          .orderBy(moduleVersionFiles.moduleVersionId, asc(moduleVersionFiles.createdAt))
      : [];
    const thumbs = new Map<string, string>();
    for (const i of images) thumbs.set(i.v, await this.filesService.signedUrlFor(i));
    return rows.map((r) => {
      const v = vs.get(r.id)!;
      return {
        id: r.id,
        moduleCode: r.moduleCode,
        name: r.name,
        family: fams.find((f) => f.id === r.familyId) ?? null,
        publicationStatus: r.publicationStatus as ModuleStatus,
        versionNumber: v.versionNumber,
        dimensions: (v.dimensions ?? {}) as Dimensions,
        seatCount: v.seatCount,
        componentCount: counts.find((c) => c.v === v.id)?.n ?? 0,
        thumbnailUrl: thumbs.get(v.id) ?? null,
        price: null,
      };
    });
  }

  get(a: AuthContext, id: string, versionNumber?: number) {
    return this.tx(a, (tx) => this.detail(tx, a, id, versionNumber));
  }

  private async detail(tx: Tx, a: AuthContext, id: string, versionNumber?: number): Promise<ModuleDetail> {
    const [m] = await tx.select().from(modules).where(and(eq(modules.id, id), eq(modules.companyId, a.companyId)));
    if (!m) throw Errors.notFound();
    const all = await tx
      .select({ v: moduleVersions, approver: users.fullName })
      .from(moduleVersions)
      .leftJoin(users, eq(users.id, moduleVersions.approvedBy))
      .where(and(eq(moduleVersions.moduleId, id), eq(moduleVersions.status, 'APPROVED')))
      .orderBy(desc(moduleVersions.versionNumber));
    const current = all[0]!;
    const shown = versionNumber ? all.find((x) => x.v.versionNumber === versionNumber) : current;
    if (!shown) throw Errors.notFound();
    const [summary] = await this.summaries(tx, [m], new Map([[id, shown.v]]));
    const info = (x: { v: VersionRow; approver: string | null }): ModuleVersionInfo => ({
      id: x.v.id,
      versionNumber: x.v.versionNumber,
      versionLabel: x.v.versionLabel,
      changeNote: x.v.changeNote,
      approvedBy: x.approver,
      approvedAt: x.v.approvedAt?.toISOString() ?? null,
    });
    const bom = await tx
      .select({ l: moduleVersionComponents, c: components, m: { code: materials.code, name: materials.name } })
      .from(moduleVersionComponents)
      .innerJoin(components, eq(components.id, moduleVersionComponents.componentId))
      .leftJoin(materials, eq(materials.id, components.materialId))
      .where(eq(moduleVersionComponents.moduleVersionId, shown.v.id))
      .orderBy(asc(moduleVersionComponents.sortOrder));
    const fileRows = await tx
      .select({ id: moduleVersionFiles.id, fileType: moduleVersionFiles.fileType, originalName: files.originalName, mimeType: files.mimeType, sizeBytes: files.sizeBytes })
      .from(moduleVersionFiles)
      .innerJoin(files, eq(files.id, moduleVersionFiles.fileId))
      .where(and(eq(moduleVersionFiles.moduleVersionId, shown.v.id), eq(files.status, 'ACTIVE')))
      .orderBy(asc(moduleVersionFiles.fileType), asc(moduleVersionFiles.createdAt));
    const mats = new Map<string, { code: string; name: string }>();
    for (const b of bom) if (b.m?.code) mats.set(b.m.code, { code: b.m.code, name: b.m.name! });
    return {
      ...summary!,
      description: m.description,
      version: info(shown),
      isCurrentVersion: shown.v.id === current.v.id,
      components: bom.map((b) => ({
        component: {
          id: b.c.id,
          modularCode: b.c.modularCode,
          name: b.c.name,
          status: b.c.status as CatalogStatus,
          material: b.m?.code ? { code: b.m.code, name: b.m.name! } : null,
          dimensions: (b.c.dimensions ?? {}) as Dimensions,
        },
        quantity: Number(b.l.quantity),
        isAccessory: b.l.isAccessory,
      })),
      materials: [...mats.values()],
      files: fileRows.map((f) => ({ ...f, fileType: f.fileType as ModuleFileType })),
      versions: all.map(info),
    };
  }

  /* ───── Alta, versiones y estado (solo administrador) ───── */

  create(a: AuthContext, input: ModuleCreateInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.assertFamily(tx, a, input.familyId);
      const moduleCode = input.moduleCode ?? (await this.nextCode(tx, a));
      const [m] = await tx
        .insert(modules)
        .values({ companyId: a.companyId, moduleCode, name: input.name, familyId: input.familyId, description: input.description, createdBy: a.userId })
        .returning();
      await this.insertVersion(tx, a, m!.id, 1, input.version);
      const after = await this.detail(tx, a, m!.id);
      await this.log(a, tx, 'module.created', m!.id, null, this.auditView(after), meta);
      return after;
    });
  }

  /** Datos de identidad (código, nombre, familia, descripción): no crean versión, quedan auditados. */
  updateInfo(a: AuthContext, id: string, input: ModuleInfo, meta: Meta) {
    return this.tx(a, async (tx) => {
      const m = await this.lockActive(tx, a, id);
      if (input.familyId !== m.familyId) await this.assertFamily(tx, a, input.familyId);
      await tx
        .update(modules)
        .set({ moduleCode: input.moduleCode ?? m.moduleCode, name: input.name, familyId: input.familyId, description: input.description, updatedAt: new Date(), updatedBy: a.userId })
        .where(eq(modules.id, id));
      await this.log(
        a,
        tx,
        'module.updated',
        id,
        { moduleCode: m.moduleCode, name: m.name, familyId: m.familyId, description: m.description },
        { moduleCode: input.moduleCode ?? m.moduleCode, name: input.name, familyId: input.familyId, description: input.description },
        meta,
      );
      return this.detail(tx, a, id);
    });
  }

  /** Nueva versión oficial: la anterior se conserva intacta. Los archivos pasan a la nueva versión. */
  newVersion(a: AuthContext, id: string, input: ModuleVersionInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.lockActive(tx, a, id);
      const before = await this.detail(tx, a, id);
      const v = await this.insertVersion(tx, a, id, before.versionNumber + 1, input);
      const prevFiles = await tx.select().from(moduleVersionFiles).where(eq(moduleVersionFiles.moduleVersionId, before.version.id));
      if (prevFiles.length) {
        await tx.insert(moduleVersionFiles).values(
          prevFiles.map((f) => ({ companyId: a.companyId, moduleVersionId: v.id, fileId: f.fileId, fileType: f.fileType, createdBy: a.userId })),
        );
      }
      const after = await this.detail(tx, a, id);
      await this.log(a, tx, 'module.version_approved', id, this.auditView(before), this.auditView(after), meta);
      return after;
    });
  }

  setStatus(a: AuthContext, id: string, status: ModuleStatus, meta: Meta) {
    return this.tx(a, async (tx) => {
      const [m] = await tx.select().from(modules).where(and(eq(modules.id, id), eq(modules.companyId, a.companyId))).for('update');
      if (!m) throw Errors.notFound();
      if (m.publicationStatus !== status) {
        await tx.update(modules).set({ publicationStatus: status, updatedAt: new Date(), updatedBy: a.userId }).where(eq(modules.id, id));
        await this.log(a, tx, status === 'ARCHIVED' ? 'module.archived' : 'module.restored', id, { status: m.publicationStatus }, { status }, meta);
      }
      return this.detail(tx, a, id);
    });
  }

  private async lockActive(tx: Tx, a: AuthContext, id: string) {
    const [m] = await tx.select().from(modules).where(and(eq(modules.id, id), eq(modules.companyId, a.companyId))).for('update');
    if (!m) throw Errors.notFound();
    if (m.publicationStatus !== 'PUBLISHED') throw Errors.conflict('MODULE_ARCHIVED', 'Recupera el módulo antes de editarlo');
    return m;
  }

  private async assertFamily(tx: Tx, a: AuthContext, familyId: string | null) {
    if (!familyId) return;
    const [f] = await tx.select({ status: furnitureFamilies.status }).from(furnitureFamilies).where(and(eq(furnitureFamilies.id, familyId), eq(furnitureFamilies.companyId, a.companyId)));
    if (!f) throw new AppError(HttpStatus.BAD_REQUEST, 'FAMILY_NOT_FOUND', 'La familia no existe');
    if (f.status !== 'ACTIVE') throw Errors.conflict('FAMILY_ARCHIVED', 'La familia está archivada');
  }

  private async insertVersion(tx: Tx, a: AuthContext, moduleId: string, versionNumber: number, input: ModuleVersionInput) {
    const ids = input.components.map((c) => c.componentId);
    const found = await tx
      .select({ id: components.id, status: components.status })
      .from(components)
      .where(and(eq(components.companyId, a.companyId), inArray(components.id, ids)));
    if (found.length !== ids.length) throw new AppError(HttpStatus.BAD_REQUEST, 'COMPONENT_NOT_FOUND', 'Algún componente no existe');
    if (found.some((c) => c.status !== 'ACTIVE')) throw Errors.conflict('COMPONENT_ARCHIVED', 'Algún componente está archivado');
    const [v] = await tx
      .insert(moduleVersions)
      .values({
        companyId: a.companyId,
        moduleId,
        versionNumber,
        versionLabel: input.versionLabel,
        dimensions: input.dimensions,
        seatCount: input.seatCount,
        changeNote: input.changeNote,
        createdBy: a.userId,
        approvedBy: a.userId,
        approvedAt: new Date(),
      })
      .returning();
    await tx.insert(moduleVersionComponents).values(
      input.components.map((c, i) => ({
        companyId: a.companyId,
        moduleVersionId: v!.id,
        componentId: c.componentId,
        quantity: String(c.quantity),
        isAccessory: c.isAccessory,
        sortOrder: i,
      })),
    );
    return v!;
  }

  /** MOD-0001, MOD-0002…, saltando códigos ya usados a mano (Q-10). */
  private async nextCode(tx: Tx, a: AuthContext): Promise<string> {
    const prefix = 'MOD';
    for (;;) {
      const [seq] = await tx
        .insert(moduleCodeSequences)
        .values({ companyId: a.companyId, prefix, lastValue: 1 })
        .onConflictDoUpdate({ target: [moduleCodeSequences.companyId, moduleCodeSequences.prefix], set: { lastValue: sql`${moduleCodeSequences.lastValue} + 1` } })
        .returning();
      const code = `${prefix}-${String(seq!.lastValue).padStart(4, '0')}`;
      const [taken] = await tx.select({ id: modules.id }).from(modules).where(and(eq(modules.companyId, a.companyId), sql`lower(${modules.moduleCode}) = lower(${code})`));
      if (!taken) return code;
    }
  }

  private auditView(m: ModuleDetail) {
    return {
      moduleCode: m.moduleCode,
      name: m.name,
      version: m.versionNumber,
      dimensions: m.dimensions,
      seatCount: m.seatCount,
      components: m.components.map((c) => ({ code: c.component.modularCode, quantity: c.quantity, isAccessory: c.isAccessory })),
    };
  }

  /* ───── Archivos (se añaden a la versión vigente) ───── */

  attachFile(a: AuthContext, id: string, input: { fileId: string; fileType: ModuleFileType }, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.lockActive(tx, a, id);
      const cur = await this.detail(tx, a, id);
      const [f] = await tx.select().from(files).where(and(eq(files.id, input.fileId), eq(files.companyId, a.companyId)));
      if (!f || f.status !== 'ACTIVE') throw new AppError(HttpStatus.BAD_REQUEST, 'FILE_NOT_FOUND', 'El archivo no existe');
      if (!MODULE_FILE_MIME[input.fileType].includes(f.mimeType)) {
        throw new AppError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'FILE_TYPE_NOT_ALLOWED_FOR_SLOT', 'Este tipo de archivo no se admite en esa sección');
      }
      const [dup] = await tx
        .select({ id: moduleVersionFiles.id })
        .from(moduleVersionFiles)
        .where(and(eq(moduleVersionFiles.moduleVersionId, cur.version.id), eq(moduleVersionFiles.fileId, f.id)));
      if (dup) throw Errors.conflict('FILE_ALREADY_ATTACHED', 'Ese archivo ya está en la ficha');
      await tx.insert(moduleVersionFiles).values({ companyId: a.companyId, moduleVersionId: cur.version.id, fileId: f.id, fileType: input.fileType, createdBy: a.userId });
      await this.log(a, tx, 'module.file_added', id, null, { fileId: f.id, fileType: input.fileType, name: f.originalName, version: cur.versionNumber }, meta);
      return this.detail(tx, a, id);
    });
  }

  async fileUrl(a: AuthContext, id: string, linkId: string) {
    const fileId = await this.tx(a, async (tx) => {
      const [l] = await tx
        .select({ fileId: moduleVersionFiles.fileId })
        .from(moduleVersionFiles)
        .innerJoin(moduleVersions, eq(moduleVersions.id, moduleVersionFiles.moduleVersionId))
        .where(and(eq(moduleVersionFiles.id, linkId), eq(moduleVersions.moduleId, id), eq(moduleVersionFiles.companyId, a.companyId)));
      if (!l) throw Errors.notFound();
      return l.fileId;
    });
    return this.filesService.downloadUrl(a, fileId, { skipCatalogCheck: true });
  }
}
