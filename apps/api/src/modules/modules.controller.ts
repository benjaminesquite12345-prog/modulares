import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { moduleCreateSchema, moduleFileLinkSchema, moduleInfoSchema, moduleListQuerySchema, moduleVersionInputSchema } from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { ModulesService } from './modules.service';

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
}
