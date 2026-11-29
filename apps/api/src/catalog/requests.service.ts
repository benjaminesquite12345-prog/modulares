import { HttpStatus, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { componentRequests, components, materials, users, type Tx } from '@modulares/db';
import type { ComponentInput, ComponentRequestInput, ComponentRequestView, Dimensions, RequestStatus } from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import type { Meta } from '../identity/auth.service';
import { ComponentsService } from './components.service';

/**
 * Solicitudes de componentes faltantes (Documento 04 §5): el diseñador pide
 * un componente que no existe; solo el administrador lo aprueba y, al
 * hacerlo, crea el componente oficial con los datos que él confirma.
 */
@Injectable()
export class RequestsService {
  constructor(
    private readonly components: ComponentsService,
    private readonly audit: AuditService,
  ) {}

  private log(a: AuthContext, tx: Tx, action: string, entityId: string, before: unknown, after: unknown, meta: Meta, reason?: string) {
    return this.audit.record(
      { companyId: a.companyId, actorId: a.userId, action, entityType: 'component_request', entityId, before, after, reason, ip: meta.ip, userAgent: meta.userAgent },
      tx,
    );
  }

  /** El administrador ve todas; quien solicita ve solo las suyas. */
  list(a: AuthContext, status?: RequestStatus) {
    const isAdmin = a.permissions.includes(PERMISSIONS.CATALOG_MANAGE);
    if (!isAdmin && !a.permissions.includes(PERMISSIONS.CATALOG_PROPOSE)) throw Errors.forbidden();
    return this.components.run(a, async (tx) => {
      const conds = [eq(componentRequests.companyId, a.companyId)];
      if (!isAdmin) conds.push(eq(componentRequests.requestedBy, a.userId));
      if (status) conds.push(eq(componentRequests.status, status));
      const rows = await tx
        .select({ r: componentRequests, fullName: users.fullName, m: materials, c: { id: components.id, modularCode: components.modularCode } })
        .from(componentRequests)
        .innerJoin(users, eq(users.id, componentRequests.requestedBy))
        .leftJoin(materials, eq(materials.id, componentRequests.proposedMaterialId))
        .leftJoin(components, eq(components.id, componentRequests.createdComponentId))
        .where(and(...conds))
        .orderBy(desc(componentRequests.createdAt))
        .limit(200);
      return rows.map(
        (x): ComponentRequestView => ({
          id: x.r.id,
          name: x.r.name,
          description: x.r.description,
          proposedMaterial: x.m ? { id: x.m.id, code: x.m.code, name: x.m.name } : null,
          dimensions: (x.r.dimensions ?? {}) as Dimensions,
          status: x.r.status as RequestStatus,
          requestedBy: { id: x.r.requestedBy, fullName: x.fullName },
          reviewNote: x.r.reviewNote,
          createdComponent: x.c?.id ? { id: x.c.id, modularCode: x.c.modularCode } : null,
          createdAt: x.r.createdAt.toISOString(),
          reviewedAt: x.r.reviewedAt?.toISOString() ?? null,
        }),
      );
    });
  }

  create(a: AuthContext, input: ComponentRequestInput, meta: Meta) {
    return this.components.run(a, async (tx) => {
      if (input.proposedMaterialId) {
        const [m] = await tx
          .select({ status: materials.status })
          .from(materials)
          .where(and(eq(materials.id, input.proposedMaterialId), eq(materials.companyId, a.companyId)));
        if (!m) throw new AppError(HttpStatus.BAD_REQUEST, 'MATERIAL_NOT_FOUND', 'El material no existe');
        if (m.status !== 'ACTIVE') throw Errors.conflict('MATERIAL_ARCHIVED', 'El material está archivado');
      }
      const [r] = await tx.insert(componentRequests).values({ ...input, companyId: a.companyId, requestedBy: a.userId }).returning();
      await this.log(a, tx, 'catalog.component_requested', r!.id, null, input, meta);
      return { id: r!.id };
    });
  }

  /** Crea el componente oficial con los datos que confirma el administrador y cierra la solicitud, todo junto. */
  approve(a: AuthContext, id: string, input: ComponentInput, meta: Meta) {
    return this.components.run(a, async (tx) => {
      await this.lockPending(tx, a, id);
      const created = await this.components.createIn(tx, a, input, meta);
      await tx
        .update(componentRequests)
        .set({ status: 'APPROVED', reviewedBy: a.userId, reviewedAt: new Date(), createdComponentId: created.id })
        .where(eq(componentRequests.id, id));
      await this.log(a, tx, 'catalog.component_request_approved', id, { status: 'PENDING' }, { status: 'APPROVED', componentId: created.id, modularCode: created.modularCode }, meta);
      return created;
    });
  }

  reject(a: AuthContext, id: string, note: string, meta: Meta) {
    return this.components.run(a, async (tx) => {
      await this.lockPending(tx, a, id);
      await tx
        .update(componentRequests)
        .set({ status: 'REJECTED', reviewedBy: a.userId, reviewedAt: new Date(), reviewNote: note })
        .where(eq(componentRequests.id, id));
      await this.log(a, tx, 'catalog.component_request_rejected', id, { status: 'PENDING' }, { status: 'REJECTED' }, meta, note);
    });
  }

  private async lockPending(tx: Tx, a: AuthContext, id: string) {
    const [r] = await tx
      .select()
      .from(componentRequests)
      .where(and(eq(componentRequests.id, id), eq(componentRequests.companyId, a.companyId)))
      .for('update');
    if (!r) throw Errors.notFound();
    if (r.status !== 'PENDING') throw Errors.conflict('REQUEST_ALREADY_REVIEWED', 'Esta solicitud ya fue revisada');
    return r;
  }
}
