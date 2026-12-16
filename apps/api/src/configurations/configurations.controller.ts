import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import {
  configurationApproveSchema,
  configurationCreateSchema,
  configurationDraftSchema,
  configurationDuplicateSchema,
  configurationInfoSchema,
  configurationListQuerySchema,
  configurationNewDraftSchema,
  configurationVersionInputSchema,
  moduleFileLinkSchema,
} from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { ConfigurationsService } from './configurations.service';

const versionQuery = z.object({ version: z.coerce.number().int().min(1).optional() });
const rejectSchema = z.object({ note: z.string().trim().min(1).max(500) });
const compareQuery = z.object({
  ids: z
    .string()
    .transform((s) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))])
    .pipe(z.array(z.uuid()).min(2).max(4)),
});

/** Configuraciones completas: mismos permisos que los módulos (sección «Módulos y configuraciones»). */
@Controller('configurations')
export class ConfigurationsController {
  constructor(private readonly configs: ConfigurationsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MODULES_READ)
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.configs.list(a, parse(configurationListQuerySchema, q));
  }

  @Get('compare')
  @RequirePermissions(PERMISSIONS.MODULES_READ)
  compare(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.configs.compare(a, parse(compareQuery, q).ids);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.MODULES_READ)
  get(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query() q: unknown) {
    return this.configs.get(a, id, parse(versionQuery, q).version);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  create(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.configs.create(a, parse(configurationCreateSchema, body), clientMeta(req));
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.configs.updateInfo(a, id, parse(configurationInfoSchema, body), clientMeta(req));
  }

  @Post(':id/versions')
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  newVersion(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.configs.newVersion(a, id, parse(configurationVersionInputSchema, body), clientMeta(req));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  archive(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.configs.setStatus(a, id, 'ARCHIVED', clientMeta(req));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  restore(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.configs.setStatus(a, id, 'PUBLISHED', clientMeta(req));
  }

  @Post(':id/files')
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  attach(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.configs.attachFile(a, id, parse(moduleFileLinkSchema, body), clientMeta(req));
  }

  @Get(':id/files/:linkId/url')
  @RequirePermissions(PERMISSIONS.MODULES_READ)
  url(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('linkId', ParseUUIDPipe) linkId: string) {
    return this.configs.fileUrl(a, id, linkId);
  }

  /* ───── Borradores y pruebas ───── */

  @Post('drafts')
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  createDraft(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.configs.createDraft(a, parse(configurationNewDraftSchema, body), clientMeta(req));
  }

  @Post(':id/duplicate')
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  duplicate(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.configs.duplicate(a, id, parse(configurationDuplicateSchema, body ?? {}).kind, clientMeta(req));
  }

  @Put(':id/draft')
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  saveDraft(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.configs.saveDraft(a, id, parse(configurationDraftSchema, body), clientMeta(req));
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  submit(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.configs.submit(a, id, clientMeta(req));
  }

  @Post(':id/discard')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  discard(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.configs.discard(a, id, clientMeta(req));
  }

  @Post(':id/publish-test')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  publishTest(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.configs.publishTest(a, id, clientMeta(req));
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  approve(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.configs.approve(a, id, parse(configurationApproveSchema, body), clientMeta(req));
  }

  @Post(':id/reject')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  reject(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.configs.reject(a, id, parse(rejectSchema, body).note, clientMeta(req));
  }
}
