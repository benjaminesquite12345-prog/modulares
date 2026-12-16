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

# Trazabilidad — Fase 2

| Requisito (Documento 04 §5, §8; Documento 03 §5) | Dónde está | Prueba |
|---|---|---|
| Solo el administrador crea el catálogo oficial | `catalog/*.controller.ts` (`catalog.manage`) | api: matriz de permisos; e2e: «el diseñador consulta sin poder editar», «el supervisor … no modifica» |
| Asesora de ventas sin acceso a la biblioteca | `packages/permissions`, `files/files.service.ts` | api: matriz de permisos, «la asesora no ve nada» (incluye archivos por la ruta genérica); e2e: «la asesora de ventas no ve la biblioteca» |
| Categorías ilimitadas y propuestas del diseñador | `catalog/catalog.service.ts`, `0003_fase2_seguridad.sql` | api: catalog (9); db: «una categoría no puede colgar de otra empresa»; e2e: propuesta aprobada |
| Dos códigos visibles y buscables | `catalog/components.service.ts` | api: «genera el código MODULARES», «el código de fabricación es opcional, único y buscable» |
| Sin medidas ni precios inventados | `packages/contracts` (`dimensionsSchema`), ficha | contracts: «normaliza medidas sin inventar valores»; api: «guarda solo las medidas escritas» |
| Fotos, dibujos y modelo 3D (SketchUp) | `files/storage.ts`, `components.service.ts` | api: components (7, incluido .skp) |
| Familias de mobiliario | `catalog/families.service.ts`, `0009_…_seguridad.sql` | api: «solo el administrador las crea»; e2e: «el administrador crea familias» |
| Compatibilidades por diseñador y administrador | `catalog/families.service.ts` | api: «diseñador y administrador las marcan»; db: «solo une componente y familia de la misma empresa»; e2e: «el diseñador marca una familia compatible» |
| Solicitud de componente faltante; el administrador crea el oficial | `catalog/requests.service.ts` | api: solicitudes (3); e2e: «el administrador revisa la solicitud y crea el componente oficial» |
| Búsqueda por código, nombre, categoría, material, medidas, familia, descripción e imagen | `components.service.ts` (`list`) | api: «filtra por rangos de medidas», «filtra los que tienen imagen»; e2e: «filtra por foto y por medidas» |
| Favoritos: una lista personal por usuario | `0011_fase2_favoritos_seguridad.sql`, `components.service.ts` | db: «cada persona solo ve su propia lista»; api: «cada persona tiene su propia lista»; e2e: favoritos |
| Comparación de hasta cuatro componentes | `components.service.ts` (`compare`), `biblioteca/comparar` | api: «compara de 2 a 4»; e2e: «compara dos componentes lado a lado» |
| Todo cambio en la auditoría | `audit/`, servicios del catálogo | api: auditorías de materiales, familias, compatibilidades y componentes |

# Trazabilidad — Fase 3

| Requisito (Documento 04 §6, §8; Documento 03 §5) | Dónde está | Prueba |
|---|---|---|
| Módulos prearmados guardados, reutilizados y duplicados | `modules/modules.service.ts` | api: módulos (5), borradores (3); e2e: fase3-modulos, fase3-parte2-borradores |
| La aprobación crea versión nueva; las anteriores permanecen | `0013`, `0017` (disparador de inmutabilidad) | db: «el contenido de una versión aprobada no cambia»; api: «aprobar como versión nueva…»; e2e: versión 3 de MOD-0001 |
| El diseñador modifica y guarda privado o envía a aprobación | `modules.service.ts`, `configurations.service.ts` (`saveDraft`, `submit`) | api: borradores de módulos y configuraciones; e2e: «el diseñador duplica MOD-0001…» |
| Solo distribuciones enfrentadas e isla | `contracts` (`ARRANGEMENT_TYPES`), `0017` (CHECK) | db: «solo enfrentadas o isla»; api: rechaza `L`; e2e: opciones del selector |
| Configuraciones completas con flujo privado y aprobación | `configurations.service.ts` | api: «borrador privado: duplicar, ajustar, enviar y aprobar» |
| Configuraciones de prueba vencen a los 30 días | `configurations.service.ts` (`draftValues`, `notExpired`), `0017` | api: «prueba: vence a los 30 días…», «una prueba vencida no se edita ni se publica» |
| Regla especial: el diseñador publica una prueba con aviso al administrador | `configurations.service.ts` (`publishTest`), `notifications` | api: aviso al administrador; db: «un aviso solo lo lee su destinatario»; e2e: «el diseñador prueba una variante y la publica» |
| Comparar hasta cuatro configuraciones | `GET /configurations/compare`, `configuraciones/comparar` | api: «comparador: de 2 a 4»; e2e: «el supervisor compara tres configuraciones» |
| Códigos únicos, correlativos y editables por el administrador | `nextCode` (MOD-/CONF-), índices únicos | api: «código correlativo», `CODE_TAKEN` |
| Ficha: imagen, nombre, medidas, puestos y precio; detalle con componentes, materiales y 3D | fichas de módulo y configuración, `model-viewer.tsx` | e2e: ficha con desglose y vista 3D (GLB) |
| Asesora de ventas sin desglose técnico | permisos `modules.*`, `files.service.ts` | api: matriz de permisos (33 rutas); e2e: «la asesora de ventas no ve configuraciones» |
| Todo cambio en la auditoría | `module.*`, `configuration.*` | api: auditoría de borradores |
