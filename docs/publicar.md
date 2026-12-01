# Publicar MODULARES para revisión (gratis, solo Render)

Versión de **revisión**: una sola cuenta (Render) y tres datos. No hace falta saber programar.
**Nunca compartas tu contraseña por chat**: se escribe directamente en Render.

## Cómo funciona esta versión

- Render crea la aplicación y su base de datos (`render.yaml`).
- Los archivos (fotos, planos, SketchUp) se guardan en la base de datos.
- No se envían correos: el código de acceso de 6 dígitos aparece en la pantalla de verificación,
  con un aviso. La contraseña sigue siendo obligatoria. La versión final enviará el código por correo.
- Quien se registre confirma su correo con un botón en pantalla; tú apruebas su acceso.
- «Olvidé mi contraseña» no envía nada: el administrador restablece el acceso desde **Usuarios** y entrega el enlace.

## Límites del plan gratuito

| Límite | Detalle |
|---|---|
| Se duerme | Tras 15 min sin uso; la primera visita tarda ~1 min. |
| Horas | 750 al mes (de sobra para revisar). |
| Base de datos | 1 GB, incluidos los archivos. **Vence a los 30 días** (Render da 14 días más para pasarla a un plan pagado o moverla). Antes de esa fecha se migra a Supabase sin perder datos. |
| Copias de seguridad | No incluidas. No uses datos reales de clientes. |

## Pasos

1. Entra a https://render.com con **«Sign in with GitHub»**.
2. Pulsa **New** (arriba a la derecha) → **Blueprint**.
3. Si lo pide, autoriza a Render a ver el repositorio `modulares` y selecciónalo.
4. Render muestra el nombre `modulares` y pide 3 datos:

| Campo | Qué poner |
|---|---|
| `INITIAL_ADMIN_EMAIL` | Tu correo |
| `INITIAL_ADMIN_PASSWORD` | Una contraseña nueva que inventes: al menos 10 caracteres, con letras y números |
| `INITIAL_ADMIN_NAME` | Tu nombre |

5. Pulsa **Deploy Blueprint** (o **Apply**). Si Render pide tarjeta o pago, **detente** y avisa.
6. Espera unos 10 minutos. Cuando el servicio `modulares` diga **Live**, abre su dirección (termina en `.onrender.com`).
7. Entra con el usuario `admin` (o tu correo) y tu contraseña. El código aparece en la pantalla.

## Si algo falla

En Render → servicio `modulares` → **Logs**. El registro dice qué falta (nunca muestra contraseñas).
Cada cambio guardado en GitHub se publica solo.

## Si el administrador olvida su contraseña

En esta versión no se envían correos, así que «¿Olvidaste tu contraseña?» no puede mandar el enlace. Para los demás usuarios, el administrador restablece su acceso desde **Usuarios**. Para el propio administrador inicial:

1. En Render, abre el servicio **modulares** → **Environment**.
2. Cambia el valor de `INITIAL_ADMIN_PASSWORD` por la contraseña nueva (mínimo 10 caracteres, con letras y números).
3. Añade la variable `RESET_INITIAL_ADMIN_PASSWORD` con el valor `true`.
4. Pulsa **Save, rebuild, and deploy** y espera a que diga *Live* (unos 10 minutos).
5. Entra con tu usuario y la contraseña nueva.
6. Vuelve a **Environment** y **borra** `RESET_INITIAL_ADMIN_PASSWORD`. Si se queda, la contraseña volverá a ese valor en cada arranque.

El cambio cierra las sesiones abiertas, quita cualquier bloqueo por intentos fallidos y queda en la auditoría.

## Invitar a otras personas

Que entren a `/registro` con el identificador de empresa `modulares`. Tú los apruebas en **Administración → Usuarios**.

---

## Anexo: versión con correo real y archivos externos

Para una versión más cercana a producción (código por correo con Brevo, archivos en Supabase,
base de datos en Neon que no vence) se cambian en Render estas variables:
`MAIL_TRANSPORT=brevo`, `BREVO_API_KEY`, `MAIL_FROM`, `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`,
`S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` y `DATABASE_URL` (cadena de Neon). Ver el historial de este archivo
para la guía paso a paso de cada cuenta.
