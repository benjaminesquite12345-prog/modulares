import { Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { notifications, withTenant, type Db } from '@modulares/db';
import type { NotificationItem } from '@modulares/contracts';
import { Auth } from '../common/decorators';
import type { AuthContext } from '../common/request';
import { DB } from '../database/database.module';

/** Avisos de la persona que consulta. La base de datos solo deja leer y marcar los propios. */
@Controller('notifications')
export class NotificationsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  list(@Auth() a: AuthContext): Promise<{ unread: number; items: NotificationItem[] }> {
    return withTenant(this.db, { companyId: a.companyId, userId: a.userId }, async (tx) => {
      const rows = await tx
        .select()
        .from(notifications)
        .where(and(eq(notifications.companyId, a.companyId), eq(notifications.recipientId, a.userId)))
        .orderBy(desc(notifications.createdAt))
        .limit(50);
      return {
        unread: rows.filter((r) => !r.readAt).length,
        items: rows.map((r) => ({
          id: r.id,
          notificationType: r.notificationType,
          title: r.title,
          body: r.body,
          entityType: r.entityType,
          entityId: r.entityId,
          readAt: r.readAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    });
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, (tx) =>
      tx
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.id, id), eq(notifications.recipientId, a.userId), isNull(notifications.readAt))),
    );
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@Auth() a: AuthContext) {
    await withTenant(this.db, { companyId: a.companyId, userId: a.userId }, (tx) =>
      tx.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.recipientId, a.userId), isNull(notifications.readAt))),
    );
  }
}
