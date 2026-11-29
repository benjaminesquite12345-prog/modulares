import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { approveMembershipSchema, changeRoleSchema, MEMBERSHIP_STATUSES, reasonSchema } from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, RequirePermissions } from '../common/decorators';
import { clientMeta, type AuthContext } from '../common/request';
import { parse } from '../common/zod';
import { MembershipsService } from './memberships.service';

const listQuery = z.object({ status: z.enum(MEMBERSHIP_STATUSES).optional() });

@Controller('admin/memberships')
export class MembershipsController {
  constructor(private readonly memberships: MembershipsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.USERS_READ)
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.memberships.list(a, parse(listQuery, q).status);
  }

  @Post(':id/approve')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_APPROVE)
  async approve(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.memberships.approve(a, id, parse(approveMembershipSchema, body).role, clientMeta(req));
  }

  @Post(':id/reject')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_APPROVE)
  async reject(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.memberships.reject(a, id, parse(reasonSchema, body ?? {}).reason, clientMeta(req));
  }

  @Post(':id/block')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  async block(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.memberships.setStatus(a, id, 'BLOCKED', parse(reasonSchema, body ?? {}).reason, clientMeta(req));
  }

  @Post(':id/deactivate')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  async deactivate(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.memberships.setStatus(a, id, 'DEACTIVATED', parse(reasonSchema, body ?? {}).reason, clientMeta(req));
  }

  @Post(':id/reactivate')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  async reactivate(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.memberships.setStatus(a, id, 'ACTIVE', parse(reasonSchema, body ?? {}).reason, clientMeta(req));
  }

  @Post(':id/role')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  async changeRole(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    await this.memberships.changeRole(a, id, parse(changeRoleSchema, body).role, clientMeta(req));
  }

  @Post(':id/reset-access')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_RESET_ACCESS)
  async resetAccess(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.memberships.resetAccess(a, id, clientMeta(req));
    if (r) {
      res.status(200);
      return r;
    }
  }
}
