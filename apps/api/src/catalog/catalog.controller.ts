import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import {
  catalogListQuerySchema,
  categoryInputSchema,
  categoryProposalApproveSchema,
  categoryProposalInputSchema,
  materialInputSchema,
  reviewNoteSchema,
} from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { CatalogService } from './catalog.service';

const proposalsQuery = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() });

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /* Materiales */

  @Get('materials')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  listMaterials(@Auth() a: AuthContext, @Query() q: unknown) {
    const f = parse(catalogListQuerySchema, q);
    return this.catalog.listMaterials(a, f.status, f.q);
  }

  @Post('materials')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  createMaterial(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.catalog.createMaterial(a, parse(materialInputSchema, body), clientMeta(req));
  }

  @Patch('materials/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  updateMaterial(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.catalog.updateMaterial(a, id, parse(materialInputSchema, body), clientMeta(req));
  }

  @Post('materials/:id/archive')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  archiveMaterial(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.catalog.setMaterialStatus(a, id, 'ARCHIVED', clientMeta(req));
  }

  @Post('materials/:id/restore')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  restoreMaterial(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.catalog.setMaterialStatus(a, id, 'ACTIVE', clientMeta(req));
  }

  /* Categorías */

  @Get('categories')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  listCategories(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.catalog.listCategories(a, parse(catalogListQuerySchema, q).status);
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  createCategory(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.catalog.createCategory(a, parse(categoryInputSchema, body), clientMeta(req));
  }

  @Patch('categories/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  updateCategory(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.catalog.updateCategory(a, id, parse(categoryInputSchema, body), clientMeta(req));
  }

  @Post('categories/:id/archive')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  archiveCategory(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.catalog.setCategoryStatus(a, id, 'ARCHIVED', clientMeta(req));
  }

  @Post('categories/:id/restore')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  restoreCategory(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.catalog.setCategoryStatus(a, id, 'ACTIVE', clientMeta(req));
  }

  /* Propuestas de categoría */

  @Get('category-proposals')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  listProposals(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.catalog.listProposals(a, parse(proposalsQuery, q).status);
  }

  @Post('category-proposals')
  @RequirePermissions(PERMISSIONS.CATALOG_PROPOSE)
  propose(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    return this.catalog.propose(a, parse(categoryProposalInputSchema, body), clientMeta(req));
  }

  @Post('category-proposals/:id/approve')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  approve(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.catalog.approveProposal(a, id, parse(categoryProposalApproveSchema, body), clientMeta(req));
  }

  @Post('category-proposals/:id/reject')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  async reject(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.catalog.rejectProposal(a, id, parse(reviewNoteSchema, body).note, clientMeta(req));
  }
}
