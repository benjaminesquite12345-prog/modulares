# Fase 3 — Cierre: módulos y configuraciones

Fecha de cierre: 16/12/2026. Entregada en 5 partes. Las Partes 1 y 2 se revisaron una por una; Benjamin pidió
terminar las Partes 3, 4 y 5 seguidas («Termina de una vez toda la fase 3», 16/12/2026).

## Qué se construyó

- **Módulos oficiales con versiones** (Parte 1): código `MOD-0001` (Q-10), familia, medidas generales, puestos y componentes del catálogo con su cantidad. Cambiar el contenido crea una versión nueva; las anteriores se conservan y la base de datos impide modificarlas.
- **Borradores del diseñador** (Parte 2): duplicar un módulo, ajustarlo en privado y enviarlo a aprobación. El administrador lo aprueba como versión nueva del módulo de origen o como módulo nuevo, o lo devuelve con una nota.
- **Configuraciones completas** (Parte 3): varios módulos (versiones concretas y aprobadas) más componentes sueltos, en distribución **enfrentada o isla** solamente (Documento 04 §6). Mismo flujo que los módulos: oficiales `CONF-0001`, borradores con aprobación y versiones conservadas.
- **Configuraciones de prueba** (Parte 3): privadas, vencen a los **30 días**. Regla especial y separada (Documento 03 §5): el diseñador las publica sin aprobación previa y el administrador recibe un **aviso** en la aplicación. Una prueba vencida no se edita ni se publica.
- **Desglose total** (Parte 3): suma cantidad en el módulo × módulos + componentes sueltos. Solo suma lo registrado; no aplica reglas (Fase 4).
- **Comparador de hasta 4 configuraciones** (Parte 4): lado a lado, con distribución, medidas, puestos, módulos, desglose total y diferencias resaltadas.
- **Vista 3D** (Parte 4): visor en la ficha de módulos y configuraciones para archivos **GLB**. El archivo SketchUp (.skp) se sigue guardando para descargar. Conversión automática: ver `docs/conversion-3d.md` (pendiente de decisión, Q-11).
- **Avisos** (Parte 3): campana con contador y página `/app/avisos`. La base de datos solo deja leer y marcar los avisos propios.

No se inventaron precios, medidas, cantidades ni reglas de fabricación. Los datos de las pruebas y capturas son DEMO.

## Qué puede hacer cada rol

| Acción | Administrador | Supervisor | Diseñador | Asesora de ventas |
|---|---|---|---|---|
| Consultar módulos y configuraciones oficiales, comparar y ver en 3D | Sí | Sí | Sí | No |
| Crear, versionar y archivar los oficiales | Sí | No | No | No |
| Duplicar y ajustar borradores; enviarlos a aprobación | Sí | No | Sí | No |
| Crear y publicar configuraciones de prueba (con aviso) | Sí | No | Sí | No |
| Aprobar o devolver borradores | Sí | No | No | No |

Los permisos son `modules.read`, `modules.manage` y `modules.design`; las configuraciones usan los mismos (D-9).
La prueba `apps/api/test/permissions-matrix.e2e.test.ts` comprueba 33 rutas de módulos y configuraciones con los 4 roles.

## Pantallas (web)

`/app/modulos` (pestañas Oficiales, Mis borradores, Por aprobar), `/app/modulos/{nuevo,[id],[id]/editar,[id]/nueva-version,[id]/borrador}`,
`/app/modulos/configuraciones` (Oficiales, Mis borradores, Mis pruebas, Por aprobar), `/app/modulos/configuraciones/{nueva,comparar,[id],[id]/editar,[id]/nueva-version,[id]/borrador}`,
`/app/avisos`. Capturas en `docs/fases/fase-3/capturas/` (01–16).

## Servicios (API)

| Grupo | Rutas |
|---|---|
| Módulos | `GET`, `POST /modules`; `GET`, `PATCH /modules/:id`; `POST /modules/:id/{versions,archive,restore,files}`; `GET /modules/:id/files/:linkId/url` |
| Borradores de módulos | `POST /modules/:id/{duplicate,submit,discard,approve,reject}`; `PUT /modules/:id/draft` |
| Configuraciones | `GET`, `POST /configurations`; `GET /configurations/compare?ids=`; `GET`, `PATCH /configurations/:id`; `POST /configurations/:id/{versions,archive,restore,files}`; `GET /configurations/:id/files/:linkId/url` |
| Borradores y pruebas | `POST /configurations/drafts`; `POST /configurations/:id/{duplicate,submit,discard,publish-test,approve,reject}`; `PUT /configurations/:id/draft` |
| Avisos | `GET /notifications`; `POST /notifications/:id/read`; `POST /notifications/read-all` |

## Base de datos

Migraciones `0012`–`0017`: `modules`, `module_versions`, `module_version_components`, `module_version_files`, `module_code_sequences`,
`furniture_configurations`, `configuration_versions`, `configuration_version_modules`, `configuration_version_components`,
`configuration_version_files`, `notifications`. Aislamiento por empresa (RLS), relaciones solo dentro de la empresa, versiones aprobadas
inmutables, contenido modificable solo en borradores, solo versiones aprobadas de módulos dentro de una configuración, distribución
limitada a `FACING`/`ISLAND` y fecha de vencimiento obligatoria en las pruebas.

## Pruebas

| Paquete | Pruebas |
|---|---|
| permissions | 7 |
| contracts | 3 |
| db (seguridad) | 26 |
| api | 146 |
| web (unitarias) | 2 |
| pantallas (Playwright) | 39 |
| **Total** | **223**, todas pasan |

## Pendiente para fases siguientes

- Precios y reglas técnicas (Fase 4): «recalcular» al cambiar medidas y los límites de lo que el diseñador puede cambiar (Q-14).
- Conversión automática de SketchUp a 3D (Q-11): requiere servicio de pago; ver `docs/conversion-3d.md`.
- Posición y orientación de cada módulo dentro de la configuración (Q-15).
- Qué ve la asesora de ventas (Q-12) llega con cotizaciones.
