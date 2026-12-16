# Decisiones aprobadas

| ID | Fecha | Decisión | Responsable | Consecuencias |
|---|---|---|---|---|
| D-1 | 2026-11-28 | Tecnologías del informe de Fase 0: Next.js, NestJS, PostgreSQL, Drizzle, Redis/BullMQ, S3, monorepo pnpm | Benjamin Soto | Base técnica de todas las fases |
| D-2 | 2026-11-28 | Un único rol por usuario dentro de la empresa | Benjamin Soto | Índice único en `membership_roles` |
| D-3 | 2026-11-28 | Registro libre con aprobación del administrador (Documento 01 §3.5) | Benjamin Soto | Membresía nace en `PENDING` |
| D-4 | 2026-11-28 | Código de verificación por email en cada inicio de sesión (Documento 01 §3.5, §19) | Benjamin Soto | Tabla `two_factor_challenges` |
| D-5 | 2026-11-28 | Se sigue el orden de fases del Documento 04 | Benjamin Soto (autorización de Fase 1) | Ver plan en informe de Fase 0 |
| D-6 | 2026-11-28 | La Fase 1 se entrega en partes pequeñas, con revisión del propietario entre partes | Benjamin Soto | Cada parte se presenta y espera visto bueno |
| D-7 | 2026-11-28 | Moneda inicial GTQ; GTQ o USD para suscripciones (Documento 01 §8, §18) | Documento 01 | `default_currency = 'GTQ'` |
| D-8 | 2026-11-28 | Aplicación en español e inglés (Documento 01 §22) | Documento 01 | Internacionalización desde la Fase 1 |
| D-9 | 2026-12-16 | Las configuraciones usan los permisos de módulos (`modules.read`, `modules.manage`, `modules.design`): es una sola sección del Documento 04 §6 | Implementación (Fase 3) | Sin permisos nuevos; mismo acceso por rol |
| D-10 | 2026-12-16 | Las configuraciones de prueba se guardan como configuraciones con estado `TEST` y `expires_at` (en lugar de la tabla aparte `test_configurations` del Documento 03), con el origen en `source_version_id` | Implementación (Fase 3) | Un solo flujo de edición; la regla especial de publicación queda solo en `publishTest` |
| D-11 | 2026-12-15 | Vista 3D a partir de SketchUp: conversión automática (opción elegida por Benjamin). Mientras no se apruebe un servicio de pago, se usa la exportación GLB de SketchUp | Benjamin Soto | Visor GLB listo; comparación de servicios en `docs/conversion-3d.md` |
