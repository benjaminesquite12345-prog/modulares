import { Body, Controller, Get, Inject, Patch, Req } from '@nestjs/common';
import type { Request } from 'express';
import { eq } from 'drizzle-orm';
import { companySettingsSchema } from '@modulares/contracts';
import { companies, withTenant, type Db } from '@modulares/db';
import { PERMISSIONS } from '@modulares/permissions';
import { AuditService } from '../audit/audit.service';
import { Auth, RequirePermissions } from '../common/decorators';
import { AppError, Errors } from '../common/errors';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { DB } from '../database/database.module';
import { HttpStatus } from '@nestjs/common';

const view = (c: typeof companies.$inferSelect) => ({
  id: c.id,
  slug: c.slug,
  tradeName: c.tradeName,
  defaultLocale: c.defaultLocale,
  timezone: c.timezone,
  dateFormat: c.dateFormat,
  defaultCurrency: c.defaultCurrency,
  isDemo: c.isDemo,
});

/**
 * Configuración básica de la empresa (Documento 01 §22). Logotipo, colores,
 * numeración, prefijos y plantillas se añaden en fases posteriores.
 */
@Controller('company/settings')
export class CompanyController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.COMPANY_SETTINGS_READ)
  get(@Auth() a: AuthContext) {
    return withTenant(this.db, { companyId: a.companyId }, async (tx) => {
      const [c] = await tx.select().from(companies).where(eq(companies.id, a.companyId));
      if (!c) throw Errors.notFound();
      return view(c);
    });
  }

  @Patch()
  @RequirePermissions(PERMISSIONS.COMPANY_SETTINGS_UPDATE)
  update(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    const input = parse(companySettingsSchema, body);
    if (!Intl.supportedValuesOf('timeZone').includes(input.timezone)) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Zona horaria no válida');
    }
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const [before] = await tx.select().from(companies).where(eq(companies.id, a.companyId)).for('update');
      if (!before) throw Errors.notFound();
      const [after] = await tx
        .update(companies)
        .set({ ...input, updatedAt: new Date(), updatedBy: a.userId })
        .where(eq(companies.id, a.companyId))
        .returning();
      await this.audit.record(
        { companyId: a.companyId, actorId: a.userId, action: 'company.settings_updated', entityType: 'company', entityId: a.companyId, before: view(before), after: view(after!), ...clientMeta(req) },
        tx,
      );
      return view(after!);
    });
  }
}
