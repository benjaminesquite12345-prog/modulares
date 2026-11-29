# Publicar MODULARES para revisión (gratis)

Guía paso a paso para dejar la aplicación en internet con planes gratuitos.
No hace falta saber programar. **Nunca compartas contraseñas ni claves por chat**: se copian directamente en Render.

## Qué se usa y sus límites

| Servicio | Para qué | Límite gratuito |
|---|---|---|
| Render | Muestra la aplicación en internet | Se duerme tras 15 min sin uso; la primera visita tarda ~1 min. 750 horas al mes. |
| Neon | Base de datos | 1 GB. Se duerme tras 5 min sin uso y despierta sola en segundos. |
| Supabase | Fotos y planos | 1 GB, archivos de hasta 50 MB. Se pausa tras 7 días sin uso (se reactiva con un clic). |
| Brevo | Correos con el código de acceso | 300 correos al día. Los primeros pueden llegar a «Spam». |

Es un entorno de **revisión**: la empresa queda marcada como DEMO y no hay copias de seguridad garantizadas.
Si algún sitio pide tarjeta o pago, detente y avisa antes de seguir.

## Paso 1. Crear las cuentas

1. https://render.com — «Get Started» → entrar con GitHub.
2. https://neon.com — «Sign up» → entrar con GitHub.
3. https://supabase.com — «Start your project» → entrar con GitHub.
4. https://www.brevo.com — registrarse con tu correo.

## Paso 2. Base de datos (Neon)

1. Crea un proyecto llamado `modulares`. Región: **AWS US East 1 (N. Virginia)**.
2. En el panel del proyecto pulsa **Connect** y copia la cadena que empieza por `postgresql://…`.
   Guárdala un momento en un lugar seguro (no la envíes por chat). Será `DATABASE_URL`.

## Paso 3. Archivos (Supabase)

1. «New project» → nombre `modulares`, región **East US (North Virginia)**. La contraseña que pide puedes generarla y no la necesitarás.
2. Menú **Storage** → **New bucket** → nombre `modulares`. Deja **Public bucket desactivado**.
3. **Storage → Settings** (sección «S3 Connection»): copia **Endpoint** (será `S3_ENDPOINT`) y **Region** (será `S3_REGION`).
4. En la misma página, **New access key** → copia **Access key ID** (`S3_ACCESS_KEY`) y **Secret access key** (`S3_SECRET_KEY`). La secreta solo se muestra una vez.

## Paso 4. Correo (Brevo)

1. Menú de tu cuenta → **Senders, Domains & Dedicated IPs** → **Senders** → **Add a sender** con tu correo. Brevo te envía un código para confirmarlo.
2. Menú de tu cuenta → **SMTP & API** → pestaña **API Keys** → **Generate a new API key** → copia la clave (`BREVO_API_KEY`).

## Paso 5. Publicar (Render)

1. En Render: **New** → **Blueprint** → elige el repositorio `modulares` (autoriza a Render a verlo si lo pide).
2. Render lee el archivo `render.yaml` y muestra un formulario. Llénalo así:

| Campo | Qué poner |
|---|---|
| `DATABASE_URL` | La cadena de Neon (paso 2) |
| `BREVO_API_KEY` | La clave de Brevo (paso 4) |
| `MAIL_FROM` | `MODULARES <tu-correo>` con el correo que confirmaste en Brevo |
| `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Los datos de Supabase (paso 3) |
| `INITIAL_ADMIN_EMAIL` | Tu correo (ahí llegarán los códigos) |
| `INITIAL_ADMIN_PASSWORD` | Una contraseña nueva que inventes, de al menos 10 caracteres con letras y números |
| `INITIAL_ADMIN_NAME` | Tu nombre |

3. Pulsa **Apply**. La primera publicación tarda unos 10 minutos.
4. Cuando diga **Live**, abre la dirección que muestra Render (termina en `.onrender.com`).
5. Inicia sesión con el usuario `admin` (o tu correo) y la contraseña del paso 5. Te llegará el código por correo; si no lo ves, revisa «Spam».

## Si algo falla

En Render, pestaña **Logs**: el registro dice qué variable falta (nunca muestra su valor).
Las actualizaciones posteriores se publican solas cada vez que se guarda un cambio en GitHub.

## Para invitar a otras personas

Que entren a `/registro` con el identificador de empresa `modulares`. Tú apruebas su acceso en **Administración → Usuarios**.
