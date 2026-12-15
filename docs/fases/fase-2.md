# Fase 2 — Cierre: catálogos y biblioteca de componentes

Fecha de cierre: 15/12/2026. Entregada en 5 partes, cada una revisada por el cliente antes de seguir (D-6).
Publicada para revisión en Render (plan gratuito, ver `docs/publicar.md`).

## Qué se construyó

- **Materiales** (Parte 1): código y nombre administrables, buscar, archivar y recuperar. Sin datos precargados.
- **Categorías en árbol ilimitado** (Parte 1). La base de datos impide colgar una categoría de otra empresa o de sí misma; el servidor impide ciclos.
- **Propuestas de categoría** (Parte 1): el diseñador propone; el administrador aprueba fijando el código o rechaza con motivo.
- **Fichas de componentes** (Parte 2): código MODULARES automático (prefijo de la categoría principal + correlativo, `PAT-0001`) o manual, código de fabricación opcional y único (Q-8), material, varias categorías, medidas en mm escritas por el administrador, fotos, dibujos (PDF/PNG/JPEG) y modelo 3D en SketchUp (.skp, hasta 50 MB, Q-7). Precio: «Sin precio todavía» hasta la Fase 4.
- **Familias de mobiliario** (Parte 3): solo el administrador. La pantalla sugiere las seis del Documento 03; el código lo escribe el administrador (Q-9).
- **Compatibilidades componente ↔ familia** (Parte 3): las marcan diseñador y administrador. Ninguna se deduce sola.
- **Solicitudes de componentes faltantes** (Parte 3): el diseñador solicita con medidas y material sugeridos; el administrador rechaza con motivo o completa los datos y, en una sola operación, crea el componente oficial y aprueba la solicitud.
- **Biblioteca** (Parte 4): búsqueda por códigos, nombre y descripción; filtros por categoría, material, familia compatible, rango de medidas y «solo con foto»; miniatura de la foto principal.
- **Favoritos** (Parte 4): una sola lista personal por usuario. La base de datos impide ver o cambiar la de otra persona.
- **Comparador** (Parte 4): de 2 a 4 componentes lado a lado, con las diferencias resaltadas.
- **Permisos nuevos:** `catalog.read` (administrador, supervisor, diseñador), `catalog.manage` (administrador), `catalog.propose` (diseñador y administrador), `catalog.compatibility.manage` (diseñador y administrador). La asesora de ventas no ve la biblioteca ni sus archivos.
- **Publicación de revisión** en Render con código de acceso en pantalla y archivos en la base de datos; el administrador inicial puede recuperar su contraseña desde Render.

No se inventaron precios, medidas, compatibilidades ni reglas de fabricación: todo dato del catálogo lo escribe una persona autorizada. Los datos de las capturas son DEMO.

## Qué puede hacer cada rol en la biblioteca

| Acción | Administrador | Supervisor | Diseñador | Asesora de ventas |
|---|---|---|---|---|
| Consultar materiales, categorías, familias y componentes | Sí | Sí | Sí | No |
| Crear, editar y archivar el catálogo oficial | Sí | No | No | No |
| Proponer categorías y solicitar componentes | Sí | No | Sí | No |
| Aprobar o rechazar propuestas y solicitudes | Sí | No | No | No |
| Marcar o quitar compatibilidades | Sí | No | Sí | No |
| Favoritos y comparador | Sí | Sí | Sí | No |

La prueba `apps/api/test/permissions-matrix.e2e.test.ts` comprueba esta tabla en las 38 rutas del catálogo con los 4 roles, más el rechazo sin sesión.

## Pantallas (web)

`/app/biblioteca` (componentes), `/app/biblioteca/componentes/{nuevo,[id],[id]/editar}`, `/app/biblioteca/comparar`,
`/app/biblioteca/categorias`, `/app/biblioteca/materiales`, `/app/biblioteca/familias`, `/app/biblioteca/solicitudes`
(y `/[id]` para aprobar), `/app/biblioteca/propuestas`. Capturas en `docs/fases/fase-2/capturas/` (01–20).

## Servicios (API, prefijo `/api/catalog`)

| Grupo | Rutas |
|---|---|
| Materiales | `GET`, `POST /materials`; `PATCH /materials/:id`; `POST /materials/:id/{archive,restore}` |
| Categorías | `GET`, `POST /categories`; `PATCH /categories/:id`; `POST /categories/:id/{archive,restore}` |
| Propuestas | `GET`, `POST /category-proposals`; `POST /category-proposals/:id/{approve,reject}` |
| Componentes | `GET`, `POST /components`; `GET /components/compare?ids=`; `GET`, `PATCH /components/:id`; `POST /components/:id/{archive,restore,favorite,unfavorite}` |
| Archivos de ficha | `POST /components/:id/files`; `POST /components/:id/files/:linkId/remove`; `GET /components/:id/files/:linkId/url` |
| Familias | `GET`, `POST /families`; `PATCH /families/:id`; `POST /families/:id/{archive,restore}` |
| Compatibilidades | `GET`, `POST /components/:id/compatibilities`; `POST /components/:id/compatibilities/:cid/remove` |
| Solicitudes | `GET`, `POST /component-requests`; `POST /component-requests/:id/{approve,reject}` |

## Base de datos

Migraciones `0002`–`0011`: `materials`, `component_categories`, `component_category_proposals`, `components`,
`component_category_links`, `component_files`, `component_code_sequences`, `file_blobs` (solo revisión),
`furniture_families`, `component_compatibilities`, `component_requests`, `component_favorites`.
Todas con aislamiento por empresa (RLS), relaciones solo dentro de la misma empresa (disparadores), estados
válidos (CHECK) y sin borrado desde la aplicación, salvo dos relaciones auxiliares sin valor histórico
(categorías de un componente y favoritos).

## Resultados de pruebas (reales, 15/12/2026)

| Conjunto | Pruebas | Resultado |
|---|---|---|
| Seguridad de base de datos (`packages/db`) | 19 | pasan |
| API contra PostgreSQL real (`apps/api`), incluida la matriz de permisos (39) | 100 | pasan |
| Permisos (`packages/permissions`) | 6 | pasan |
| Validaciones (`packages/contracts`) | 3 | pasan |
| Traducciones completas (`apps/web`) | 2 | pasan |
| Recorrido de pantallas con navegador (`apps/web/e2e`, Playwright) | 28 | pasan |
| **Total (Fases 1 y 2)** | **158** | **pasan** |

Se ejecutan también en GitHub Actions en cada cambio.

## Pendientes y decisiones abiertas

| Tema | Estado |
|---|---|
| Base de datos de Render (gratuita) | Vence ~29/12/2026. Pasar a Supabase antes de esa fecha. |
| Q-7 DWG/DXF y vista 3D | SketchUp confirmado y descargable. La vista 3D en el navegador necesita conversión (Fase 3). DWG/DXF sin confirmar. |
| Q-9 Familias iniciales | Códigos sin definir (los escribe el administrador). «Libreras» del Documento 03 se sugiere como «Libreros». |
| Q-8 Código de fabricación | Tratado como único por empresa; confirmar. |
| Filtro por precio | Llega con los precios en la Fase 4. |
| Correo real | La versión de revisión no envía correos; activable con Brevo (gratis, 300/día). |
| Módulos, versiones y configuraciones | El Documento 03 los lista en la Fase 2 de datos; se construyen en la Fase 3 del plan acordado. |
