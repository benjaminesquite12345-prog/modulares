# Changelog

## Fase 1 — Parte 1: base del proyecto y base de datos (28/11/2026)

- Monorepo pnpm + Turborepo con TypeScript estricto.
- `@modulares/permissions`: 4 roles, 9 permisos de Fase 1, matriz rol × permiso y navegación por rol.
- `@modulares/contracts`: validaciones de registro, login, código por email, recuperación y configuración de empresa.
- `@modulares/db`: 15 tablas (empresas, usuarios, membresías, roles, permisos, sesiones, tokens, códigos 2FA, auditoría, archivos).
- Migración de seguridad: auditoría inmutable por trigger, rol de aplicación sin DELETE, Row Level Security por empresa.
- Semilla de sistema (roles y permisos) y semilla DEMO aislada (dos empresas marcadas).
- Docker Compose local y CI en GitHub Actions.
