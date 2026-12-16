# Preguntas abiertas

La lista completa, ordenada por la fase que bloquea, está en el informe de Fase 0 (secciones 6 y 7.3).
Aquí se registran las que afectan a la fase en curso.

| ID | Pregunta | Bloquea | Supuesto provisional |
|---|---|---|---|
| Q-1 | Zona horaria por defecto de la empresa | Nada (configurable) | `America/Guatemala`, editable por el administrador |
| Q-2 | Proveedor de correo transaccional | Despliegue | En local, Mailpit (no envía correos reales) |
| Q-3 | Proveedor de alojamiento y copias de seguridad continuas | Despliegue | Solo entorno local en Fase 1. Comparación y recomendación en `docs/alojamiento.md` |
| Q-4 | Política de aprobación de nuevas versiones de cotización (C-3) | Fase 6 | — |
| Q-5 | Escaneo antivirus de archivos subidos | Producción | No disponible en Fase 1: se valida tipo real, extensión y tamaño; queda pendiente elegir servicio |
| Q-6 | Validar el adaptador S3 con el proveedor real de almacenamiento | Despliegue | Implementado; probado solo el almacenamiento local |
| Q-7 | Dibujo editable (DWG, DXF) para fichas de componentes; formato para la vista 3D en la aplicación | Fase 2 / Fase 3 | Modelo 3D: **SketchUp (.skp), confirmado por el cliente el 29/11/2026**; se guarda y descarga. La vista 3D en el navegador necesitará una conversión (p. ej. a GLB) en la Fase 3. Dibujos: PDF, PNG o JPEG |
| Q-8 | ¿El código de fabricación puede repetirse entre componentes? | Fase 2 | Se trata como único por empresa (sin distinguir mayúsculas), igual que el código MODULARES |
| Q-9 | Familias iniciales: códigos y nombre exacto («libreras» en el Documento 03) | Fase 2 | No se cargan solas: la pantalla sugiere los seis nombres y el administrador escribe cada código. Se sugiere «Libreros» suponiendo que «libreras» es una errata; el nombre se puede editar |
| Q-10 | Formato del código de módulos y configuraciones | Fase 3 | Correlativo `MOD-0001`, `MOD-0002`…, único por empresa y editable por el administrador (Documento 04 §6). Confirmar si debe llevar prefijo de familia |
| Q-11 | Vista 3D en la aplicación a partir de SketchUp | Fase 3 Parte 4 | El navegador no puede abrir .skp. Opciones: que el administrador suba además una exportación (glTF/GLB u OBJ) desde SketchUp, o un servicio de conversión. Pendiente de decidir |
| Q-12 | Qué ve la asesora de ventas de los módulos | Fase 5/6 | Por ahora nada: el desglose es técnico (Documento 04 §8, §11.9). Verá mobiliario, cantidades y precios en cotizaciones, sin componentes |
| Q-13 | «La identidad del módulo considera la cantidad de módulos y dimensiones de cada uno» (Documento 04 §6) | Fase 3 | Se interpreta en la Parte 3: una configuración se identifica por qué módulos (y qué versión) lleva, cuántos y con qué medidas. Confirmar |
| Q-14 | Qué puede cambiar el diseñador en un borrador | Fase 3 | Todo el contenido (nombre, familia, medidas, puestos, componentes y cantidades); nada se valida ni se recalcula hasta tener las reglas de la Fase 4. El administrador revisa los cambios antes de aprobar. Confirmar si hay campos que el diseñador no debe tocar |
