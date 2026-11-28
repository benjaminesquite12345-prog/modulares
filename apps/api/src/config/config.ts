import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().default(4000),
  DATABASE_APP_URL: z.string().min(1),
  /** Secreto para firmar tokens de acceso (mínimo 32 caracteres). */
  JWT_SECRET: z.string().min(32),
  /** Secreto para el HMAC de los códigos por email (mínimo 32 caracteres). */
  CODE_SECRET: z.string().min(32),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  MAIL_TRANSPORT: z.enum(['smtp', 'memory']).default('smtp'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  MAIL_FROM: z.string().default('MODULARES <no-reply@modulares.local>'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  THROTTLE_LIMIT: z.coerce.number().int().default(20),
});

export type AppConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Se listan solo los nombres de las variables, nunca sus valores.
    const vars = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Configuración inválida o incompleta: ${vars}`);
  }
  return parsed.data;
}

export const CONFIG = Symbol('CONFIG');
