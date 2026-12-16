# Vista 3D: cómo pasar de SketchUp a la aplicación

El navegador no puede abrir archivos SketchUp (.skp). La aplicación muestra en 3D archivos **GLB** (glTF binario, estándar abierto).
Revisado el 16/12/2026. Nada se ha contratado.

| Opción | Cómo funciona | Costo | Limitaciones |
|---|---|---|---|
| **Exportar GLB desde SketchUp (recomendada por ahora)** | En SketchUp: Archivo › Exportar › Modelo 3D › «GLTF Binary File (*.glb)». Se sube junto al .skp en la ficha. | Gratis (incluido en SketchUp) | Un paso manual por modelo. |
| Autodesk Platform Services (Model Derivative) | Se sube el .skp y Autodesk lo convierte. | 0,5 «Flex tokens» por conversión compleja; tokens desde US$ 99 por 33 (≈ US$ 3 por token, ≈ US$ 1,50 por modelo). | Convierte SKP a su formato propio (SVF/SVF2), **no a GLB**: habría que usar el visor de Autodesk. Requiere cuenta y pago por adelantado. |
| CAD Exchanger (SDK / Cloud) | Biblioteca de conversión; exporta a glTF. | Sin precio público: solo por cotización. | No se pudo confirmar en su página que lea SKP. |
| Aspose.3D Cloud | API de conversión 3D. | — | **No lee SKP**: descartado. |

Fuentes: [Autodesk APS, precios](https://aps.autodesk.com/pricing-pilot), [Autodesk Flex](https://www.autodesk.com/buying/flex),
[Model Derivative, formatos](https://aps.autodesk.com/en/docs/model-derivative/v2/developers_guide/supported-translations/supported-translation/),
[SketchUp, archivos glTF](https://help.sketchup.com/en/sketchup/working-gltf-files), [CAD Exchanger](https://cadexchanger.com/products/cloud-api),
[Aspose.3D Cloud, formatos](https://docs.aspose.cloud/3d/supported-document-formats/).

Recomendación: usar la exportación GLB de SketchUp (gratis, ya funciona). Si más adelante el paso manual molesta, la opción
automática real es Autodesk, con costo por modelo y su propio visor; se implementaría solo con la aprobación de Benjamin.
