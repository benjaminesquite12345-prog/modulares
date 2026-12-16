import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { moduleApproveSchema, moduleCreateSchema, moduleDraftSchema, moduleFileLinkSchema, moduleInfoSchema, moduleListQuerySchema, moduleVersionInputSchema } from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { ModulesService } from './modules.service';

const rejectSchema = z.object({ note: z.string().trim().min(1).max(500) });
const versionQuery = z.object({ version: z.coerce.number().int().min(1).optional() });

/** Módulos: el desglose de componentes es técnico; la asesora de ventas no tiene `modules.read`. */
@Controller('modules')
export class ModulesController {
  constructor(private readonly modules: ModulesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MODULES_READ)
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.modules.list(a, parse(moduleListQuerySchema, q));
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.MODULES_READ)
  get(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query() q: unknown) {
    return this.modules.get(a, id, parse(versionQuery, q).version);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  create(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.modules.create(a, parse(moduleCreateSchema, body), clientMeta(req));
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.modules.updateInfo(a, id, parse(moduleInfoSchema, body), clientMeta(req));
  }

  @Post(':id/versions')
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  newVersion(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.modules.newVersion(a, id, parse(moduleVersionInputSchema, body), clientMeta(req));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  archive(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.modules.setStatus(a, id, 'ARCHIVED', clientMeta(req));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  restore(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.modules.setStatus(a, id, 'PUBLISHED', clientMeta(req));
  }

  @Post(':id/files')
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  attach(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.modules.attachFile(a, id, parse(moduleFileLinkSchema, body), clientMeta(req));
  }

  @Get(':id/files/:linkId/url')
  @RequirePermissions(PERMISSIONS.MODULES_READ)
  url(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('linkId', ParseUUIDPipe) linkId: string) {
    return this.modules.fileUrl(a, id, linkId);
  }

  /* ───── Borradores (Fase 3, Parte 2) ───── */

  @Post(':id/duplicate')
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  duplicate(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.modules.duplicate(a, id, clientMeta(req));
  }

  @Put(':id/draft')
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  saveDraft(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.modules.saveDraft(a, id, parse(moduleDraftSchema, body), clientMeta(req));
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  submit(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.modules.submit(a, id, clientMeta(req));
  }

  @Post(':id/discard')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.MODULES_DESIGN)
  discard(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.modules.discard(a, id, clientMeta(req));
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  approve(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.modules.approve(a, id, parse(moduleApproveSchema, body), clientMeta(req));
  }

  @Post(':id/reject')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.MODULES_MANAGE)
  reject(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.modules.reject(a, id, parse(rejectSchema, body).note, clientMeta(req));
  }
}
