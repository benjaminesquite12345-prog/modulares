import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createDb, createPool } from '../client';

/** Aplica las migraciones con el rol propietario (nunca con el rol de aplicación). */
export async function runMigrations(url: string): Promise<void> {
  const pool = createPool(url, 1);
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    await migrate(createDb(pool), { migrationsFolder: path.resolve(here, '../../migrations') });
  } finally {
    await pool.end();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('DATABASE_OWNER_URL no está definido');
  runMigrations(url)
    .then(() => console.log('Migraciones aplicadas'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
