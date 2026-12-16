import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { AppConfig } from './config/config';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { CsrfMiddleware } from './common/csrf.middleware';
import { AuditService } from './audit/audit.service';
import { MailService } from './mail/mail.service';
import { AuthService } from './identity/auth.service';
import { TokensService } from './identity/tokens.service';
import { AuthController } from './identity/auth.controller';
import { AuthGuard } from './identity/auth.guard';
import { MembershipsService } from './admin/memberships.service';
import { MembershipsController } from './admin/memberships.controller';
import { HealthController } from './health.controller';
import { AuditController } from './audit/audit.controller';
import { CompanyController } from './company/company.controller';
import { FilesController } from './files/files.controller';
import { FilesService, STORAGE } from './files/files.service';
import { DbStorage, LocalStorage, S3Storage } from './files/storage';
import { DB } from './database/database.module';
import type { Db } from '@modulares/db';
import { CatalogController } from './catalog/catalog.controller';
import { CatalogService } from './catalog/catalog.service';
import { ComponentsController } from './catalog/components.controller';
import { ComponentsService } from './catalog/components.service';
import { FamiliesController } from './catalog/families.controller';
import { FamiliesService } from './catalog/families.service';
import { RequestsService } from './catalog/requests.service';
import { ModulesController } from './modules/modules.controller';
import { ConfigurationsController } from './configurations/configurations.controller';
import { ConfigurationsService } from './configurations/configurations.service';
import { NotificationsController } from './notifications/notifications.controller';
import { ModulesService } from './modules/modules.service';

function storageFor(cfg: AppConfig, db: Db) {
  if (cfg.STORAGE_DRIVER === 'db') return new DbStorage(db, cfg.FILE_URL_SECRET ?? cfg.CODE_SECRET, cfg.WEB_ORIGIN);
  if (cfg.STORAGE_DRIVER === 's3') {
    if (!cfg.S3_BUCKET || !cfg.S3_ACCESS_KEY || !cfg.S3_SECRET_KEY) {
      throw new Error('Configuración S3 incompleta: S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY');
    }
    return new S3Storage(cfg.S3_BUCKET, {
      endpoint: cfg.S3_ENDPOINT,
      region: cfg.S3_REGION,
      accessKeyId: cfg.S3_ACCESS_KEY,
      secretAccessKey: cfg.S3_SECRET_KEY,
    });
  }
  return new LocalStorage(cfg.STORAGE_LOCAL_ROOT, cfg.FILE_URL_SECRET ?? cfg.CODE_SECRET, cfg.WEB_ORIGIN);
}

export function buildAppModule(cfg: AppConfig) {
  @Module({
    imports: [
      ConfigModule.forRoot(cfg),
      DatabaseModule,
      ThrottlerModule.forRoot({
        throttlers: [{ ttl: 60_000, limit: cfg.THROTTLE_LIMIT }],
        // Las pruebas automáticas desactivan el límite de frecuencia; se prueba aparte.
        skipIf: () => cfg.THROTTLE_DISABLED || (cfg.NODE_ENV === 'test' && process.env.TEST_THROTTLE !== 'on'),
      }),
    ],
    controllers: [HealthController, AuthController, MembershipsController, AuditController, CompanyController, FilesController, CatalogController, ComponentsController, FamiliesController, ModulesController, ConfigurationsController, NotificationsController],
    providers: [
      AuditService,
      MailService,
      TokensService,
      AuthService,
      MembershipsService,
      FilesService,
      CatalogService,
      ComponentsService,
      FamiliesService,
      RequestsService,
      ModulesService,
      ConfigurationsService,
      { provide: STORAGE, inject: [DB], useFactory: (db: Db) => storageFor(cfg, db) },
      { provide: APP_GUARD, useClass: ThrottlerGuard },
      { provide: APP_GUARD, useClass: AuthGuard },
    ],
  })
  class AppModule implements NestModule {
    configure(consumer: MiddlewareConsumer): void {
      consumer.apply(CsrfMiddleware).forRoutes('*');
    }
  }
  return AppModule;
}
