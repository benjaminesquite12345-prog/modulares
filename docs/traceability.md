# Trazabilidad — Fase 1

Relaciona cada requisito de la Fase 1 (Documento 01 y Documento 04) con el código y la prueba que lo comprueba.

| Requisito | Dónde está | Prueba |
|---|---|---|
| Datos aislados por empresa | `packages/db/migrations/0001_fase1_seguridad.sql`, `packages/db/src/tenant.ts` | db: «la empresa A solo ve sus datos», «no puede escribir datos de la empresa B»; e2e: «el administrador de otra empresa no ve el registro» |
| Registro libre con aprobación (D-3) | `apps/api/src/identity/auth.service.ts`, `apps/api/src/admin/` | api: «flujo completo de un usuario nuevo»; e2e: «se registra y confirma su correo», «sin aprobación no puede entrar», «aprueba el registro» |
| Rechazo con motivo | `admin/memberships.service.ts` | api: «un registro rechazado no puede entrar» |
| Correo y usuario únicos | `packages/db/src/schema.ts` | db: «correo y usuario son únicos»; api: «rechaza correo o usuario repetidos» |
| Código por correo en cada ingreso (D-4) | `identity/auth.service.ts`, `identity/crypto.ts` | api: «el código es de un solo uso»; e2e: «entra con código» |
| Mensaje genérico y bloqueo tras 5 intentos | `identity/auth.service.ts` | api: «mensaje genérico», «bloquea 15 minutos»; e2e: «contraseña incorrecta muestra un mensaje genérico» |
| Sesiones seguras y renovación | `identity/tokens.service.ts`, `identity/auth.guard.ts` | api: «cookies httpOnly», «el refresh rota el token», «sin sesión no hay acceso»; e2e: «cerrar sesión» |
| Protección CSRF | `common/csrf.middleware.ts` | api: «exige la cabecera anti-CSRF» |
| Recuperar contraseña | `identity/auth.service.ts` | api: «responde igual exista o no el correo», «restablece la contraseña»; e2e: «recuperar contraseña por correo» |
| 4 roles, 9 permisos, un rol por usuario (D-2) | `packages/permissions`, `packages/db/src/scripts/seed.ts` | permissions (4); db: «una membresía tiene un solo rol», «la semilla crea los 4 roles» |
| Permisos exigidos en el servidor | `identity/auth.guard.ts`, `common/decorators.ts` | api: «solo el administrador puede ver y aprobar», «las acciones de gestión exigen el permiso»; e2e: «solo ve lo que le corresponde» |
| Bloquear, desactivar, reactivar, cambiar rol | `admin/memberships.service.ts` | api: «bloquear cierra la sesión», «cambiar el rol cambia los permisos»; e2e: «bloquea a la diseñadora» |
| Nunca sin administrador; no bloquearse a sí mismo | `admin/memberships.service.ts` | api: «nunca deja a la empresa sin administrador» |
| Restablecimiento por el administrador | `admin/memberships.service.ts` | api: «el restablecimiento administrativo envía un enlace» |
| Auditoría inmutable | `0001_fase1_seguridad.sql`, `audit/` | db: «la auditoría admite inserción pero no modificación»; api: «el administrador ve solo la auditoría de su empresa» |
| Sin borrado físico | `0001_fase1_seguridad.sql` (sin DELETE), `files.service.ts` | db: «el rol de aplicación no puede borrar»; api: «archivar no borra» |
| Configuración de empresa, GTQ (D-7) | `company/company.controller.ts` | api: «la actualiza y queda auditada»; e2e: «actualiza los datos de la empresa» |
| Archivos seguros | `files/` | api: «sube…», «rechaza archivos cuyo contenido no coincide», «otra empresa no obtiene la URL» |
| Español e inglés (D-8) | `apps/web/src/i18n` | web: traducciones completas (2); e2e: «el idioma cambia a inglés y se recuerda» |
| Datos DEMO identificados | `packages/db/src/scripts/seed-demo.ts`, aviso en `app-shell.tsx` | revisado en capturas |
| Secciones futuras sin datos simulados | `apps/web/src/app/app/[section]/page.tsx` | revisado en capturas |
