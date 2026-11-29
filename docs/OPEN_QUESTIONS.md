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
