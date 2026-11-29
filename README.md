# MODULARES

Plataforma para diseñar, configurar, catalogar, cotizar y documentar mobiliario modular de oficina.

**Estado:** Fase 1 (Fundamentos) en construcción, por partes. Ver [CHANGELOG.md](CHANGELOG.md).

## Estructura

```
apps/api/      API NestJS: registro, login con código por correo, sesiones, aprobación
apps/web/      interfaz Next.js en español e inglés
packages/
  permissions/ roles, permisos y navegación por rol (fuente única)
  contracts/   validaciones compartidas (Zod)
  db/          esquema Drizzle, migraciones SQL, seguridad (RLS) y semillas
infra/docker/  PostgreSQL, Redis, MinIO y Mailpit para desarrollo local
docs/          decisiones, preguntas abiertas y documentación por fase
```

## Ejecutar en local

Requisitos: Node 22, pnpm 10 y Docker.

```bash
cp .env.example .env            # y define DEMO_ADMIN_PASSWORD
docker compose -f infra/docker/docker-compose.yml up -d
pnpm install
pnpm build
set -a; . ./.env; set +a
pnpm db:migrate                 # crea tablas, auditoría inmutable y RLS
pnpm db:seed                    # roles y permisos de sistema
pnpm db:seed:demo               # opcional: dos empresas DEMO marcadas como tales
pnpm test                       # pruebas (requiere TEST_DATABASE_* en el entorno)
```

## Reglas del proyecto

- No se inventan precios, medidas, compatibilidades ni reglas de fabricación.
- Los datos de demostración se marcan como DEMO (`companies.is_demo = true`).
- La autorización se valida siempre en el servidor y, además, en la base de datos (RLS).
- El rol de aplicación no puede borrar registros; la auditoría no se puede modificar.

## API (Parte 2)

```bash
pnpm --filter @modulares/api dev     # http://localhost:4000/api/health
```

Los correos (códigos de acceso, enlaces) llegan a Mailpit: http://localhost:8025.
Toda petición que modifica datos debe enviar la cabecera `x-modulares-csrf: 1`.

| Método | Ruta | Acceso |
|---|---|---|
| POST | /api/auth/register | Público |
| POST | /api/auth/verify-email | Público |
| POST | /api/auth/login | Público (paso 1: envía código) |
| POST | /api/auth/verify-code | Público (paso 2: crea sesión) |
| POST | /api/auth/refresh | Cookie de renovación |
| POST | /api/auth/logout | Sesión |
| GET | /api/auth/me | Sesión |
| POST | /api/auth/forgot-password · /api/auth/reset-password | Público |
| GET | /api/admin/memberships?status=PENDING | `users.read` |
| POST | /api/admin/memberships/:id/approve · /reject | `users.approve` |
| POST | /api/admin/memberships/:id/block · /deactivate · /reactivate · /role | `users.manage` |
| POST | /api/admin/memberships/:id/reset-access | `users.reset_access` |
| GET | /api/admin/audit?limit=&before=&action= | `audit.read` |
| GET · PATCH | /api/company/settings | `company.settings.read` · `company.settings.update` |
| POST | /api/files (multipart, campo `file`) | `files.upload` |
| GET | /api/files/:id · /api/files/:id/url | `files.read` |
| POST | /api/files/:id/archive · /restore | quien lo subió o administrador · administrador |

## Interfaz web (Parte 4)

```bash
pnpm --filter @modulares/api dev     # API en http://localhost:4000
NEXT_PUBLIC_DEFAULT_COMPANY_SLUG=demo pnpm --filter @modulares/web dev   # http://localhost:3000
```

Con `pnpm db:seed:demo` puedes entrar como `admin.demo` con la contraseña de `DEMO_ADMIN_PASSWORD`.
El código de acceso llega a Mailpit (http://localhost:8025). Sin Docker, usa `MAIL_TRANSPORT=file`
y los correos se guardan como texto en `MAIL_FILE_DIR`.

La web reenvía `/api/*` a la API en tiempo de ejecución (`apps/web/src/app/api/[...path]/route.ts`).
La dirección de la API se lee de `API_URL` al arrancar (por defecto `http://localhost:4000`), así que
la misma compilación sirve para cualquier entorno.

**Nota de despliegue:** la limitación de intentos usa la IP del cliente que llega en `x-forwarded-for`.
En producción, ese encabezado debe fijarlo el balanceador o proxy del alojamiento, no el navegador.

## Pruebas de pantallas (Parte 5)

```bash
pnpm build
pnpm test:e2e      # Playwright: crea modulares_e2e desde cero y recorre las pantallas
```

Necesita PostgreSQL con el rol `modulares_app` y la base `modulares_e2e`. Si tienes Chrome instalado
y no quieres descargar Chromium, usa `PLAYWRIGHT_CHROME_PATH=/usr/bin/google-chrome`.

## Publicar para revisión

Guía paso a paso con planes gratuitos (Render + Neon + Supabase + Brevo) en `docs/publicar.md`.
`render.yaml` define un único servicio; `scripts/render-start.mjs` prepara la base de datos
(`packages/db/src/scripts/deploy.ts`), arranca la API en el puerto interno 4000 y la web en `$PORT`.
