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
  /**
   * `screen`: entorno de revisión sin proveedor de correo. Los códigos y enlaces se
   * devuelven en la respuesta para mostrarlos en pantalla. Nunca en producción real.
   */
  MAIL_TRANSPORT: z.enum(['smtp', 'memory', 'file', 'brevo', 'screen']).default('smtp'),
  /** Solo con MAIL_TRANSPORT=brevo: clave de la API de Brevo (envío por HTTPS, sin puertos SMTP). */
  BREVO_API_KEY: z.string().optional(),
  /** Solo con MAIL_TRANSPORT=file (desarrollo sin Docker): carpeta donde se guardan los correos. */
  MAIL_FILE_DIR: z.string().default('./mail-local'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  MAIL_FROM: z.string().default('MODULARES <no-reply@modulares.local>'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  THROTTLE_LIMIT: z.coerce.number().int().default(20),
  /** Solo para pruebas automáticas desde una misma IP. Nunca en producción. */
  THROTTLE_DISABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  STORAGE_DRIVER: z.enum(['local', 's3', 'db']).default('local'),
  STORAGE_LOCAL_ROOT: z.string().default('./storage-local'),
  /** Secreto de las URLs temporales del almacenamiento local (mínimo 32 caracteres). */
  FILE_URL_SECRET: z.string().min(32).optional(),
  S3_BUCKET: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
});

export type AppConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // Una variable vacía cuenta como no definida (los paneles de alojamiento suelen crearlas así).
  const clean = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = schema.safeParse(clean);
  if (!parsed.success) {
    // Se listan solo los nombres de las variables, nunca sus valores.
    const vars = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Configuración inválida o incompleta: ${vars}`);
  }
  if (parsed.data.MAIL_TRANSPORT === 'brevo' && !parsed.data.BREVO_API_KEY) {
    throw new Error('Configuración inválida o incompleta: BREVO_API_KEY');
  }
  return parsed.data;
}

export const CONFIG = Symbol('CONFIG');
