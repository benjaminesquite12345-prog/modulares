import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { createDb, createPool, type Db } from '@modulares/db';
import type { Pool } from 'pg';
import { CONFIG, type AppConfig } from '../config/config';

export const DB = Symbol('DB');
export const PG_POOL = Symbol('PG_POOL');

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [CONFIG],
      useFactory: (cfg: AppConfig) => createPool(cfg.DATABASE_APP_URL),
    },
    { provide: DB, inject: [PG_POOL], useFactory: (pool: Pool): Db => createDb(pool) },
  ],
  exports: [DB, PG_POOL],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
