# Fase 1 — Cierre: usuarios, permisos, seguridad, auditoría y base de la aplicación

Fecha de cierre: 29/11/2026. Entregada en 5 partes, cada una revisada por el cliente antes de seguir (D-6).

## Qué se construyó

- **Empresas aisladas.** Cada dato pertenece a una empresa. La base de datos (Row Level Security) impide
  que una empresa lea o escriba datos de otra, aunque haya un error en la aplicación.
- **Registro con aprobación (D-3).** La persona se registra, confirma su correo y queda pendiente. El
  Administrador principal la aprueba con un rol o la rechaza con motivo.
- **Inicio de sesión con código por correo en cada ingreso (D-4).** Código de 6 dígitos, 10 minutos,
  5 intentos, un solo uso. Bloqueo de 15 minutos tras 5 contraseñas incorrectas. Mensaje genérico.
- **Sesiones seguras.** Cookies httpOnly, acceso de 15 minutos y renovación de 7 días con rotación y
  detección de reutilización. Cada petición vuelve a comprobar usuario, membresía y empresa, así que un
  bloqueo surte efecto al instante.
- **Recuperación de contraseña** por correo (enlace de 1 hora, un solo uso) y restablecimiento por el administrador.
- **4 roles y 9 permisos** (Administrador principal, Supervisor, Diseñador, Asesor de ventas). Un rol por
  usuario (D-2). Los permisos se exigen en el servidor; el menú solo refleja lo que cada rol puede hacer.
- **Gestión de usuarios:** aprobar, rechazar, bloquear, desactivar, reactivar, cambiar rol, restablecer
  acceso. Nadie puede bloquearse a sí mismo y la empresa nunca se queda sin administrador.
- **Auditoría inmutable** de cada acción importante, con valores antes y después. Ni la aplicación puede
  modificarla ni borrarla.
- **Configuración de empresa:** nombre, idioma, zona horaria, formato de fecha y moneda (GTQ, D-7).
- **Archivos:** PNG, JPEG, WEBP y PDF hasta 20 MB, comprobando el contenido real; enlaces temporales de
  5 minutos; archivar sin borrar.
- **Interfaz web en español e inglés (D-8)**, adaptable a teléfono, tablet y escritorio. Las secciones de
  fases futuras se muestran como «Disponible en la Fase N», sin datos ni botones simulados.
- **Datos de demostración** aislados en empresas marcadas como DEMO, con aviso visible.

No se inventaron precios, medidas ni reglas de fabricación: la Fase 1 no los necesita.

## Pantallas (web)

`/ingresar`, `/registro`, `/verificar-correo`, `/recuperar`, `/restablecer`, `/app` (inicio),
`/app/admin/usuarios`, `/app/admin/auditoria`, `/app/admin/empresa`, `/app/<sección>` (próximas fases).
Capturas en `docs/fases/fase-1/capturas/`.

## Servicios (API, prefijo `/api`)

| Grupo | Rutas |
|---|---|
| Salud | `GET /health` |
| Acceso | `POST /auth/register`, `/auth/verify-email`, `/auth/login`, `/auth/verify-code`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`; `GET /auth/me` |
| Usuarios | `GET /admin/memberships`; `POST /admin/memberships/:id/{approve,reject,block,deactivate,reactivate,role,reset-access}` |
| Auditoría | `GET /admin/audit` |
| Empresa | `GET` y `PATCH /company/settings` |
| Archivos | `POST /files`, `GET /files/:id`, `GET /files/:id/url`, `POST /files/:id/archive`, `POST /files/:id/restore`, `GET /files/content/:token` |

## Base de datos

- `packages/db/migrations/0000_fase1_base.sql`: 15 tablas.
- `packages/db/migrations/0001_fase1_seguridad.sql`: auditoría inmutable, rol de aplicación sin DELETE, RLS por empresa.
- Semillas: `seed` (roles y permisos del sistema) y `seed:demo` (dos empresas DEMO).

## Resultados de pruebas (reales)

| Conjunto | Pruebas | Resultado |
|---|---|---|
| Seguridad de base de datos (`packages/db`) | 8 | pasan |
| API contra PostgreSQL real (`apps/api`) | 26 | pasan |
| Permisos (`packages/permissions`) | 4 | pasan |
| Validaciones (`packages/contracts`) | 2 | pasan |
| Traducciones completas (`apps/web`) | 2 | pasan |
| Recorrido de pantallas con navegador (`apps/web/e2e`, Playwright) | 11 | pasan |
| **Total** | **53** | **pasan** |

Las 53 se ejecutan también en GitHub Actions en cada cambio.

## Limitaciones y pendientes

| Tema | Estado |
|---|---|
| Alojamiento (Q-3) | Sin desplegar. Comparación y recomendación en `docs/alojamiento.md`. |
| Correo real (Q-2) | Probado con Mailpit y modo archivo. Falta proveedor y dominio remitente. |
| Almacenamiento S3 (Q-6) | Implementado; solo se probó el disco local. |
| Antivirus de archivos (Q-5) | No incluido; se valida tipo real, extensión y tamaño. |
| Límite de intentos | Se guarda en memoria: válido para una sola instancia de API. Con varias, pasar a Redis. |
| IP del cliente | En producción, `x-forwarded-for` debe fijarlo el balanceador del alojamiento. |
| Regla «último administrador» | No se puede alcanzar con la matriz actual (solo el administrador gestiona usuarios); se mantiene como defensa adicional. |

## Cómo ejecutarlo

Ver `README.md`: instalar con `pnpm install`, levantar PostgreSQL, `pnpm db:migrate`, `pnpm db:seed`,
`pnpm db:seed:demo`, y arrancar API y web. Pruebas: `pnpm test` y `pnpm test:e2e`.

## Aprobación

Se solicita la aprobación del cliente para cerrar la Fase 1 y comenzar la Fase 2 en el orden del
Documento 04 (D-5). No se empezará la Fase 2 sin esa aprobación.
