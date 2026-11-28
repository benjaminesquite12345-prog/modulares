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
