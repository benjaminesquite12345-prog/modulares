import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { FILE_LIMITS } from '@modulares/contracts';
import { componentFiles, configurationVersionFiles, files, moduleVersionFiles, withTenant, type Db } from '@modulares/db';
import { PERMISSIONS } from '@modulares/permissions';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors';
import type { AuthContext } from '../common/request';
import { DB } from '../database/database.module';
import type { Meta } from '../identity/auth.service';
import { EXTENSIONS, GENERIC_DECLARED, sniffMime, type StorageAdapter } from './storage';

export const STORAGE = Symbol('STORAGE');
export const URL_TTL_SECONDS = 300;

export interface UploadedBinary {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class FilesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(STORAGE) private readonly storage: StorageAdapter,
    private readonly audit: AuditService,
  ) {}

  async upload(a: AuthContext, f: UploadedBinary | undefined, meta: Meta) {
    if (!f) throw new AppError(HttpStatus.BAD_REQUEST, 'FILE_REQUIRED', 'No se recibió ningún archivo');
    const real = sniffMime(f.buffer);
    const max = (real && FILE_LIMITS.maxBytesByMime[real]) || FILE_LIMITS.maxBytes;
    if (f.size > max) {
      throw new AppError(HttpStatus.PAYLOAD_TOO_LARGE, 'FILE_TOO_LARGE', `El archivo supera ${max / 1024 / 1024} MB`, { maxMb: max / 1024 / 1024 });
    }
    const ext = path.extname(f.originalname).toLowerCase();
    const declaredOk = real === f.mimetype || (real !== null && GENERIC_DECLARED[real]?.includes(f.mimetype));
    if (!real || !FILE_LIMITS.allowedMime.includes(real) || !declaredOk || !EXTENSIONS[real]?.includes(ext)) {
      throw new AppError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'FILE_TYPE_NOT_ALLOWED', 'Tipo de archivo no permitido o no coincide con su contenido');
    }
    const now = new Date();
    // Clave no predecible e independiente del nombre original.
    const key = `${a.companyId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`;
    const checksum = createHash('sha256').update(f.buffer).digest('hex');
    const originalName = path.basename(f.originalname).replace(/[\u0000-\u001f"\\/]/g, '_').slice(0, 255);
    await this.storage.put(key, f.buffer, real);
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const [row] = await tx
        .insert(files)
        .values({
          companyId: a.companyId,
          storageProvider: this.storage.provider,
          storageKey: key,
          originalName,
          mimeType: real,
          sizeBytes: f.size,
          checksum,
          uploadedBy: a.userId,
        })
        .returning();
      await this.audit.record(
        { companyId: a.companyId, actorId: a.userId, action: 'file.uploaded', entityType: 'file', entityId: row!.id, after: { originalName, mimeType: real, sizeBytes: f.size, checksum }, ...meta },
        tx,
      );
      return this.view(row!);
    });
  }

  /** Emite una URL temporal solo después de comprobar empresa y estado. */
  async downloadUrl(a: AuthContext, fileId: string, opts: { skipCatalogCheck?: boolean } = {}) {
    const f = await this.find(a, fileId);
    if (!opts.skipCatalogCheck) await this.assertCatalogAccess(a, fileId);
    if (f.status !== 'ACTIVE') throw Errors.notFound();
    const url = await this.storage.signedUrl(f.storageKey, { expiresInSeconds: URL_TTL_SECONDS, fileName: f.originalName, mimeType: f.mimeType });
    return { url, expiresAt: new Date(Date.now() + URL_TTL_SECONDS * 1000).toISOString() };
  }

  /** Firma una URL temporal para un archivo ya autorizado por quien llama (miniaturas del catálogo). */
  signedUrlFor(f: { storageKey: string; originalName: string; mimeType: string }) {
    return this.storage.signedUrl(f.storageKey, { expiresInSeconds: URL_TTL_SECONDS, fileName: f.originalName, mimeType: f.mimeType });
  }

  async metadata(a: AuthContext, fileId: string) {
    const f = await this.find(a, fileId);
    await this.assertCatalogAccess(a, fileId);
    return this.view(f);
  }

  /**
   * Los archivos de fichas de componentes y de módulos son parte del catálogo técnico:
   * quien no puede verlo (asesora de ventas) tampoco los obtiene por la ruta genérica.
   */
  private async assertCatalogAccess(a: AuthContext, fileId: string) {
    const canCatalog = a.permissions.includes(PERMISSIONS.CATALOG_READ);
    const canModules = a.permissions.includes(PERMISSIONS.MODULES_READ);
    if (canCatalog && canModules) return;
    const linked = await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const inCatalog = canCatalog ? [] : await tx.select({ id: componentFiles.id }).from(componentFiles).where(eq(componentFiles.fileId, fileId)).limit(1);
      const inModules = canModules ? [] : await tx.select({ id: moduleVersionFiles.id }).from(moduleVersionFiles).where(eq(moduleVersionFiles.fileId, fileId)).limit(1);
      const inConfigs = canModules ? [] : await tx.select({ id: configurationVersionFiles.id }).from(configurationVersionFiles).where(eq(configurationVersionFiles.fileId, fileId)).limit(1);
      return inCatalog.length + inModules.length + inConfigs.length;
    });
    if (linked) throw Errors.notFound();
  }

  /** Archivar (nunca borrar). Lo puede hacer quien lo subió o el administrador. */
  async setArchived(a: AuthContext, fileId: string, archived: boolean, meta: Meta) {
    await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const [f] = await tx.select().from(files).where(and(eq(files.id, fileId), eq(files.companyId, a.companyId))).for('update');
      if (!f) throw Errors.notFound();
      const isAdmin = a.permissions.includes('users.manage');
      if (archived ? !(isAdmin || f.uploadedBy === a.userId) : !isAdmin) throw Errors.forbidden();
      await tx
        .update(files)
        .set({ status: archived ? 'ARCHIVED' : 'ACTIVE', archivedAt: archived ? new Date() : null })
        .where(eq(files.id, f.id));
      await this.audit.record(
        { companyId: a.companyId, actorId: a.userId, action: archived ? 'file.archived' : 'file.restored', entityType: 'file', entityId: f.id, before: { status: f.status }, after: { status: archived ? 'ARCHIVED' : 'ACTIVE' }, ...meta },
        tx,
      );
    });
  }

  private async find(a: AuthContext, fileId: string) {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const [f] = await tx.select().from(files).where(and(eq(files.id, fileId), eq(files.companyId, a.companyId)));
      // Un archivo de otra empresa responde igual que uno inexistente.
      if (!f) throw Errors.notFound();
      return f;
    });
  }

  private view(f: typeof files.$inferSelect) {
    return {
      id: f.id,
      originalName: f.originalName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      checksum: f.checksum,
      status: f.status,
      uploadedBy: f.uploadedBy,
      uploadedAt: f.uploadedAt,
    };
  }
}
