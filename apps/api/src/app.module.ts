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

export function buildAppModule(cfg: AppConfig) {
  @Module({
    imports: [
      ConfigModule.forRoot(cfg),
      DatabaseModule,
      ThrottlerModule.forRoot({
        throttlers: [{ ttl: 60_000, limit: cfg.THROTTLE_LIMIT }],
        // Las pruebas automáticas desactivan el límite de frecuencia; se prueba aparte.
        skipIf: () => cfg.NODE_ENV === 'test' && process.env.TEST_THROTTLE !== 'on',
      }),
    ],
    controllers: [HealthController, AuthController, MembershipsController],
    providers: [
      AuditService,
      MailService,
      TokensService,
      AuthService,
      MembershipsService,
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
