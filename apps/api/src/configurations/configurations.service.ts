import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import {
  companyMemberships,
  components,
  configurationVersionComponents,
  configurationVersionFiles,
  configurationVersionModules,
  configurationVersions,
  files,
  furnitureConfigurations,
  furnitureFamilies,
  materials,
  membershipRoles,
  moduleCodeSequences,
  modules,
  moduleVersionComponents,
  moduleVersionFiles,
  moduleVersions,
  notifications,
  permissions,
  rolePermissions,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@modulares/db';
import {
  MODULE_FILE_MIME,
  TEST_CONFIGURATION_DAYS,
  type ArrangementType,
  type CatalogStatus,
  type ConfigurationApproveInput,
  type ConfigurationBomTotal,
  type ConfigurationCreateInput,
  type ConfigurationDetail,
  type ConfigurationDraftInput,
  type ConfigurationInfo,
  type ConfigurationNewDraftInput,
  type ConfigurationStatus,
  type ConfigurationSummary,
  type ConfigurationVersionInput,
  type Dimensions,
  type ModuleBomLine,
  type ModuleFileType,
  type ModuleStatus,
  type ModuleVersionInfo,
} from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { DB } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import type { Meta } from '../identity/auth.service';
import { FilesService } from '../files/files.service';
import { likeTerm } from '../catalog/catalog.service';

const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && ((e as { code?: string }).code === '23505' || (e as { cause?: { code?: string } }).cause?.code === '23505');

type ConfigRow = typeof furnitureConfigurations.$inferSelect;
type VersionRow = typeof configurationVersions.$inferSelect;
type ListStatus = 'PUBLISHED' | 'ARCHIVED' | 'ALL' | 'MINE' | 'TESTS' | 'PENDING';
const OFFICIAL = ['PUBLISHED', 'ARCHIVED'];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Configuraciones completas (Documento 04 §6, Documento 03 §5): varios módulos y componentes
 * directos, en distribución enfrentada o isla. Mismo flujo que los módulos (oficiales, borradores
 * con aprobación) más las configuraciones de prueba: vencen a los 30 días y el diseñador puede
 * publicarlas avisando al administrador (regla especial, solo para pruebas).
 */
@Injectable()
export class ConfigurationsService {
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

  private log(a: AuthContext, tx: Tx, action: string, entityId: string, before: unknown, after: unknown, meta: Meta, reason?: string) {
    return this.audit.record(
      { companyId: a.companyId, actorId: a.userId, action, entityType: 'configuration', entityId, before, after, reason, ip: meta.ip, userAgent: meta.userAgent },
      tx,
    );
  }

  private isAdmin(a: AuthContext) {
    return a.permissions.includes(PERMISSIONS.MODULES_MANAGE);
  }

  private expired(c: ConfigRow) {
    return c.publicationStatus === 'TEST' && !!c.expiresAt && c.expiresAt.getTime() <= Date.now();
  }

  /** Oficiales: todos con `modules.read`. Borradores y pruebas: su autor; el administrador ve los enviados. */
  private canSee(a: AuthContext, c: ConfigRow) {
    if (OFFICIAL.includes(c.publicationStatus)) return true;
    if (c.publicationStatus === 'DISCARDED') return false;
    if (c.createdBy === a.userId) return true;
    return this.isAdmin(a) && (c.publicationStatus === 'PENDING' || c.publicationStatus === 'MERGED');
  }

  /* ───── Consulta ───── */

  list(a: AuthContext, f: { status: ListStatus; q?: string; familyId?: string; arrangementType?: ArrangementType }) {
    return this.tx(a, async (tx) => {
      const t = furnitureConfigurations;
      const conds = [eq(t.companyId, a.companyId)];
      if (f.status === 'MINE') conds.push(eq(t.createdBy, a.userId), inArray(t.publicationStatus, ['PRIVATE', 'PENDING']));
      else if (f.status === 'TESTS') conds.push(eq(t.createdBy, a.userId), eq(t.publicationStatus, 'TEST'));
      else if (f.status === 'PENDING') {
        conds.push(eq(t.publicationStatus, 'PENDING'));
        if (!this.isAdmin(a)) conds.push(eq(t.createdBy, a.userId));
      } else conds.push(f.status === 'ALL' ? inArray(t.publicationStatus, OFFICIAL) : eq(t.publicationStatus, f.status));
      if (f.familyId) conds.push(eq(t.familyId, f.familyId));
      if (f.arrangementType) conds.push(eq(t.arrangementType, f.arrangementType));
      if (f.q) conds.push(or(ilike(t.configurationCode, likeTerm(f.q)), ilike(t.name, likeTerm(f.q)), ilike(t.description, likeTerm(f.q)))!);
      const rows = await tx.select().from(t).where(and(...conds)).orderBy(sql`${t.configurationCode} nulls last`, desc(t.createdAt)).limit(500);
      return this.summaries(tx, rows);
    });
  }

  private async latest(tx: Tx, ids: string[]): Promise<Map<string, VersionRow>> {
    if (!ids.length) return new Map();
    const rows = await tx
      .selectDistinctOn([configurationVersions.configurationId])
      .from(configurationVersions)
      .where(inArray(configurationVersions.configurationId, ids))
      .orderBy(configurationVersions.configurationId, desc(configurationVersions.versionNumber));
    return new Map(rows.map((v) => [v.configurationId, v]));
  }

  private async summaries(tx: Tx, rows: ConfigRow[], versions?: Map<string, VersionRow>): Promise<ConfigurationSummary[]> {
    if (!rows.length) return [];
    const vs = versions ?? (await this.latest(tx, rows.map((r) => r.id)));
    const vIds = [...vs.values()].map((v) => v.id);
    const famIds = [...new Set(rows.map((r) => r.familyId).filter((x): x is string => !!x))];
    const fams = famIds.length
      ? await tx.select({ id: furnitureFamilies.id, code: furnitureFamilies.code, name: furnitureFamilies.name }).from(furnitureFamilies).where(inArray(furnitureFamilies.id, famIds))
      : [];
    const counts = await tx
      .select({ v: configurationVersionModules.configurationVersionId, n: sql<number>`sum(${configurationVersionModules.quantity})::int` })
      .from(configurationVersionModules)
      .where(inArray(configurationVersionModules.configurationVersionId, vIds))
      .groupBy(configurationVersionModules.configurationVersionId);
    // Imagen: la propia de la configuración; si no tiene, la del primer módulo que lleva.
    const own = await tx
      .selectDistinctOn([configurationVersionFiles.configurationVersionId], {
        v: configurationVersionFiles.configurationVersionId,
        storageKey: files.storageKey,
        originalName: files.originalName,
        mimeType: files.mimeType,
      })
      .from(configurationVersionFiles)
      .innerJoin(files, eq(files.id, configurationVersionFiles.fileId))
      .where(and(inArray(configurationVersionFiles.configurationVersionId, vIds), eq(configurationVersionFiles.fileType, 'IMAGE'), eq(files.status, 'ACTIVE')))
      .orderBy(configurationVersionFiles.configurationVersionId, asc(configurationVersionFiles.createdAt));
    const missing = vIds.filter((v) => !own.some((o) => o.v === v));
    const fromModules = missing.length
      ? await tx
          .selectDistinctOn([configurationVersionModules.configurationVersionId], {
            v: configurationVersionModules.configurationVersionId,
            storageKey: files.storageKey,
            originalName: files.originalName,
            mimeType: files.mimeType,
          })
          .from(configurationVersionModules)
          .innerJoin(moduleVersionFiles, eq(moduleVersionFiles.moduleVersionId, configurationVersionModules.moduleVersionId))
          .innerJoin(files, eq(files.id, moduleVersionFiles.fileId))
          .where(and(inArray(configurationVersionModules.configurationVersionId, missing), eq(moduleVersionFiles.fileType, 'IMAGE'), eq(files.status, 'ACTIVE')))
          .orderBy(configurationVersionModules.configurationVersionId, asc(configurationVersionModules.sortOrder), asc(moduleVersionFiles.createdAt))
      : [];
    const thumbs = new Map<string, string>();
    for (const i of [...own, ...fromModules]) thumbs.set(i.v, await this.filesService.signedUrlFor(i));
    const authorIds = [...new Set(rows.map((r) => r.createdBy))];
    const authors = await tx.select({ id: users.id, fullName: users.fullName }).from(users).where(inArray(users.id, authorIds));
    return rows.map((r) => {
      const v = vs.get(r.id)!;
      return {
        id: r.id,
        configurationCode: r.configurationCode,
        name: r.name,
        family: fams.find((f) => f.id === r.familyId) ?? null,
        arrangementType: r.arrangementType as ArrangementType,
        publicationStatus: r.publicationStatus as ConfigurationStatus,
        versionNumber: v.versionNumber,
        dimensions: (v.overallDimensions ?? {}) as Dimensions,
        seatCount: v.seatCount,
        moduleCount: counts.find((c) => c.v === v.id)?.n ?? 0,
        thumbnailUrl: thumbs.get(v.id) ?? null,
        price: null,
        createdBy: authors.find((u) => u.id === r.createdBy) ?? { id: r.createdBy, fullName: '—' },
        expiresAt: r.expiresAt?.toISOString() ?? null,
        expired: this.expired(r),
        publishedFromTest: r.publishedFromTest,
      };
    });
  }

  get(a: AuthContext, id: string, versionNumber?: number) {
    return this.tx(a, (tx) => this.detail(tx, a, id, versionNumber));
  }

  /** Comparador (Parte 4): de 2 a 4 configuraciones visibles para quien consulta. */
  compare(a: AuthContext, ids: string[]) {
    return this.tx(a, async (tx) => {
      const out: ConfigurationDetail[] = [];
      for (const id of ids) out.push(await this.detail(tx, a, id));
      return out;
    });
  }

  private async detail(tx: Tx, a: AuthContext, id: string, versionNumber?: number): Promise<ConfigurationDetail> {
    const [c] = await tx.select().from(furnitureConfigurations).where(and(eq(furnitureConfigurations.id, id), eq(furnitureConfigurations.companyId, a.companyId)));
    if (!c || !this.canSee(a, c)) throw Errors.notFound();
    const all = await tx
      .select({ v: configurationVersions, approver: users.fullName })
      .from(configurationVersions)
      .leftJoin(users, eq(users.id, configurationVersions.approvedBy))
      .where(eq(configurationVersions.configurationId, id))
      .orderBy(desc(configurationVersions.versionNumber));
    const current = all[0]!;
    const shown = versionNumber ? all.find((x) => x.v.versionNumber === versionNumber) : current;
    if (!shown) throw Errors.notFound();
    const [summary] = await this.summaries(tx, [c], new Map([[id, shown.v]]));
    const info = (x: { v: VersionRow; approver: string | null }): ModuleVersionInfo => ({
      id: x.v.id,
      versionNumber: x.v.versionNumber,
      versionLabel: x.v.versionLabel,
      changeNote: x.v.changeNote,
      approvedBy: x.approver,
      approvedAt: x.v.approvedAt?.toISOString() ?? null,
    });

    const modLines = await tx
      .select({ l: configurationVersionModules, mv: moduleVersions, m: modules })
      .from(configurationVersionModules)
      .innerJoin(moduleVersions, eq(moduleVersions.id, configurationVersionModules.moduleVersionId))
      .innerJoin(modules, eq(modules.id, moduleVersions.moduleId))
      .where(eq(configurationVersionModules.configurationVersionId, shown.v.id))
      .orderBy(asc(configurationVersionModules.sortOrder));
    const moduleIds = [...new Set(modLines.map((x) => x.m.id))];
    const newest = moduleIds.length
      ? await tx
          .select({ moduleId: moduleVersions.moduleId, n: sql<number>`max(${moduleVersions.versionNumber})::int` })
          .from(moduleVersions)
          .where(and(inArray(moduleVersions.moduleId, moduleIds), eq(moduleVersions.status, 'APPROVED')))
          .groupBy(moduleVersions.moduleId)
      : [];

    const comp = (c: typeof components.$inferSelect, m: { code: string | null; name: string | null } | null): ModuleBomLine['component'] => ({
      id: c.id,
      modularCode: c.modularCode,
      name: c.name,
      status: c.status as CatalogStatus,
      material: m?.code ? { code: m.code, name: m.name! } : null,
      dimensions: (c.dimensions ?? {}) as Dimensions,
    });
    const direct = await tx
      .select({ l: configurationVersionComponents, c: components, m: { code: materials.code, name: materials.name } })
      .from(configurationVersionComponents)
      .innerJoin(components, eq(components.id, configurationVersionComponents.componentId))
      .leftJoin(materials, eq(materials.id, components.materialId))
      .where(eq(configurationVersionComponents.configurationVersionId, shown.v.id))
      .orderBy(asc(configurationVersionComponents.sortOrder));
    const mvIds = modLines.map((x) => x.mv.id);
    const inModules = mvIds.length
      ? await tx
          .select({ l: moduleVersionComponents, c: components, m: { code: materials.code, name: materials.name } })
          .from(moduleVersionComponents)
          .innerJoin(components, eq(components.id, moduleVersionComponents.componentId))
          .leftJoin(materials, eq(materials.id, components.materialId))
          .where(inArray(moduleVersionComponents.moduleVersionId, mvIds))
          .orderBy(asc(moduleVersionComponents.sortOrder))
      : [];

    // Desglose total: solo multiplica y suma cantidades registradas (no aplica reglas: Fase 4).
    const totals = new Map<string, ConfigurationBomTotal>();
    const add = (component: ModuleBomLine['component'], q: number, kind: 'fromModules' | 'direct', isAccessory: boolean) => {
      const t = totals.get(component.id) ?? { component, quantity: 0, fromModules: 0, direct: 0, isAccessory };
      t[kind] = round3(t[kind] + q);
      t.quantity = round3(t.fromModules + t.direct);
      t.isAccessory = t.isAccessory && isAccessory;
      totals.set(component.id, t);
    };
    for (const ml of modLines) {
      for (const b of inModules.filter((x) => x.l.moduleVersionId === ml.mv.id)) add(comp(b.c, b.m), Number(b.l.quantity) * ml.l.quantity, 'fromModules', b.l.isAccessory);
    }
    for (const d of direct) add(comp(d.c, d.m), Number(d.l.quantity), 'direct', false);
    const bom = [...totals.values()];
    const mats = new Map<string, { code: string; name: string }>();
    for (const b of bom) if (b.component.material) mats.set(b.component.material.code, b.component.material);

    const fileRows = await tx
      .select({ id: configurationVersionFiles.id, fileType: configurationVersionFiles.fileType, originalName: files.originalName, mimeType: files.mimeType, sizeBytes: files.sizeBytes })
      .from(configurationVersionFiles)
      .innerJoin(files, eq(files.id, configurationVersionFiles.fileId))
      .where(and(eq(configurationVersionFiles.configurationVersionId, shown.v.id), eq(files.status, 'ACTIVE')))
      .orderBy(asc(configurationVersionFiles.fileType), asc(configurationVersionFiles.createdAt));

    return {
      ...summary!,
      description: c.description,
      version: info(shown),
      isCurrentVersion: shown.v.id === current.v.id,
      modules: modLines.map((x) => {
        const n = newest.find((y) => y.moduleId === x.m.id)?.n ?? x.mv.versionNumber;
        return {
          module: { id: x.m.id, moduleCode: x.m.moduleCode, name: x.m.name, publicationStatus: x.m.publicationStatus as ModuleStatus },
          moduleVersionId: x.mv.id,
          versionNumber: x.mv.versionNumber,
          newerVersion: n > x.mv.versionNumber ? n : null,
          dimensions: (x.mv.dimensions ?? {}) as Dimensions,
          seatCount: x.mv.seatCount,
          quantity: x.l.quantity,
        };
      }),
      components: direct.map((d) => ({ component: comp(d.c, d.m), quantity: Number(d.l.quantity) })),
      bom,
      materials: [...mats.values()],
      files: fileRows.map((f) => ({ ...f, fileType: f.fileType as ModuleFileType })),
      versions: all.filter((x) => x.v.status === 'APPROVED' || !OFFICIAL.includes(c.publicationStatus)).map(info),
      source: await this.sourceOf(tx, c),
      reviewNote: c.reviewNote,
    };
  }

  private async sourceOf(tx: Tx, c: ConfigRow): Promise<ConfigurationDetail['source']> {
    if (!c.sourceVersionId) return null;
    const [r] = await tx
      .select({
        configurationId: furnitureConfigurations.id,
        configurationCode: furnitureConfigurations.configurationCode,
        name: furnitureConfigurations.name,
        versionNumber: configurationVersions.versionNumber,
      })
      .from(configurationVersions)
      .innerJoin(furnitureConfigurations, eq(furnitureConfigurations.id, configurationVersions.configurationId))
      .where(eq(configurationVersions.id, c.sourceVersionId));
    return r ?? null;
  }

  private auditView(c: ConfigurationDetail) {
    return {
      configurationCode: c.configurationCode,
      name: c.name,
      arrangementType: c.arrangementType,
      version: c.versionNumber,
      dimensions: c.dimensions,
      seatCount: c.seatCount,
      modules: c.modules.map((m) => ({ code: m.module.moduleCode, version: m.versionNumber, quantity: m.quantity })),
      components: c.components.map((x) => ({ code: x.component.modularCode, quantity: x.quantity })),
    };
  }

  /* ───── Contenido ───── */

  /** Solo versiones aprobadas de módulos publicados y componentes activos de la empresa. */
  private async assertContent(tx: Tx, a: AuthContext, input: ConfigurationVersionInput) {
    const mvIds = input.modules.map((m) => m.moduleVersionId);
    const found = await tx
      .select({ id: moduleVersions.id, status: moduleVersions.status, moduleStatus: modules.publicationStatus })
      .from(moduleVersions)
      .innerJoin(modules, eq(modules.id, moduleVersions.moduleId))
      .where(and(eq(moduleVersions.companyId, a.companyId), inArray(moduleVersions.id, mvIds)));
    if (found.length !== mvIds.length || found.some((m) => m.status !== 'APPROVED' || !OFFICIAL.includes(m.moduleStatus))) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'MODULE_NOT_FOUND', 'Algún módulo no existe o no es oficial');
    }
    if (found.some((m) => m.moduleStatus !== 'PUBLISHED')) throw Errors.conflict('MODULE_ARCHIVED', 'Algún módulo está archivado');
    const cIds = input.components.map((c) => c.componentId);
    if (cIds.length) {
      const cs = await tx
        .select({ id: components.id, status: components.status })
        .from(components)
        .where(and(eq(components.companyId, a.companyId), inArray(components.id, cIds)));
      if (cs.length !== cIds.length) throw new AppError(HttpStatus.BAD_REQUEST, 'COMPONENT_NOT_FOUND', 'Algún componente no existe');
      if (cs.some((c) => c.status !== 'ACTIVE')) throw Errors.conflict('COMPONENT_ARCHIVED', 'Algún componente está archivado');
    }
  }

  private async insertLines(tx: Tx, a: AuthContext, versionId: string, input: ConfigurationVersionInput) {
    await tx.insert(configurationVersionModules).values(
      input.modules.map((m, i) => ({ companyId: a.companyId, configurationVersionId: versionId, moduleVersionId: m.moduleVersionId, quantity: m.quantity, sortOrder: i })),
    );
    if (input.components.length) {
      await tx.insert(configurationVersionComponents).values(
        input.components.map((c, i) => ({ companyId: a.companyId, configurationVersionId: versionId, componentId: c.componentId, quantity: String(c.quantity), sortOrder: i })),
      );
    }
  }

  private async insertVersion(tx: Tx, a: AuthContext, configurationId: string, versionNumber: number, input: ConfigurationVersionInput, status: 'APPROVED' | 'DRAFT') {
    const [v] = await tx
      .insert(configurationVersions)
      .values({
        companyId: a.companyId,
        configurationId,
        versionNumber,
        versionLabel: input.versionLabel,
        overallDimensions: input.dimensions,
        seatCount: input.seatCount,
        changeNote: input.changeNote,
        status,
        createdBy: a.userId,
        approvedBy: status === 'APPROVED' ? a.userId : null,
        approvedAt: status === 'APPROVED' ? new Date() : null,
      })
      .returning();
    await this.insertLines(tx, a, v!.id, input);
    return v!;
  }

  private contentOf(d: ConfigurationDetail): ConfigurationVersionInput {
    return {
      dimensions: d.dimensions,
      seatCount: d.seatCount,
      versionLabel: d.version.versionLabel,
      changeNote: d.version.changeNote,
      modules: d.modules.map((m) => ({ moduleVersionId: m.moduleVersionId, quantity: m.quantity })),
      components: d.components.map((c) => ({ componentId: c.component.id, quantity: c.quantity })),
    };
  }

  private async copyFiles(tx: Tx, a: AuthContext, fromVersionId: string, toVersionId: string) {
    const prev = await tx.select().from(configurationVersionFiles).where(eq(configurationVersionFiles.configurationVersionId, fromVersionId));
    if (prev.length) {
      await tx
        .insert(configurationVersionFiles)
        .values(prev.map((f) => ({ companyId: a.companyId, configurationVersionId: toVersionId, fileId: f.fileId, fileType: f.fileType, createdBy: a.userId })));
    }
  }

  private async assertFamily(tx: Tx, a: AuthContext, familyId: string | null) {
    if (!familyId) return;
    const [f] = await tx.select().from(furnitureFamilies).where(and(eq(furnitureFamilies.id, familyId), eq(furnitureFamilies.companyId, a.companyId)));
    if (!f) throw new AppError(HttpStatus.BAD_REQUEST, 'FAMILY_NOT_FOUND', 'La familia no existe');
    if (f.status !== 'ACTIVE') throw Errors.conflict('FAMILY_ARCHIVED', 'La familia está archivada');
  }

  private async nextCode(tx: Tx, a: AuthContext): Promise<string> {
    const prefix = 'CONF';
    for (;;) {
      const [seq] = await tx
        .insert(moduleCodeSequences)
        .values({ companyId: a.companyId, prefix, lastValue: 1 })
        .onConflictDoUpdate({ target: [moduleCodeSequences.companyId, moduleCodeSequences.prefix], set: { lastValue: sql`${moduleCodeSequences.lastValue} + 1` } })
        .returning();
      const code = `${prefix}-${String(seq!.lastValue).padStart(4, '0')}`;
      const [taken] = await tx
        .select({ id: furnitureConfigurations.id })
        .from(furnitureConfigurations)
        .where(and(eq(furnitureConfigurations.companyId, a.companyId), sql`lower(${furnitureConfigurations.configurationCode}) = lower(${code})`));
      if (!taken) return code;
    }
  }

  /* ───── Oficiales (solo administrador) ───── */

  create(a: AuthContext, input: ConfigurationCreateInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.assertFamily(tx, a, input.familyId);
      await this.assertContent(tx, a, input.version);
      const [c] = await tx
        .insert(furnitureConfigurations)
        .values({
          companyId: a.companyId,
          configurationCode: input.configurationCode ?? (await this.nextCode(tx, a)),
          name: input.name,
          familyId: input.familyId,
          arrangementType: input.arrangementType,
          description: input.description,
          publicationStatus: 'PUBLISHED',
          createdBy: a.userId,
        })
        .returning();
      await this.insertVersion(tx, a, c!.id, 1, input.version, 'APPROVED');
      const d = await this.detail(tx, a, c!.id);
      await this.log(a, tx, 'configuration.created', c!.id, null, this.auditView(d), meta);
      return d;
    });
  }

  private async lockOfficial(tx: Tx, a: AuthContext, id: string) {
    const [c] = await tx.select().from(furnitureConfigurations).where(and(eq(furnitureConfigurations.id, id), eq(furnitureConfigurations.companyId, a.companyId))).for('update');
    if (!c || !OFFICIAL.includes(c.publicationStatus)) throw Errors.notFound();
    if (c.publicationStatus !== 'PUBLISHED') throw Errors.conflict('CONFIGURATION_ARCHIVED', 'Recupera la configuración antes de editarla');
    return c;
  }

  updateInfo(a: AuthContext, id: string, input: ConfigurationInfo, meta: Meta) {
    return this.tx(a, async (tx) => {
      const c = await this.lockOfficial(tx, a, id);
      if (input.familyId !== c.familyId) await this.assertFamily(tx, a, input.familyId);
      const before = { configurationCode: c.configurationCode, name: c.name, familyId: c.familyId, arrangementType: c.arrangementType, description: c.description };
      const after = { ...input, configurationCode: input.configurationCode ?? c.configurationCode };
      await tx.update(furnitureConfigurations).set({ ...after, updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureConfigurations.id, id));
      await this.log(a, tx, 'configuration.updated', id, before, after, meta);
      return this.detail(tx, a, id);
    });
  }

  newVersion(a: AuthContext, id: string, input: ConfigurationVersionInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.lockOfficial(tx, a, id);
      await this.assertContent(tx, a, input);
      const before = await this.detail(tx, a, id);
      const v = await this.insertVersion(tx, a, id, before.versionNumber + 1, input, 'APPROVED');
      await this.copyFiles(tx, a, before.version.id, v.id);
      const after = await this.detail(tx, a, id);
      await this.log(a, tx, 'configuration.version_approved', id, this.auditView(before), this.auditView(after), meta);
      return after;
    });
  }

  setStatus(a: AuthContext, id: string, status: 'PUBLISHED' | 'ARCHIVED', meta: Meta) {
    return this.tx(a, async (tx) => {
      const [c] = await tx.select().from(furnitureConfigurations).where(and(eq(furnitureConfigurations.id, id), eq(furnitureConfigurations.companyId, a.companyId))).for('update');
      if (!c || !OFFICIAL.includes(c.publicationStatus)) throw Errors.notFound();
      if (c.publicationStatus !== status) {
        await tx.update(furnitureConfigurations).set({ publicationStatus: status, updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureConfigurations.id, id));
        await this.log(a, tx, status === 'ARCHIVED' ? 'configuration.archived' : 'configuration.restored', id, { status: c.publicationStatus }, { status }, meta);
      }
      return this.detail(tx, a, id);
    });
  }

  /* ───── Borradores y pruebas del diseñador ───── */

  private draftValues(a: AuthContext, kind: 'PRIVATE' | 'TEST') {
    return {
      companyId: a.companyId,
      configurationCode: null,
      publicationStatus: kind,
      expiresAt: kind === 'TEST' ? new Date(Date.now() + TEST_CONFIGURATION_DAYS * DAY_MS) : null,
      createdBy: a.userId,
    };
  }

  createDraft(a: AuthContext, input: ConfigurationNewDraftInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.assertFamily(tx, a, input.familyId);
      await this.assertContent(tx, a, input.version);
      const [c] = await tx
        .insert(furnitureConfigurations)
        .values({ ...this.draftValues(a, input.kind), name: input.name, familyId: input.familyId, arrangementType: input.arrangementType, description: input.description })
        .returning();
      await this.insertVersion(tx, a, c!.id, 1, input.version, 'DRAFT');
      const d = await this.detail(tx, a, c!.id);
      await this.log(a, tx, input.kind === 'TEST' ? 'configuration.test_created' : 'configuration.draft_created', c!.id, null, this.auditView(d), meta);
      return d;
    });
  }

  duplicate(a: AuthContext, id: string, kind: 'PRIVATE' | 'TEST', meta: Meta) {
    return this.tx(a, async (tx) => {
      const src = await this.detail(tx, a, id);
      if (src.publicationStatus !== 'PUBLISHED') throw Errors.conflict('CONFIGURATION_NOT_PUBLISHED', 'Solo se duplican configuraciones publicadas');
      const [c] = await tx
        .insert(furnitureConfigurations)
        .values({
          ...this.draftValues(a, kind),
          name: src.name,
          familyId: src.family?.id ?? null,
          arrangementType: src.arrangementType,
          description: src.description,
          sourceVersionId: src.version.id,
        })
        .returning();
      const [v] = await tx
        .insert(configurationVersions)
        .values({ companyId: a.companyId, configurationId: c!.id, versionNumber: 1, overallDimensions: src.dimensions, seatCount: src.seatCount, status: 'DRAFT', createdBy: a.userId })
        .returning();
      await this.insertLines(tx, a, v!.id, { ...this.contentOf(src), versionLabel: null, changeNote: null });
      await this.copyFiles(tx, a, src.version.id, v!.id);
      await this.log(a, tx, 'configuration.duplicated', c!.id, null, { from: src.configurationCode, version: src.versionNumber, kind }, meta);
      return this.detail(tx, a, c!.id);
    });
  }

  private async lockDraft(tx: Tx, a: AuthContext, id: string, statuses: ConfigurationStatus[]) {
    const [c] = await tx.select().from(furnitureConfigurations).where(and(eq(furnitureConfigurations.id, id), eq(furnitureConfigurations.companyId, a.companyId))).for('update');
    if (!c || !this.canSee(a, c) || !['PRIVATE', 'PENDING', 'TEST'].includes(c.publicationStatus)) throw Errors.notFound();
    if (!statuses.includes(c.publicationStatus as ConfigurationStatus)) throw Errors.conflict('INVALID_STATE', 'Esta acción no está disponible en el estado actual');
    const [v] = await tx.select().from(configurationVersions).where(eq(configurationVersions.configurationId, id)).orderBy(desc(configurationVersions.versionNumber)).limit(1);
    return { c, v: v! };
  }

  private ownerOnly(a: AuthContext, c: ConfigRow) {
    if (c.createdBy !== a.userId) throw Errors.forbidden();
  }

  private notExpired(c: ConfigRow) {
    if (this.expired(c)) throw Errors.conflict('TEST_EXPIRED', 'La configuración de prueba venció');
  }

  saveDraft(a: AuthContext, id: string, input: ConfigurationDraftInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const { c, v } = await this.lockDraft(tx, a, id, ['PRIVATE', 'TEST']);
      this.ownerOnly(a, c);
      this.notExpired(c);
      if (input.familyId !== c.familyId) await this.assertFamily(tx, a, input.familyId);
      await this.assertContent(tx, a, input.version);
      const before = await this.detail(tx, a, id);
      await tx
        .update(furnitureConfigurations)
        .set({ name: input.name, familyId: input.familyId, arrangementType: input.arrangementType, description: input.description, updatedAt: new Date(), updatedBy: a.userId })
        .where(eq(furnitureConfigurations.id, id));
      await tx
        .update(configurationVersions)
        .set({ overallDimensions: input.version.dimensions, seatCount: input.version.seatCount, changeNote: input.version.changeNote, versionLabel: input.version.versionLabel })
        .where(eq(configurationVersions.id, v.id));
      await tx.delete(configurationVersionModules).where(eq(configurationVersionModules.configurationVersionId, v.id));
      await tx.delete(configurationVersionComponents).where(eq(configurationVersionComponents.configurationVersionId, v.id));
      await this.insertLines(tx, a, v.id, input.version);
      const after = await this.detail(tx, a, id);
      await this.log(a, tx, 'configuration.draft_saved', id, this.auditView(before), this.auditView(after), meta);
      return after;
    });
  }

  submit(a: AuthContext, id: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      const { c, v } = await this.lockDraft(tx, a, id, ['PRIVATE']);
      this.ownerOnly(a, c);
      await this.assertContent(tx, a, this.contentOf(await this.detail(tx, a, id)));
      await tx.update(furnitureConfigurations).set({ publicationStatus: 'PENDING', updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureConfigurations.id, id));
      await tx.update(configurationVersions).set({ status: 'PENDING' }).where(eq(configurationVersions.id, v.id));
      await this.log(a, tx, 'configuration.submitted', id, { status: 'PRIVATE' }, { status: 'PENDING' }, meta);
      return this.detail(tx, a, id);
    });
  }

  discard(a: AuthContext, id: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      const { c } = await this.lockDraft(tx, a, id, ['PRIVATE', 'TEST']);
      this.ownerOnly(a, c);
      await tx.update(furnitureConfigurations).set({ publicationStatus: 'DISCARDED', updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureConfigurations.id, id));
      await this.log(a, tx, 'configuration.discarded', id, { status: c.publicationStatus }, { status: 'DISCARDED' }, meta);
    });
  }

  /**
   * Regla especial (Documento 03 §5, Documento 04 §6): el diseñador publica su configuración de
   * prueba sin aprobación previa y el administrador recibe un aviso. Solo aplica a pruebas.
   */
  publishTest(a: AuthContext, id: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      const { c, v } = await this.lockDraft(tx, a, id, ['TEST']);
      this.ownerOnly(a, c);
      this.notExpired(c);
      await this.assertContent(tx, a, this.contentOf(await this.detail(tx, a, id)));
      const code = await this.nextCode(tx, a);
      await tx
        .update(furnitureConfigurations)
        .set({ configurationCode: code, publicationStatus: 'PUBLISHED', publishedFromTest: true, expiresAt: null, updatedAt: new Date(), updatedBy: a.userId })
        .where(eq(furnitureConfigurations.id, id));
      await tx.update(configurationVersions).set({ status: 'APPROVED', approvedBy: a.userId, approvedAt: new Date() }).where(eq(configurationVersions.id, v.id));
      const admins = await this.managers(tx, a);
      const [me] = await tx.select({ fullName: users.fullName }).from(users).where(eq(users.id, a.userId));
      const recipients = admins.filter((u) => u !== a.userId);
      if (recipients.length) {
        await tx.insert(notifications).values(
          recipients.map((r) => ({
            companyId: a.companyId,
            recipientId: r,
            notificationType: 'configuration.test_published',
            title: `${me?.fullName ?? '—'} publicó la configuración de prueba ${code}`,
            body: c.name,
            entityType: 'configuration',
            entityId: id,
          })),
        );
      }
      const after = await this.detail(tx, a, id);
      await this.log(a, tx, 'configuration.test_published', id, { status: 'TEST' }, { ...this.auditView(after), notified: recipients.length }, meta);
      return after;
    });
  }

  /** Personas activas de la empresa que pueden aprobar configuraciones (`modules.manage`). */
  private async managers(tx: Tx, a: AuthContext): Promise<string[]> {
    const rows = await tx
      .select({ userId: companyMemberships.userId })
      .from(companyMemberships)
      .innerJoin(membershipRoles, eq(membershipRoles.membershipId, companyMemberships.id))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, membershipRoles.roleId))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(and(eq(companyMemberships.companyId, a.companyId), eq(companyMemberships.status, 'ACTIVE'), eq(permissions.code, PERMISSIONS.MODULES_MANAGE)));
    return [...new Set(rows.map((r) => r.userId))];
  }

  reject(a: AuthContext, id: string, note: string, meta: Meta) {
    return this.tx(a, async (tx) => {
      const { v } = await this.lockDraft(tx, a, id, ['PENDING']);
      await tx.update(furnitureConfigurations).set({ publicationStatus: 'PRIVATE', reviewNote: note, updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureConfigurations.id, id));
      await tx.update(configurationVersions).set({ status: 'DRAFT' }).where(eq(configurationVersions.id, v.id));
      await this.log(a, tx, 'configuration.draft_rejected', id, { status: 'PENDING' }, { status: 'PRIVATE' }, meta, note);
    });
  }

  approve(a: AuthContext, id: string, input: ConfigurationApproveInput, meta: Meta) {
    return this.tx(a, async (tx) => {
      const { v } = await this.lockDraft(tx, a, id, ['PENDING']);
      const d = await this.detail(tx, a, id);
      const content = this.contentOf(d);
      await this.assertContent(tx, a, content);
      if (input.as === 'NEW_CONFIGURATION') {
        const code = input.configurationCode ?? (await this.nextCode(tx, a));
        await tx
          .update(furnitureConfigurations)
          .set({ configurationCode: code, publicationStatus: 'PUBLISHED', reviewNote: null, updatedAt: new Date(), updatedBy: a.userId })
          .where(eq(furnitureConfigurations.id, id));
        await tx.update(configurationVersions).set({ status: 'APPROVED', approvedBy: a.userId, approvedAt: new Date() }).where(eq(configurationVersions.id, v.id));
        const after = await this.detail(tx, a, id);
        await this.log(a, tx, 'configuration.draft_approved', id, { status: 'PENDING' }, { as: 'NEW_CONFIGURATION', ...this.auditView(after) }, meta);
        return after;
      }
      if (!d.source) throw Errors.conflict('CONFIGURATION_NO_SOURCE', 'Este borrador no viene de una configuración oficial');
      const target = d.source.configurationId;
      await this.lockOfficial(tx, a, target);
      const before = await this.detail(tx, a, target);
      const nv = await this.insertVersion(tx, a, target, before.versionNumber + 1, { ...content, changeNote: content.changeNote ?? `Propuesta de ${d.createdBy.fullName}` }, 'APPROVED');
      await this.copyFiles(tx, a, before.version.id, nv.id);
      await tx.update(furnitureConfigurations).set({ publicationStatus: 'MERGED', reviewNote: null, updatedAt: new Date(), updatedBy: a.userId }).where(eq(furnitureConfigurations.id, id));
      const after = await this.detail(tx, a, target);
      await this.log(a, tx, 'configuration.version_approved', target, this.auditView(before), { ...this.auditView(after), fromDraft: id }, meta);
      await this.log(a, tx, 'configuration.draft_approved', id, { status: 'PENDING' }, { as: 'NEW_VERSION', configuration: before.configurationCode, version: after.versionNumber }, meta);
      return after;
    });
  }

  /* ───── Archivos ───── */

  attachFile(a: AuthContext, id: string, input: { fileId: string; fileType: ModuleFileType }, meta: Meta) {
    return this.tx(a, async (tx) => {
      await this.lockOfficial(tx, a, id);
      const cur = await this.detail(tx, a, id);
      const [f] = await tx.select().from(files).where(and(eq(files.id, input.fileId), eq(files.companyId, a.companyId)));
      if (!f || f.status !== 'ACTIVE') throw new AppError(HttpStatus.BAD_REQUEST, 'FILE_NOT_FOUND', 'El archivo no existe');
      if (!MODULE_FILE_MIME[input.fileType].includes(f.mimeType)) {
        throw new AppError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'FILE_TYPE_NOT_ALLOWED_FOR_SLOT', 'Este tipo de archivo no se admite en esa sección');
      }
      const [dup] = await tx
        .select({ id: configurationVersionFiles.id })
        .from(configurationVersionFiles)
        .where(and(eq(configurationVersionFiles.configurationVersionId, cur.version.id), eq(configurationVersionFiles.fileId, f.id)));
      if (dup) throw Errors.conflict('FILE_ALREADY_ATTACHED', 'Ese archivo ya está en la ficha');
      await tx
        .insert(configurationVersionFiles)
        .values({ companyId: a.companyId, configurationVersionId: cur.version.id, fileId: f.id, fileType: input.fileType, createdBy: a.userId });
      await this.log(a, tx, 'configuration.file_added', id, null, { fileId: f.id, fileType: input.fileType, name: f.originalName, version: cur.versionNumber }, meta);
      return this.detail(tx, a, id);
    });
  }

  async fileUrl(a: AuthContext, id: string, linkId: string) {
    const fileId = await this.tx(a, async (tx) => {
      await this.detail(tx, a, id);
      const [l] = await tx
        .select({ fileId: configurationVersionFiles.fileId })
        .from(configurationVersionFiles)
        .innerJoin(configurationVersions, eq(configurationVersions.id, configurationVersionFiles.configurationVersionId))
        .where(and(eq(configurationVersionFiles.id, linkId), eq(configurationVersions.configurationId, id), eq(configurationVersionFiles.companyId, a.companyId)));
      if (!l) throw Errors.notFound();
      return l.fileId;
    });
    return this.filesService.downloadUrl(a, fileId, { skipCatalogCheck: true });
  }
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
