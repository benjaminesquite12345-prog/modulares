# Changelog

## Fase 3 — Partes 3, 4 y 5: configuraciones, comparador, vista 3D y cierre (16/12/2026)

- Configuraciones completas (`CONF-0001`): módulos (versiones aprobadas) y componentes sueltos, distribución enfrentada o isla, medidas, puestos y desglose total (solo suma lo registrado).
- Borradores de configuración con aprobación (versión nueva o configuración nueva) y configuraciones de prueba que vencen a los 30 días; el diseñador puede publicar una prueba y el administrador recibe un aviso (regla especial, solo para pruebas).
- Avisos en la aplicación: tabla `notifications`, campana con contador y página `/app/avisos`.
- Comparador de 2 a 4 configuraciones.
- Vista 3D de archivos GLB en módulos y configuraciones (three.js). Los modelos 3D aceptan `.glb` además de `.skp`. Comparación de servicios de conversión en `docs/conversion-3d.md`.
- Pestañas «Módulos» y «Configuraciones» en la sección; decisiones D-9 a D-11; preguntas Q-15 y Q-16.
- Cierre `docs/fases/fase-3.md`: 223 pruebas, todas pasan.

## Fase 3 — Parte 2: el diseñador duplica y ajusta módulos (16/12/2026)

- Permiso nuevo `modules.design` (diseñador y administrador): duplicar un módulo oficial en un borrador privado, ajustarlo y enviarlo a aprobación (Documento 04 §6).
- Estados de módulo: borrador privado, por aprobar, aprobado como versión y descartado, además de publicado y archivado. Un borrador no tiene código hasta que se aprueba.
- Privacidad: un borrador privado solo lo ve su autor; el administrador lo ve desde que se envía. Mientras está por aprobar no se puede editar.
- La base de datos solo deja cambiar el desglose de un borrador; una versión aprobada sigue siendo intocable.
- El administrador aprueba como **versión nueva del módulo de origen** (la anterior se conserva) o como **módulo oficial nuevo** con su código, o lo devuelve al autor con una nota.
- La ficha del borrador muestra qué cambió respecto a la versión de origen (nombre, medidas, puestos, componentes añadidos, quitados o con otra cantidad). No se calcula nada: las reglas llegan en la Fase 4.
- Pestañas «Oficiales», «Mis borradores» y «Por aprobar». Todo queda en la auditoría.
- 3 pruebas de API, 6 rutas nuevas en la matriz de permisos, 2 de base de datos y 3 de pantallas.

## Fase 3 — Parte 1: módulos oficiales con versiones (15/12/2026)

- Tablas `modules`, `module_versions`, `module_version_components`, `module_version_files` y `module_code_sequences` (Documento 03 §5), con aislamiento por empresa y relaciones solo dentro de la misma empresa.
- Una versión aprobada no se modifica: lo impide la base de datos, y el desglose y los archivos de una versión solo se añaden.
- El administrador crea módulos: código `MOD-0001` automático o manual (Q-10), nombre, familia, descripción, medidas generales, puestos y componentes del catálogo con su cantidad (y si es accesorio).
- Cambiar medidas, puestos o componentes crea una versión nueva; las anteriores se consultan desde el historial. Cambiar nombre, código o familia no crea versión y queda en la auditoría.
- Ficha: imagen, medidas, puestos, materiales (de sus componentes), precio «Sin precio (Fase 4)», desglose, planos y modelo SketchUp. Aviso «Reglas técnicas pendientes (Fase 4)».
- Permisos nuevos `modules.read` (administrador, supervisor, diseñador) y `modules.manage` (administrador). La asesora de ventas no ve módulos ni sus archivos (Documento 04 §8). La sección «Módulos y configuraciones» queda habilitada.
- 5 pruebas de API, 9 rutas nuevas en la matriz de permisos, 2 de base de datos, 1 de permisos y 4 de pantallas.

## Fase 2 — Parte 5: cierre (15/12/2026)

- Matriz de permisos del catálogo: 38 rutas × 4 roles, escrita a mano según el Documento 04, más el rechazo sin sesión.
- Pruebas de pantallas por rol: el supervisor consulta, marca favoritos y compara sin poder modificar; la asesora de ventas no ve la biblioteca.
- Documento de cierre `docs/fases/fase-2.md` y trazabilidad de la Fase 2. 158 pruebas en total, todas pasan.

## Fase 2 — Parte 4: biblioteca con búsqueda, favoritos y comparador (15/12/2026)

- Búsqueda (Documento 04 §5): código MODULARES y de fabricación, nombre, descripción, categoría (se toma como «tipo»), material, familia compatible, rangos de medidas (desde/hasta en mm) y «solo con foto». Los componentes sin una medida registrada no entran en un filtro por esa medida. El filtro por precio llega con los precios en la Fase 4.
- Miniatura de la foto principal en la lista (imagen de referencia).
- Favoritos: tabla `component_favorites`, una sola lista personal por usuario (unique usuario + componente). La base de datos impide ver o cambiar la lista de otra persona.
- Comparador de 2 a 4 componentes, lado a lado, con las filas distintas resaltadas. El servidor rechaza más de 4.
- 4 pruebas de API, 1 de base de datos y 2 de pantallas nuevas.

## Recuperar la cuenta del administrador en la versión de revisión (01/12/2026)

- `RESET_INITIAL_ADMIN_PASSWORD=true` en Render restablece la contraseña del administrador inicial con `INITIAL_ADMIN_PASSWORD`: desbloquea la cuenta, cierra sus sesiones y lo registra en la auditoría. Pasos en `docs/publicar.md`.

## Fase 2 — Parte 3: familias, compatibilidades y solicitudes (29/11/2026)

- Tablas `furniture_families`, `component_compatibilities` y `component_requests` (Documento 03 §5), con aislamiento por empresa, sin borrado, estados válidos y relaciones solo dentro de la misma empresa.
- Familias de mobiliario: solo el administrador las crea, edita, archiva y recupera. La pantalla sugiere los seis nombres del Documento 03; el administrador escribe el código (Q-9).
- Compatibilidades componente ↔ familia: permiso nuevo `catalog.compatibility.manage` para diseñador y administrador. Solo existen las que marca una persona; quitarlas las archiva y todo queda en la auditoría.
- La lista de componentes filtra por familia compatible y cada familia muestra cuántos componentes tiene.
- Solicitudes de componentes faltantes: el diseñador las envía (nombre, descripción, material y medidas sugeridas); el administrador las rechaza con motivo o completa los datos y, al guardar, se crea el componente oficial y la solicitud queda aprobada en una sola operación.
- 7 pruebas de API, 3 de base de datos, 1 de permisos y 5 de pantallas nuevas.

## Publicación de revisión (29/11/2026)

- **Modo revisión, solo Render:** `render.yaml` crea servicio y base de datos gratuitos; el código de acceso se muestra en pantalla (`MAIL_TRANSPORT=screen`, solo tras contraseña correcta) y los archivos se guardan en la base de datos (`STORAGE_DRIVER=db`, tabla `file_blobs` con RLS). Recuperar contraseña queda en manos del administrador.
- `render.yaml` y `scripts/render-start.mjs`: web y API en un solo servicio gratuito de Render.
- `deploy.ts`: crea el rol de aplicación sin BYPASSRLS, aplica migraciones, carga permisos y crea el administrador inicial solo si no existe. Nunca imprime secretos.
- Correo por la API HTTPS de Brevo (el plan gratuito de Render bloquea los puertos SMTP).
- S3 compatible con Supabase Storage; variables vacías cuentan como no definidas.
- Guía para no técnicos en `docs/publicar.md`.
- Modelo 3D en SketchUp (.skp, confirmado por el cliente): se reconoce por su contenido, hasta 50 MB; se descarga para abrirlo en SketchUp.

## Fase 2 — Parte 2: fichas de componentes (29/11/2026)

- Tablas `components`, `component_category_links`, `component_files` y `component_code_sequences`, con aislamiento por empresa y relaciones solo dentro de la misma empresa.
- Código MODULARES automático: prefijo de la categoría principal + correlativo de 4 cifras (`PAT-0001`), editable por el administrador y único. Código de fabricación opcional y único (Q-8).
- Ficha: nombre, descripción, material, varias categorías (la primera es la principal), medidas en mm escritas por el administrador, fotos, dibujos técnicos y sección de modelo 3D (formato pendiente, Q-7).
- Precio de referencia: la ficha muestra «Sin precio todavía» hasta la Fase 4.
- Archivos con tipo comprobado por sección y URL temporal emitida solo a quien puede ver el catálogo; la asesora de ventas tampoco los obtiene por la ruta genérica.
- Lista de componentes con búsqueda por ambos códigos, nombre y descripción, y filtros por categoría y material.
- 7 pruebas de API, 2 de base de datos, 1 de validaciones y 2 de pantallas nuevas.

## Fase 2 — Parte 1: materiales y categorías (29/11/2026)

- Tablas `materials`, `component_categories` (árbol ilimitado) y `component_category_proposals`, con aislamiento por empresa, sin borrado y estados válidos.
- La base de datos impide que una categoría cuelgue de otra empresa o de sí misma; el servidor impide ciclos en el árbol.
- Permisos nuevos: `catalog.read` (administrador, supervisor, diseñador), `catalog.manage` (solo administrador) y `catalog.propose` (diseñador). La asesora de ventas no ve el catálogo.
- Pantallas de Biblioteca: materiales (buscar, crear, editar, archivar, recuperar), categorías en árbol y propuestas.
- El diseñador propone categorías; el administrador las aprueba fijando el código o las rechaza con motivo.
- Todo cambio queda en la auditoría. Sin medidas ni precios precargados.
- 9 pruebas de API, 4 de base de datos y 5 de pantallas nuevas.

## Fase 1 — Parte 5: pruebas de pantallas y cierre (29/11/2026)

- 11 pruebas que recorren las pantallas con un navegador real (Playwright): registro, aprobación, aislamiento entre empresas, permisos, idioma, cierre de sesión, bloqueo, empresa y recuperación de contraseña.
- La web reenvía `/api` a la API en tiempo de ejecución (`API_URL`), así la misma compilación sirve en cualquier entorno.
- Mensaje amable cuando se hacen demasiados intentos o la API no responde.
- CI: nuevo trabajo con las pruebas de pantallas; las pruebas de API esperan a las de base de datos.
- Documentación de cierre: `docs/fases/fase-1.md`, `docs/traceability.md`, `docs/alojamiento.md`.

## Fase 1 — Parte 4: interfaz web en español e inglés (28/11/2026)

- Aplicación Next.js (`apps/web`) que comparte origen con la API (`/api`), así que las cookies de sesión son de primera parte.
- Pantallas: iniciar sesión, código por correo, registro, confirmación de correo, recuperar y restablecer contraseña.
- Menú según el rol. Las secciones de fases futuras aparecen marcadas «Fase N» y muestran «Disponible en la Fase N», sin datos ni botones simulados.
- Administración: usuarios (pendientes, activos, bloqueados, desactivados, rechazados) con aprobar, rechazar, bloquear, desactivar, reactivar, cambiar rol y restablecer acceso; auditoría con nombres legibles y filtro; configuración de empresa.
- Español e inglés con selector en todas las pantallas; la preferencia se recuerda.
- Aviso visible cuando la empresa es de demostración.
- Adaptable a teléfono, tablet y escritorio; etiquetas, foco visible y navegación por teclado.
- API: correo en modo archivo para desarrollo sin Docker; `isDemo` en la sesión; la confirmación de correo queda en la auditoría de la empresa.
- Capturas de pantalla en `docs/fases/fase-1/capturas/`.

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
