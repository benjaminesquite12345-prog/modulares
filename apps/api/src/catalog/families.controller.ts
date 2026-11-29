import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import {
  REQUEST_STATUSES,
  catalogListQuerySchema,
  compatibilityInputSchema,
  componentInputSchema,
  componentRequestInputSchema,
  familyInputSchema,
  reviewNoteSchema,
} from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { FamiliesService } from './families.service';
import { RequestsService } from './requests.service';

const requestsQuery = z.object({ status: z.enum(REQUEST_STATUSES).optional() });

@Controller('catalog')
export class FamiliesController {
  constructor(
    private readonly families: FamiliesService,
    private readonly requests: RequestsService,
  ) {}

  /* Familias de mobiliario (solo el administrador las modifica) */

  @Get('families')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    const f = parse(catalogListQuerySchema, q);
    return this.families.list(a, f.status, f.q);
  }

  @Post('families')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  create(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.families.create(a, parse(familyInputSchema, body), clientMeta(req));
  }

  @Patch('families/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.families.update(a, id, parse(familyInputSchema, body), clientMeta(req));
  }

  @Post('families/:id/archive')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  archive(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.families.setStatus(a, id, 'ARCHIVED', clientMeta(req));
  }

  @Post('families/:id/restore')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  restore(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.families.setStatus(a, id, 'ACTIVE', clientMeta(req));
  }

  /* Compatibilidades de un componente (diseñador y administrador) */

  @Get('components/:id/compatibilities')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  compatibilities(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.families.listCompatibilities(a, id);
  }

  @Post('components/:id/compatibilities')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_READ, PERMISSIONS.CATALOG_COMPATIBILITY_MANAGE)
  addCompatibility(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.families.addCompatibility(a, id, parse(compatibilityInputSchema, body).familyId, clientMeta(req));
  }

  @Post('components/:id/compatibilities/:cid/remove')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_READ, PERMISSIONS.CATALOG_COMPATIBILITY_MANAGE)
  removeCompatibility(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('cid', ParseUUIDPipe) cid: string, @Req() req: Request) {
    return this.families.removeCompatibility(a, id, cid, clientMeta(req));
  }

  /* Solicitudes de componentes faltantes */

  @Get('component-requests')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  listRequests(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.requests.list(a, parse(requestsQuery, q).status);
  }

  @Post('component-requests')
  @RequirePermissions(PERMISSIONS.CATALOG_PROPOSE)
  request(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.requests.create(a, parse(componentRequestInputSchema, body), clientMeta(req));
  }

  @Post('component-requests/:id/approve')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  approve(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.requests.approve(a, id, parse(componentInputSchema, body), clientMeta(req));
  }

  @Post('component-requests/:id/reject')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  async reject(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.requests.reject(a, id, parse(reviewNoteSchema, body).note, clientMeta(req));
  }
}
