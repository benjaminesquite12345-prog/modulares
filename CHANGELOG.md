# Changelog

## Fase 1 — Parte 3: gestión de usuarios, auditoría, empresa y archivos (28/11/2026)

- Administración de miembros: bloquear, desactivar, reactivar, cambiar rol y restablecer acceso. Bloquear o desactivar cierra las sesiones al instante.
- Salvaguardas: nadie puede bloquearse ni quitarse el rol de administrador a sí mismo; la empresa siempre conserva un administrador activo.
- Consulta del registro de auditoría (solo Administrador principal, solo su empresa), con filtro por acción y paginación.
- Configuración básica de la empresa: nombre comercial, idioma, zona horaria, formato de fecha y moneda, auditada con valores antes y después.
- Archivos: subida de PNG, JPEG, WEBP y PDF hasta 20 MB, comprobando el contenido real; clave de almacenamiento no predecible; checksum SHA-256; URL temporal de 5 minutos emitida solo tras validar empresa y permiso; archivar y recuperar sin borrado.
- Adaptadores de almacenamiento: disco local (probado) y S3/MinIO (implementado, pendiente de validar con el proveedor real).
- 11 pruebas de integración nuevas (26 en total en la API).

## Fase 1 — Parte 2: registro, aprobación, login con código y recuperación (28/11/2026)

- API NestJS (`apps/api`) con prefijo `/api`, Helmet, límite de frecuencia y protección CSRF.
- Registro libre con aprobación del administrador (D-3): confirma correo → pendiente → aprobado o rechazado.
- Login con usuario o correo + contraseña y **código de 6 dígitos por correo en cada inicio de sesión** (D-4): vence en 10 minutos, 5 intentos, un solo uso, guardado como HMAC.
- Bloqueo temporal de 15 minutos tras 5 contraseñas incorrectas; mensaje genérico ante usuario inexistente.
- Sesiones con cookies httpOnly: acceso de 15 minutos y renovación de 7 días con rotación y detección de reutilización.
- Recuperación de contraseña por correo (enlace de 1 hora, un solo uso) que cierra todas las sesiones.
- Administración: listar registros, aprobar con rol y rechazar con motivo (solo Administrador principal, solo su empresa).
- Cada petición revisa en la base de datos que usuario, membresía y empresa sigan activos: un bloqueo surte efecto de inmediato.
- Auditoría de registro, verificación, intentos fallidos, bloqueos, logins, cierres de sesión, recuperaciones, aprobaciones y rechazos.
- Correos en español e inglés según el idioma del usuario.
- 15 pruebas de integración contra PostgreSQL real.

## Fase 1 — Parte 1: base del proyecto y base de datos (28/11/2026)

- Monorepo pnpm + Turborepo con TypeScript estricto.
- `@modulares/permissions`: 4 roles, 9 permisos de Fase 1, matriz rol × permiso y navegación por rol.
- `@modulares/contracts`: validaciones de registro, login, código por email, recuperación y configuración de empresa.
- `@modulares/db`: 15 tablas (empresas, usuarios, membresías, roles, permisos, sesiones, tokens, códigos 2FA, auditoría, archivos).
- Migración de seguridad: auditoría inmutable por trigger, rol de aplicación sin DELETE, Row Level Security por empresa.
- Semilla de sistema (roles y permisos) y semilla DEMO aislada (dos empresas marcadas).
- Docker Compose local y CI en GitHub Actions.
