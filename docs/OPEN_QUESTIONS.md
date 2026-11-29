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
