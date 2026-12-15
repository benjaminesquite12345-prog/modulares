import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { compareQuerySchema, componentFileLinkSchema, componentInputSchema, componentListQuerySchema } from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { ComponentsService } from './components.service';

@Controller('catalog/components')
export class ComponentsController {
  constructor(private readonly components: ComponentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.components.list(a, parse(componentListQuerySchema, q));
  }

  /** Antes de ':id' para que «compare» no se lea como un identificador. */
  @Get('compare')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  compare(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.components.compare(a, parse(compareQuerySchema, q).ids);
  }

  @Post(':id/favorite')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  favorite(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.components.setFavorite(a, id, true);
  }

  @Post(':id/unfavorite')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  unfavorite(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.components.setFavorite(a, id, false);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  get(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.components.get(a, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  create(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.components.create(a, parse(componentInputSchema, body), clientMeta(req));
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.components.update(a, id, parse(componentInputSchema, body), clientMeta(req));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  archive(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.components.setStatus(a, id, 'ARCHIVED', clientMeta(req));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  restore(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.components.setStatus(a, id, 'ACTIVE', clientMeta(req));
  }

  @Post(':id/files')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  attach(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.components.attachFile(a, id, parse(componentFileLinkSchema, body), clientMeta(req));
  }

  @Post(':id/files/:linkId/remove')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  async remove(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('linkId', ParseUUIDPipe) linkId: string, @Req() req: Request) {
    await this.components.removeFile(a, id, linkId, clientMeta(req));
  }

  @Get(':id/files/:linkId/url')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  url(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('linkId', ParseUUIDPipe) linkId: string) {
    return this.components.fileUrl(a, id, linkId);
  }
}
